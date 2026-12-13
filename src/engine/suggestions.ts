import type { Canvas } from "@napi-rs/canvas";
import { resize, luma } from "./utils.js";
export function suggestStyles(input: Canvas) {
  const c = resize(input, 64, 64),
    d = c.getContext("2d").getImageData(0, 0, 64, 64).data;
  let color = 0,
    detail = 0,
    mean = 0,
    variance = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = luma(d[i], d[i + 1], d[i + 2]),
      chroma =
        (Math.max(d[i], d[i + 1], d[i + 2]) -
          Math.min(d[i], d[i + 1], d[i + 2])) /
        255;
    mean += v;
    variance += v * v;
    color += chroma;
    if (i >= 256)
      detail += Math.abs(v - luma(d[i - 256], d[i - 255], d[i - 254]));
  }
  mean /= 4096;
  variance = Math.sqrt(Math.max(0, variance / 4096 - mean * mean));
  color /= 4096;
  detail /= 4032;
  const candidates = [
    { id: "studs", score: color * 0.8 + variance * 0.4 + detail * 0.6 },
    { id: "asciiStudio", score: color * 0.5 + variance * 0.8 + detail * 0.4 },
    { id: "neongrid", score: color * 0.9 + (1 - mean) * 0.25 },
    { id: "stippling", score: (1 - color) * 0.4 + detail * 0.6 },
    { id: "paperstock", score: mean * 0.25 + detail * 0.5 },
    { id: "blueprint", score: detail * 1.1 + variance * 0.2 },
    { id: "duotone", score: variance * 0.7 + (1 - color) * 0.3 },
  ];
  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => ({
      ...c,
      reason: "Suggested from source colour, tone and detail",
    }));
}
