/// <reference types="@webgpu/types" />
import { glyphShader } from "./glyph-shader.js";
import { glyphFont, glyphParams } from "./glyphs.js";
import { rainOffset } from "./glyph-motion.js";
import { studioGlyphSettings } from "./reference-materials.js";
import { canvas, rgb, random } from "./utils.js";
import { connectedNodes } from "../shared/source.js";
import { outputSettings } from "../shared/output.js";
import { validateParams, styleById } from "../shared/catalog.js";
import type { Project } from "../shared/model.js";

// Only bypass the normal renderer when every operation is represented here.
// Complex graphs still benefit from independent hardware video encoding.
export function glyphPlan(
  p: Project,
  width: number,
  height: number,
  target?: string,
) {
  const nodes = connectedNodes(p, target);
  if (
    nodes.some(
      (n) => !n.enabled || (n.processing && Object.keys(n.processing).length),
    )
  )
    return;
  if (
    !target &&
    (p.text.enabled ||
      p.composition !== "none" ||
      p.crop.x ||
      p.crop.y ||
      p.crop.w !== 1 ||
      p.crop.h !== 1 ||
      p.crop.rotation)
  )
    return;
  const chain = nodes[0]?.type === "output" ? nodes.slice(1) : nodes;
  const [style, source] = chain;
  if (
    chain.length !== 2 ||
    source.type !== "source" ||
    style.type !== "style" ||
    !["characters", "mixed", "block", "dots", "asciiStudio"].includes(
      style.mode!,
    )
  )
    return;
  const params = glyphParams(
    style.mode!,
    validateParams(styleById(style.mode!), style.params),
  );
  const studio = style.mode === "asciiStudio";
  if (params.edgeToggle) return;
  if (studio) {
    if (params.asciiGlyphKind !== "chars") return;
    Object.assign(params, {
      cell: params.fontSize,
      opacity: params.charOpacity,
      invert: false,
      shadow: 0,
      backdrop: "solid",
      foreground: "#ffffff",
    });
  } else if (
    params.renderVersion !== "reference" ||
    params.blendMode !== "source-over" ||
    params.dotGridToggle ||
    params.randomCharsToggle ||
    params.coverage !== 100 ||
    params.colorMode === "palette"
  )
    return;
  const size = Math.max(
    3,
    Number(params.cell) * (width / outputSettings(p, target).width),
  );
  const { chars, pal } = studio
    ? studioGlyphSettings(params)
    : { chars: [...String(params.chars || " .:-=+*#%@")], pal: [] };
  const cw = size * (studio ? 0.65 : 0.62);
  const cols = Math.ceil(width / cw),
    rows = Math.ceil(height / size);
  if (
    !Number.isInteger(size) ||
    size > 80 ||
    cols * rows > 2e6 ||
    !chars.length ||
    chars.length > 128 ||
    chars.some((c) => c.codePointAt(0)! > 0xffff)
  )
    return;
  const a = p.animation;
  const pattern = a.enabled
    ? ["pulse", "aurora", "wave", "ripple", "rain"].indexOf(
        a.pattern ?? "pulse",
      )
    : 0;
  if (a.enabled && pattern === 0 && params.backdrop === "original") return;
  return {
    source: source.id,
    width,
    height,
    size,
    studio,
    cw,
    pal,
    cols,
    rows,
    chars,
    params,
    pattern,
    animation: a,
  };
}
export type Plan = NonNullable<ReturnType<typeof glyphPlan>>;

// Skia uses quarter-pixel horizontal placement. Rasterize each variant once,
// including margins for glyphs extending outside their nominal cell.
function makeAtlas(
  { chars, size, studio }: Plan,
  tile: number,
  margin: number,
) {
  const page = canvas(tile * 4, tile * chars.length);
  const ctx = page.getContext("2d");
  ctx.font = studio ? size + 'px "Geist Mono",monospace' : glyphFont(size);
  ctx.textBaseline = "top";
  ctx.fillStyle = "white";
  for (const [i, char] of chars.entries()) {
    for (let q = 0; q < 4; q++)
      ctx.fillText(char, q * tile + margin + q / 4, i * tile + margin);
  }
  const pixels = ctx.getImageData(0, 0, page.width, page.height).data;
  const packed = new Uint8Array(pixels.length);
  for (let y = 0; y < page.height; y++) {
    for (let q = 0; q < 4; q++) {
      const offset = (y * page.width + q * tile) * 4;
      packed.set(
        pixels.subarray(offset, offset + tile * 4),
        ((Math.floor(y / tile) * 4 + q) * tile + (y % tile)) * tile * 4,
      );
    }
  }
  return packed;
}

export type GpuFrames = {
  adapter: string;
  render: (
    pixels: Uint8ClampedArray | undefined,
    time: number,
  ) => Promise<Buffer>;
  close: () => void;
};

