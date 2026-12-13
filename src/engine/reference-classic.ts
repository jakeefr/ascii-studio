import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { canvas, pixelMap, clamp, luma, rgb, random } from "./utils.js";
import { bilinearSampler } from "./reference-distortions.js";
import { blended } from "./reference-materials.js";
import { applyEffect } from "./effects.js";
export function referenceClassic(
  input: Canvas,
  id: string,
  p: Params,
  scale: number,
) {
  if (
    p.renderVersion !== "reference" ||
    !["cyanotype", "blueprint"].includes(id)
  )
    return;
  const w = input.width,
    h = input.height,
    n = (key: string, f = 0) => Number(p[key] ?? f),
    at = bilinearSampler(input);
  if (id === "cyanotype") {
    const exposure = n("sfx-cyanotype-exposure", 1),
      depth = n("sfx-cyanotype-blue", 0.65),
      age = n("sfx-cyanotype-age", 0.5),
      paper = n("sfx-cyanotype-paper", 0.3),
      bleed = n("sfx-cyanotype-bleed", 0.25),
      brush = n("sfx-cyanotype-brush"),
      rinse = n("sfx-cyanotype-rinse"),
      seed = n("sfx-cyanotype-seed"),
      rng = random(seed),
      sample = bilinearSampler(
        bleed
          ? applyEffect(input, "blur", { amount: bleed * 1.8 }, 0, scale)
          : input,
      ),
      ink = [
        9 + (1 - depth) * 15,
        22 + (1 - depth) * 38,
        68 + (1 - depth) * 85,
      ],
      base = [247, 246 - age * 15, 232 - age * 38];
    const out = pixelMap(input, (r, g, b, a, x, y) => {
      const q = sample(
          x +
            Math.sin(y / (Math.max(scale, 0.1) * 5) + seed) *
              bleed *
              scale *
              1.2,
          y,
        ),
        tone = clamp(Math.pow(luma(q[0], q[1], q[2]), 1 / exposure), 0, 1),
        grain = (rng() - 0.5) * paper * 34,
        edge = Math.min(x / w, y / h, 1 - x / w, 1 - y / h),
        coat = brush
          ? clamp(
              ((edge -
                (0.018 +
                  0.012 * Math.sin((x / w) * 70 + seed) +
                  0.008 * Math.sin((y / h) * 43 + seed))) *
                70) /
                Math.max(0.1, brush),
              0,
              1,
            )
          : 1,
        streak =
          (0.5 + 0.5 * Math.sin((x / w) * 70 + Math.sin((y / h) * 7 + seed))) *
          rinse *
          0.35,
        light = clamp(tone + streak, 0, 1),
        coverage = (1 - light) * coat;
      return base.map((v, k) => v + (ink[k] - v) * coverage + grain).concat(a);
    });
    return { canvas: blended(input, out, p["sfx-cyanotype-blendmode"]) };
  }
  const palettes: Record<string, [string, string]> = {
      cyanotype: ["#092256", "#eee9d6"],
      draft: ["#e9e6d6", "#2b5162"],
      dark: ["#0b151d", "#7bb6d3"],
      light: ["#f2f1eb", "#2b658c"],
    },
    colors = palettes[String(p.blueprintTheme)] || palettes.cyanotype,
    ground = rgb(colors[0]),
    ink = rgb(colors[1]),
    radius = (1 + n("blueprint-thickness") / 30) * Math.max(scale, 0.5),
    sensitivity = 0.5 + n("blueprint-sensitivity", 57) / 7,
    grain = n("blueprint-speckle", 55),
    grid = n("blueprint-grid", 49) / 100,
    rng = random(42);
  return {
    canvas: pixelMap(input, (r, g, b, a, x, y) => {
      const v = luma(r, g, b),
        dx =
          luma(...(at(x + radius, y).slice(0, 3) as [number, number, number])) -
          luma(...(at(x - radius, y).slice(0, 3) as [number, number, number])),
        dy =
          luma(...(at(x, y + radius).slice(0, 3) as [number, number, number])) -
          luma(...(at(x, y - radius).slice(0, 3) as [number, number, number])),
        contour = clamp(Math.hypot(dx, dy) * sensitivity, 0, 1),
        cell = 24 * Math.max(scale, 0.2),
        onGrid =
          x % cell < Math.max(0.5, scale * 0.7) ||
          y % cell < Math.max(0.5, scale * 0.7)
            ? grid * 0.3
            : 0,
        tone = Math.max(contour, onGrid),
        noise = (rng() - 0.5) * grain * 0.23;
      return ground
        .map((value, k) => value + (ink[k] - value) * tone + noise)
        .concat(a);
    }),
  };
}
