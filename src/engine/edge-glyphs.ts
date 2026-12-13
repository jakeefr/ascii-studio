import type { Params } from "../shared/catalog.js";
import { clamp, luma } from "./utils.js";

// Reuse a fixed-size sampling window per render. Square spacing keeps a
// diagonal at 45 degrees even though the character cells are taller than wide.
export function edgeGlyphs(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  cellHeight: number,
  params: Params,
) {
  const [vertical, rising, horizontal, falling, low = horizontal] = [
    ...String(params.edgeSet),
  ];
  const pitch = (cellHeight * Number(params.edgeWidth)) / 6;
  const threshold2 = ((4 * Number(params.edgeThreshold)) / 100) ** 2;
  const samples = new Float64Array(35);
  return (cx: number, cy: number) => {
    let i = 0;
    for (let row = -3; row <= 3; row++) {
      const y = clamp(Math.floor(cy + row * pitch), 0, height - 1);
      for (let col = -2; col <= 2; col++) {
        const x = clamp(Math.floor(cx + col * pitch), 0, width - 1);
        const p = (y * width + x) * 4;
        samples[i++] =
          luma(pixels[p], pixels[p + 1], pixels[p + 2]) * (pixels[p + 3] / 255);
      }
    }
    // Accumulate the Sobel structure tensor. Opposite sides of a thin line
    // reinforce the same direction instead of cancelling each other out.
    let xx = 0,
      xy = 0,
      yy = 0,
      yMoment = 0;
    for (let row = 1; row <= 5; row++) {
      for (let col = 1; col <= 3; col++) {
        const j = row * 5 + col;
        const gx =
          (samples[j - 4] - samples[j - 6]) +
          2 * (samples[j + 1] - samples[j - 1]) +
          (samples[j + 6] - samples[j + 4]);
        const gy =
          (samples[j + 4] - samples[j - 6]) +
          2 * (samples[j + 5] - samples[j - 5]) +
          (samples[j + 6] - samples[j - 4]);
        const strength = gx * gx + gy * gy;
        if (strength <= threshold2) continue;
        xx += gx * gx;
        xy += gx * gy;
        yy += gy * gy;
        yMoment += (row - 3) * pitch * strength;
      }
    }
    if (xx + yy === 0) return;
    // The contour is perpendicular to the gradient. Image Y grows downward.
    if (Math.abs(2 * xy) > Math.abs(xx - yy)) return xy > 0 ? rising : falling;
    if (xx > yy) return vertical;
    return yMoment > ((xx + yy) * cellHeight) / 6 ? low : horizontal;
  };
}