export async function createDeviceFrames(plan: Plan): Promise<GpuFrames> {
  // Optional native addon. CPU-only installs can build and run without it.
  const moduleName: string = "webgpu";
  const { create, globals } = await import(moduleName);
  const usage: typeof GPUBufferUsage = globals.GPUBufferUsage;
  let gpu: GPU | undefined = create([]) as GPU;
  const adapter = await gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter || adapter.info.isFallbackAdapter)
    throw Error("No hardware WebGPU adapter");
  const device = await adapter.requestDevice();
  try {
    let failure: string | undefined;
    device.addEventListener("uncapturederror", (e) => {
      failure = e.error.message;
    });
    device.lost.then(() => {
      failure = "WebGPU device lost";
    });
    const {
      width,
      height,
      cols,
      rows,
      size,
      chars,
      params,
      pattern,
      animation,
    } = plan;
    const bytes = width * height * 4;
    const shader = device.createShaderModule({ code: glyphShader });
    const pipeline = (entryPoint: string) =>
      device.createComputePipelineAsync({
        layout: "auto",
        compute: { module: shader, entryPoint },
      });
    const [choose, paint] = await Promise.all([
      pipeline("choose"),
      pipeline("paint"),
    ]);
    const alloc = (size: number, flags: number) =>
      device.createBuffer({ size, usage: flags });
    const upload = (data: Uint8Array | Float32Array) => {
      const buffer = alloc(data.byteLength, usage.STORAGE | usage.COPY_DST);
      device.queue.writeBuffer(
        buffer,
        0,
        data.buffer,
        data.byteOffset,
        data.byteLength,
      );
      return buffer;
    };
    const margin = Math.ceil(size / 4),
      tile = size + margin * 2 + 2;
    const color = (key: string) => rgb(String(params[key])).map((x) => x / 255);
    const settings = new Float32Array([
      width,
      height,
      cols,
      rows,
      plan.cw,
      size,
      chars.length,
      tile,
      Number(params.opacity) / 100,
      Number(params.shadow) / 100,
      Number(params.invert),
      Number(params.colorMode === "mono"),
      ...color("foreground"),
      1,
      ...color("background"),
      Number(params.backdrop !== "transparent"),
      pattern,
      animation.density ?? 4,
      pattern ? animation.amount / 100 : 0,
      0,
      1,
      margin,
      Number(params.backdrop === "original"),
      Number(plan.studio),
      params.asciiPalette === "source"
        ? 0
        : params.asciiPalette === "extract"
          ? -1
          : plan.pal.length,
      0,
      0,
      0,
      ...Array.from({ length: 4 }, (_, i) => [
        ...rgb(plan.pal[i] || "#000000").map((v) => v / 255),
        1,
      ]).flat(),
    ]);
    const positions = new Float32Array(cols * 4);
    for (let i = 0; i < cols; i++) {
      const cw = plan.cw,
        phase = Math.round(i * cw * 4);
      positions.set(
        [
          (plan.studio ? Math.round : Math.floor)((i + 0.5) * cw),
          Math.floor(phase / 4),
          phase % 4,
          rainOffset(i),
        ],
        i * 4,
      );
    }
    // ASCII Studio consumes one random number per cell, two when
    // extracting colors. Reuse the exact seeded sequence across frames.
    const choices = new Float32Array(plan.studio ? cols * rows * 2 : 2);
    if (plan.studio) {
      const rng = random(Number(params.asciiSeed));
      for (let i = 0; i < choices.length; i += 2) {
        choices[i] = rng();
        if (params.asciiPalette === "extract") choices[i + 1] = rng();
      }
    }
    const buffers = [
      alloc(settings.byteLength, usage.UNIFORM | usage.COPY_DST),
      alloc(bytes, usage.STORAGE | usage.COPY_DST),
      upload(positions),
      alloc(cols * rows * 8, usage.STORAGE),
      upload(makeAtlas(plan, tile, margin)),
      alloc(bytes, usage.STORAGE | usage.COPY_SRC),
      upload(choices),
    ];
    const readback = alloc(bytes, usage.COPY_DST | usage.MAP_READ);
    const group = (pipeline: GPUComputePipeline, ids: number[]) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: ids.map((binding) => ({
          binding,
          resource: { buffer: buffers[binding] },
        })),
      });
    const cells = group(choose, [0, 1, 2, 3, 6]),
      pixels = group(paint, [0, 1, 2, 3, 4, 5]);
    return {
      adapter:
        [adapter.info.vendor, adapter.info.architecture]
          .filter(Boolean)
          .join(" ") || "WebGPU",
      // Dawn needs a live reference to the GPU instance for all device calls.
      close: () => {
        if (gpu) device.destroy();
        gpu = undefined;
      },
      async render(data, time) {
        if (failure) throw Error(failure);
        if (data)
          device.queue.writeBuffer(
            buffers[1],
            0,
            data.buffer,
            data.byteOffset,
            data.byteLength,
          );
        settings[23] =
          ((time / animation.duration) % 1) *
          (animation.cycles ?? 1) *
          (animation.reverse ? -1 : 1);
        if (animation.enabled && !pattern)
          settings[24] =
            1 +
            (Math.sin(time * animation.speed * Math.PI * 2) *
              animation.amount) /
              500;
        device.queue.writeBuffer(buffers[0], 0, settings);
        const cmd = device.createCommandEncoder();
        for (const [pipe, bind, w, h] of [
          [choose, cells, cols, rows],
          [paint, pixels, width, height],
        ] as const) {
          const pass = cmd.beginComputePass();
          pass.setPipeline(pipe);
          pass.setBindGroup(0, bind);
          pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
          pass.end();
        }
        cmd.copyBufferToBuffer(buffers[5], 0, readback, 0, bytes);
        device.queue.submit([cmd.finish()]);
        await readback.mapAsync(globals.GPUMapMode.READ);
        try {
          if (failure) throw Error(failure);
          // FFmpeg owns this copy until the pipe drains. Never hand it a
          // mapped range that the next submission could detach or overwrite.
          return Buffer.from(new Uint8Array(readback.getMappedRange()));
        } finally {
          readback.unmap();
        }
      },
    };
  } catch (e) {
    device.destroy();
    throw e;
  }
}
