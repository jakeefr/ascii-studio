import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { copy, pixelMap, clamp, random, rgb } from "./utils.js";
import { bilinearSampler, warpImage } from "./reference-distortions.js";
import { applyEffect } from "./effects.js";
import { advancedBlur } from "./processing.js";
import { processingSchema } from "../shared/processing.js";
export function referenceFocus(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
): Canvas | undefined {
  if (
    p.renderVersion !== "reference" ||
    !["frosted", "fluted", "radial", "tiltshift"].includes(id)
  )
    return;
  const input = p.invertToggle
    ? applyEffect(original, "invert", { amount: 100 })
    : original;
  const w = input.width,
    h = input.height,
    n = (k: string, f: number) => Number(p[k] ?? f),
    rng = random(42);
  if (id === "radial")
    return advancedBlur(
      input,
      processingSchema.parse({
        blur: {
          type: p.rbMode === "spin" ? "radial" : "zoom",
          radius: n("rb-amount", 40),
          x: n("centerX", 50) / 100,
          y: n("centerY", 50) / 100,
        },
      }).blur!,
      scale,
    );
  if (id === "tiltshift") {
    const soft = advancedBlur(
      input,
      processingSchema.parse({
        blur: {
          type: "tilt",
          radius: n("ts-blur", 45) * 0.4,
          angle: n("ts-angle", 0),
          focus: n("ts-focus", 50) / 100,
          width: n("ts-width", 28) / 100,
        },
      }).blur!,
      scale,
    );
    return applyEffect(
      soft,
      "saturation",
      { amount: n("ts-sat", 145) },
      0,
      scale,
    );
  }
  if (id === "frosted") {
    const size = n("frost-scale", 100) / 100,
      scatter = n("frost-scatter", 45) / 100,
      haze = n("frost-haze", 40) / 100,
      milk = n("frost-milk", 14) / 100,
      grain = n("frost-grain", 18) / 100,
      tint = rgb(String(p.frostTint || "#e5eff5"));
    const at = bilinearSampler(input),
      frost = pixelMap(input, (r, g, b, a, x, y) => {
        const local = random(
            42 +
              Math.floor(x / (size * scale + 1)) * 7919 +
              Math.floor(y / (size * scale + 1)) * 104729,
          ),
          q = at(
            x + (local() - 0.5) * scatter * 18 * scale * size,
            y + (local() - 0.5) * scatter * 18 * scale * size,
          );
        return q;
      });
    const soft = applyEffect(frost, "blur", { amount: haze * 5 }, 0, scale);
    return pixelMap(soft, (r, g, b, a, x, y) => {
      const speck = (rng() - 0.5) * grain * 42;
      return [r, g, b]
        .map((v, k) => v * (1 - milk * 0.65) + tint[k] * milk * 0.65 + speck)
        .concat(a);
    });
  }
  const angle = (n("fgAngle", 0) * Math.PI) / 180,
    cs = Math.cos(angle),
    sn = Math.sin(angle),
    cell = (3 + n("fgSize", 0.5) * 65) * scale,
    distortion = n("fgDistortion", 0.5),
    shift = n("fgShift", 0),
    stretch = n("fgStretch", 0),
    grainMix = n("fgGrainMixer", 0),
    grainOverlay = n("fgGrainOverlay", 0),
    blur = n("fgBlur", 0);
  const base = blur
      ? applyEffect(input, "blur", { amount: blur * 12 }, 0, scale)
      : input,
    at = bilinearSampler(base);
  const out = pixelMap(input, (r, g, b, a, x, y) => {
    const margin = n("fgMargin", 0) * Math.min(w, h) * 0.48;
    if (x < margin || y < margin || x > w - margin || y > h - margin)
      return [r, g, b, a];
    let u = (x - w / 2) * cs + (y - h / 2) * sn,
      v = -(x - w / 2) * sn + (y - h / 2) * cs;
    if (p.fgShape === "linesIrregular")
      u +=
        Math.sin(v / (cell * 2.3)) * cell * 0.25 +
        Math.sin(u / (cell * 4)) * cell * 0.18;
    if (p.fgShape === "wave") u += Math.sin((v / cell) * 1.6) * cell * 0.35;
    if (p.fgShape === "zigzag")
      u += (Math.abs(((((v / cell) % 2) + 2) % 2) - 1) - 0.5) * cell * 0.6;
    if (p.fgShape === "pattern") u += (Math.floor(v / cell) % 2) * cell * 0.5;
    const position = (((u / cell) % 1) + 1) % 1,
      phase = position * 2 - 1;
    const bend =
      p.fgDistShape === "lens"
        ? Math.sin(phase * Math.PI)
        : p.fgDistShape === "contour"
          ? Math.sin(phase * Math.PI * 2)
          : p.fgDistShape === "cascade"
            ? position * position * 2 - 1
            : p.fgDistShape === "flat"
              ? 0
              : phase;
    const noise = rng() - 0.5,
      displace =
        bend * cell * distortion * 0.65 +
        shift * cell +
        noise * cell * grainMix * 0.08,
      q = at(
        x + cs * displace + sn * v * stretch * 0.2,
        y + sn * displace - cs * v * stretch * 0.2,
      );
    const shadow = n("fgShadows", 0.25) * (1 - position) ** 3,
      highlight = n("fgHighlights", 0.1) * position ** 5,
      edges =
        n("fgEdges", 0.25) * Math.exp(-Math.min(position, 1 - position) * 40),
      grain = noise * grainOverlay * 36;
    return q
      .slice(0, 3)
      .map((z) => z * (1 - shadow + highlight + edges * 0.3) + grain)
      .concat(q[3]);
  });
  return out;
}
