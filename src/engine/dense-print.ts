import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { pixelMap, clamp, rgb } from "./utils.js";
// Subpixel screens are integrated in raster space. Retaining millions of tiny
// Canvas paths is both slower and less accurate than their pixel coverage.
export function denseCmyk(input: Canvas, p: Params, cell: number) {
  const n = (key: string, f: number) => Number(p[key] ?? f),
    paper = rgb(String(p.hcPaper || "#f4ebd6")),
    inks = ["C", "M", "Y", "K"].map((key, i) =>
      rgb(
        String(
          p["hcInk" + key] || ["#00b6d0", "#d62b75", "#f7d336", "#24232b"][i],
        ),
      ),
    ),
    angles = [15, 75, 0, 45].map((v) => (v * Math.PI) / 180),
    resolution = clamp((cell - 0.5) / 1.5, 0, 1);
  return pixelMap(input, (r, g, b, _a, x, y) => {
    const values = [r, g, b].map((v) =>
        clamp((v / 255 - 0.5) * n("hcContrast", 1.25) + 0.5, 0, 1),
      ),
      black = 1 - Math.max(...values),
      out = [...paper];
    for (let channel = 0; channel < 4; channel++) {
      const key = ["C", "M", "Y", "K"][channel],
        density =
          channel === 3
            ? black
            : (1 - values[channel] - black) / (1 - black + 0.0001),
        v = clamp(
          density + n("hcGain" + key, 0) * 0.5 + n("hcFlood" + key, 0),
          n("hcMinDot", 0) * 0.5,
          1,
        ),
        angle = angles[channel],
        u = (x * Math.cos(angle) + y * Math.sin(angle)) / cell,
        t = (-x * Math.sin(angle) + y * Math.cos(angle)) / cell,
        noise = Math.sin(
          Math.floor(u) * 127.1 + Math.floor(t) * 311.7 + n("seed", 42),
        ),
        grain =
          Math.sin((x + y) / (1 + n("hcGrainSize", 0.5) * 20)) *
          n("hcGrainMixer", 0.15) *
          0.25,
        radius = 0.57 * Math.sqrt(v) * (1 + grain),
        jitter = noise * n("hcGridNoise", 0.45) * 0.3,
        dx = ((((u + jitter) % 1) + 1) % 1) - 0.5,
        dy = ((((t - jitter) % 1) + 1) % 1) - 0.5,
        dist =
          p.hcType === "sharp"
            ? Math.abs(dx) + Math.abs(dy)
            : Math.hypot(dx, dy),
        area = clamp(
          radius *
            radius *
            (p.hcType === "sharp" ? 2 : Math.PI) *
            (p.hcType === "ink" ? 0.85 : 1),
          0,
          1,
        ),
        edge = clamp(
          (radius - dist) / (0.08 + n("hcSoftness", 0.4) * 0.35) + 0.5,
          0,
          1,
        ),
        coverage = area + (edge - area) * resolution;
      for (let k = 0; k < 3; k++)
        out[k] *= 1 - coverage + (coverage * inks[channel][k]) / 255;
    }
    return [...out, 255];
  });
}
