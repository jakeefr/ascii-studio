import { loadRaster } from "./raster.js";
import { type Canvas, type Image, GlobalFonts } from "@napi-rs/canvas";
import { glyphStyles, type Project } from "../shared/model.js";
import { validateGraph } from "../shared/project.js";
import { styleById, effectById, validateParams } from "../shared/catalog.js";
import { canvas, copy } from "./utils.js";
import { applyStyle } from "./styles.js";
import { applyEffect } from "./effects.js";
import { processFrame } from "./processing.js";
import { sourceForNode } from "../shared/source.js";
import type { GlyphGrid } from "./glyphs.js";
import { renderLayout } from "./layouts.js";
import { outputSettings, imagePlacement } from "../shared/output.js";
import { drawShape } from "./shapes.js";
import { baseShape } from "../shared/shapes.js";
import { STILL_MAX_EDGE, STILL_MAX_PIXELS } from "../shared/limits.js";
export type RenderResult = {
  canvas: Canvas;
  grid?: GlyphGrid;
  glyphs?: GlyphGrid;
  revision: number;
};
export type AssetResolver = (
  id: string,
  time: number,
) => Promise<Canvas | Image | string | Buffer>;
export async function renderProject(
  p: Project,
  resolveAsset: AssetResolver,
  options: {
    width?: number;
    height?: number;
    time?: number;
    targetNode?: string;
    original?: boolean;
    layoutId?: string;
    layoutWidth?: number;
    layoutScale?: number;
  } = {},
): Promise<RenderResult> {
  const target = options.targetNode || p.outputId;
  validateGraph(p, true, target);
  const native = outputSettings(p, target);
  const width = Math.round(options.width || native.width),
    height = Math.round(
      options.height ||
        (options.width
          ? (options.width * native.height) / native.width
          : native.height),
    );
  if (
    width < 1 ||
    height < 1 ||
    width > STILL_MAX_EDGE ||
    height > STILL_MAX_EDGE ||
    width * height > STILL_MAX_PIXELS
  )
    throw new Error(
      "Still render exceeds 16384px or the local 64 megapixel memory budget. Reduce the output dimensions or scale.",
    );
  const time = options.time ?? 0,
    scale = width / native.width,
    cache = new Map<string, RenderResult>();
  async function visit(id: string): Promise<RenderResult> {
    if (cache.has(id)) return cache.get(id)!;
    const n = p.nodes.find((n) => n.id === id)!;
    const incoming = p.edges
      .filter((e) => e.target === id)
      .sort((a, b) => a.port.localeCompare(b.port));
    let result: RenderResult;
    if (n.type === "shape") {
      const background = incoming.length
        ? await visit(incoming[0].source)
        : { canvas: canvas(width, height), revision: p.revision };
      result = n.enabled
        ? {
            canvas: drawShape(background.canvas, n.shape || baseShape, scale),
            revision: p.revision,
          }
        : background;
    } else if (n.type === "source") {
      const c = canvas(width, height),
        x = c.getContext("2d");
      if (n.mode === "gradient") {
        const angle = (Number(n.params.angle ?? 45) * Math.PI) / 180,
          cosine = Math.cos(angle),
          sine = Math.sin(angle),
          span = Math.abs(width * cosine) + Math.abs(height * sine);
        const g = x.createLinearGradient(
          width / 2 - (cosine * span) / 2,
          height / 2 - (sine * span) / 2,
          width / 2 + (cosine * span) / 2,
          height / 2 + (sine * span) / 2,
        );
        g.addColorStop(0, String(n.params.color1 || "#e5d1a2"));
        g.addColorStop(1, String(n.params.color2 || "#134547"));
        x.fillStyle = g;
        x.fillRect(0, 0, width, height);
      } else {
        const src = await resolveAsset(n.assetId!, time);
        const img =
          typeof src === "string" || Buffer.isBuffer(src)
            ? await loadRaster(src)
            : src;
        if (native.background) {
          x.fillStyle = native.background;
          x.fillRect(0, 0, width, height);
        }
        x.drawImage(
          img,
          ...imagePlacement(img.width, img.height, width, height, native.fit),
        );
      }
      result = { canvas: c, revision: p.revision };
    } else {
      const first = await visit(incoming[0].source);
      if (
        !n.enabled ||
        n.type === "output" ||
        n.type === "color" ||
        n.type === "blur" ||
        (n.type === "text" && !(n.text || p.text).enabled)
      )
        result = first;
      else if (n.type === "style") {
        const d = styleById(n.mode!);
        const params = validateParams(d, n.params);
        let frame = first.canvas;
        const loop =
          p.animation.enabled &&
          p.animation.pattern &&
          p.animation.pattern !== "pulse" &&
          glyphStyles.includes(d.id);
        if (p.animation.enabled && !loop) {
          frame = copy(frame);
          frame.getContext("2d").filter =
            `brightness(${1 + (Math.sin(time * p.animation.speed * Math.PI * 2) * p.animation.amount) / 500})`;
          const shifted = canvas(width, height),
            sx = shifted.getContext("2d");
          sx.filter = frame.getContext("2d").filter;
          sx.drawImage(frame, 0, 0);
          frame = shifted;
        }
        result = {
          ...applyStyle(
            frame,
            d.id,
            params,
            scale,
            p.animation.enabled ? time : 0,
            n.manual,
            n.processing,
            loop ? p.animation : undefined,
          ),
          revision: p.revision,
        };
        if (params.backdrop === "original") result.grid = undefined;
      } else if (n.type === "effect") {
        result = {
          canvas: applyEffect(
            first.canvas,
            n.mode!,
            validateParams(effectById(n.mode!), n.params),
            time,
            scale,
            first.glyphs || first.grid,
          ),
          ...(["characterBloom", "characterChromatic"].includes(n.mode!)
            ? { glyphs: first.glyphs || first.grid }
            : {}),
          revision: p.revision,
        };
      } else if (n.type === "blend") {
        const second = await visit(incoming[1].source),
          c = copy(first.canvas),
          x = c.getContext("2d");
        x.globalAlpha = Number(n.params.opacity ?? 100) / 100;
        x.globalCompositeOperation =
          n.mode === "average"
            ? "source-over"
            : n.mode === "over" || !n.mode
              ? "source-over"
              : (n.mode as any);
        if (n.mode === "average") x.globalAlpha *= 0.5;
        x.drawImage(second.canvas, 0, 0);
        result = { canvas: c, revision: p.revision };
      } else {
        const c = copy(first.canvas);
        drawText(c, { text: n.text || p.text });
        result = { canvas: c, revision: p.revision };
      }
    }
    const processing = n.processing;
    if (n.enabled && processing && Object.keys(processing).length) {
      let depth;
      if (processing.depth?.enabled && processing.depth.assetId) {
        const source = sourceForNode(p, n.id);
        if (
          processing.depth.sourceAssetId &&
          source?.assetId !== processing.depth.sourceAssetId
        )
          throw new Error(
            "The depth source changed. Estimate depth for the current image.",
          );
        const asset = await resolveAsset(processing.depth.assetId, time);
        const image =
          typeof asset === "string" || Buffer.isBuffer(asset)
            ? await loadRaster(asset)
            : asset;
        depth = canvas(width, height);
        depth
          .getContext("2d")
          .drawImage(
            image,
            ...imagePlacement(
              image.width,
              image.height,
              width,
              height,
              native.fit,
            ),
          );
      }
      const original = incoming.length
        ? (await visit(incoming[0].source)).canvas
        : result.canvas;
      result = {
        ...(!processing.depth?.enabled &&
        (!processing.blur || processing.blur.type === "off") &&
        !processing.motion?.enabled
          ? { glyphs: result.glyphs || result.grid }
          : {}),
        canvas: processFrame(
          result.canvas,
          original,
          processing,
          scale,
          time,
          depth,
        ),
        revision: p.revision,
      };
    }
    cache.set(id, result);
    return result;
  }
  let result = options.original
    ? await visit(
        sourceForNode(p, target)?.id ||
          p.nodes.find((n) => n.type === "source")!.id,
      )
    : await visit(target);
  const crop = p.crop;
  if (
    !options.targetNode &&
    (crop.x || crop.y || crop.w !== 1 || crop.h !== 1 || crop.rotation)
  ) {
    const c = canvas(width, height),
      x = c.getContext("2d");
    x.translate(width / 2, height / 2);
    x.rotate((crop.rotation * Math.PI) / 180);
    const quarter = crop.rotation % 180 !== 0;
    const dw = quarter ? height : width,
      dh = quarter ? width : height;
    x.drawImage(
      result.canvas,
      crop.x * width,
      crop.y * height,
      crop.w * width,
      crop.h * height,
      -dw / 2,
      -dh / 2,
      dw,
      dh,
    );
    result = { canvas: c, revision: p.revision };
  }
  if (
    !options.targetNode &&
    !options.original &&
    p.text.enabled &&
    !p.nodes.some(
      (n) => cache.has(n.id) && n.type === "text" && n.enabled && !n.text,
    )
  ) {
    result = { canvas: copy(result.canvas), revision: p.revision };
    drawText(result.canvas, p);
  }
  if (!options.targetNode && !options.original && p.composition !== "none")
    result = { canvas: compose(result.canvas, p), revision: p.revision };
  if (options.layoutId) {
    if (options.targetNode || options.original)
      throw new Error("Visualization requires the artwork output");
    result = {
      canvas: renderLayout(result.canvas, options.layoutId, {
        width: options.layoutWidth,
        scale: options.layoutScale,
        title: p.name,
      }),
      revision: p.revision,
    };
  }
  return result;
}
function drawText(c: Canvas, p: Pick<Project, "text">) {
  if (p.text.opacity === 0 || !p.text.content) return;
  if (p.text.font?.startsWith("FormFont-") && !GlobalFonts.has(p.text.font))
    throw Error(
      "Upload the font used by this text, or choose an installed typeface.",
    );
  const x = c.getContext("2d");
  x.save();
  x.globalAlpha = (p.text.opacity ?? 100) / 100;
  x.fillStyle = p.text.color;
  const fontSize = (c.height * p.text.size) / 100;
  x.font = `${p.text.italic ? "italic " : ""}${p.text.weight} ${fontSize}px "${p.text.font || "Geist Sans"}",sans-serif`;
  x.textAlign = p.text.align;
  x.textBaseline = "middle";
  const shadow = p.text.shadow;
  x.shadowColor =
    shadow?.enabled === false
      ? "#00000000"
      : (shadow?.color || "#000000") +
        Math.round(((shadow?.opacity ?? 40) / 100) * 255)
          .toString(16)
          .padStart(2, "0");
  x.shadowBlur = (c.height * (shadow?.blur ?? 0.6)) / 100;
  x.shadowOffsetX = (c.width * (shadow?.x ?? 0)) / 100;
  x.shadowOffsetY = (c.height * (shadow?.y ?? 0)) / 100;
  const lines = p.text.content.split("\n");
  lines.forEach((line, i) => {
    const cx = (c.width * p.text.x) / 100,
      cy =
        (c.height * p.text.y) / 100 + i * fontSize * (p.text.lineHeight ?? 1.2),
      tracking = (fontSize * (p.text.tracking ?? 0)) / 100;
    if (!tracking) {
      x.fillText(line, cx, cy, c.width * 0.9);
      return;
    }
    const chars = [...line],
      widths = chars.map((char) => x.measureText(char).width),
      width =
        widths.reduce((a, b) => a + b, 0) +
        tracking * Math.max(0, chars.length - 1),
      compress = width > c.width * 0.9 ? (c.width * 0.9) / width : 1;
    x.save();
    x.translate(cx, cy);
    x.scale(compress, 1);
    x.textAlign = "left";
    let cursor =
      p.text.align === "center"
        ? -width / 2
        : p.text.align === "right"
          ? -width
          : 0;
    chars.forEach((char, j) => {
      x.fillText(char, cursor, 0);
      cursor += widths[j] + tracking;
    });
    x.restore();
  });
  x.restore();
}
function compose(input: Canvas, p: Project) {
  const w = input.width,
    h = input.height,
    c = canvas(w, h),
    x = c.getContext("2d"),
    kind = p.composition;
  const paper = kind === "poster" || kind === "social";
  x.fillStyle = paper ? "#eeeae0" : "#141816";
  x.fillRect(0, 0, w, h);
  x.fillStyle = paper ? "#1b2220" : "#f1f2e9";
  if (kind === "hero") {
    x.drawImage(input, w * 0.44, h * 0.1, w * 0.52, h * 0.8);
    x.font = `500 ${w * 0.05}px "Geist Sans",sans-serif`;
    x.fillText("See the", w * 0.05, h * 0.38);
    x.fillText("familiar", w * 0.05, h * 0.46);
    x.fillText("differently.", w * 0.05, h * 0.54);
    x.font = `${w * 0.012}px "Geist Sans",sans-serif`;
    x.fillText("An experiment in light and form.", w * 0.05, h * 0.65);
  } else {
    const inset = kind === "cover" ? 0.06 : 0.09;
    const artH = kind === "social" ? h * 0.65 : h * 0.71;
    x.drawImage(input, w * inset, h * 0.12, w * (1 - inset * 2), artH);
    x.font = `600 ${w * 0.036}px "Geist Sans",sans-serif`;
    x.fillText(p.name.slice(0, 28), w * inset, h * 0.91, w * 0.8);
    x.font = `${w * 0.012}px "Geist Mono",monospace`;
    x.fillText(
      kind === "cover"
        ? "ASCII / ORIGINAL STUDY"
        : "ASCII STUDIO     A STUDY IN TEXTURE",
      w * inset,
      h * 0.07,
    );
  }
  return c;
}
