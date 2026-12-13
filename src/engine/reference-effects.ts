import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { canvas, copy, pixelMap, luma, random, clamp, hex } from "./utils.js";
import {
  bilinearSampler,
  warpImage,
  referenceDistortion,
} from "./reference-distortions.js";
import { drawGlyphs } from "./glyphs.js";
const warps = new Set([
  "pinch",
  "spherize",
  "twirl",
  "ripple",
  "zigzag",
  "polar",
  "shear",
]);
export function referenceEffect(
  input: Canvas,
  id: string,
  p: Params,
  time: number,
  scale: number,
) {
  if (warps.has(id))
    return referenceDistortion(input, id, p, scale, time)?.canvas;
  if (
    ![
      "crt",
      "characterBloom",
      "characterChromatic",
      "glitch",
      "halftone",
      "ascii",
      "diffuse",
      "reduceNoise",
      "fragment",
      "filmDust",
      "noise",
      "levels",
      "curves",
    ].includes(id)
  )
    return;
  const w = input.width,
    h = input.height,
    n = (k: string, f = 0) => Number(p[k] ?? f),
    amount = n("amount", 50) / 100,
    rng = random(n("seed", 42) + Math.floor(time * 24)),
    at = bilinearSampler(input);
  if (id === "levels" || id === "curves") return copy(input); // Rich channel data is applied by the shared node processing stage.
  if (id === "crt") {
    const bend = amount * 0.35,
      zoom = 1 + n("overscan", 5) / 100;
    return warpImage(input, (x, y) => {
      const u = ((x / w - 0.5) * 2) / zoom,
        v = ((y / h - 0.5) * 2) / zoom;
      return [
        ((u * (1 + bend * v * v)) / 2 + 0.5) * w,
        ((v * (1 + bend * u * u)) / 2 + 0.5) * h,
      ];
    });
  }
  if (id === "ascii")
    return drawGlyphs(
      input,
      "characters",
      {
        cell: n("cell", 9),
        chars: String(p.chars || " .:-=+*#%@"),
        colorMode: "source",
        foreground: String(p.foreground || "#d7f4d8"),
        background: String(p.background || "#080808"),
        coverage: 100,
        opacity: 100,
      },
      scale,
      time,
    ).canvas;
  if (id === "halftone") {
    const c = canvas(w, h),
      x = c.getContext("2d"),
      cell = n("cell", 8) * scale;
    x.fillStyle = "#f1ecdf";
    x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = luma(q[0], q[1], q[2]);
        x.fillStyle = hex(q[0] * 0.3, q[1] * 0.3, q[2] * 0.3);
        x.globalAlpha = q[3] / 255;
        x.beginPath();
        x.arc(
          xx + cell / 2,
          yy + cell / 2,
          cell * 0.6 * Math.sqrt(1 - v),
          0,
          Math.PI * 2,
        );
        x.fill();
      }
    if (amount < 1) {
      const out = copy(input),
        ctx = out.getContext("2d");
      ctx.globalAlpha = amount;
      ctx.drawImage(c, 0, 0);
      return out;
    }
    return c;
  }
  if (id === "characterBloom") {
    const c = copy(input),
      x = c.getContext("2d"),
      cell = n("cell", 11) * scale;
    x.globalCompositeOperation = "screen";
    x.globalAlpha = amount;
    x.filter = `blur(${n("radius", 3) * scale}px)`;
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2);
        if (luma(q[0], q[1], q[2]) < n("threshold", 30) / 100) continue;
        x.drawImage(input, xx, yy, cell, cell, xx, yy, cell, cell);
      }
    return c;
  }
  if (id === "filmDust") {
    const c = copy(input),
      x = c.getContext("2d"),
      count = Math.round(((w * h) / (scale * scale)) * amount * 0.004);
    for (let i = 0; i < count; i++) {
      const xx = rng() * w,
        yy = rng() * h,
        size = n("size", 2) * scale * (0.2 + rng());
      x.globalAlpha = 0.2 + rng() * 0.6;
      x.fillStyle = rng() > 0.4 ? "#eee6d6" : "#171b20";
      if (rng() > 0.97)
        x.fillRect(xx, yy, Math.max(0.3, scale * 0.4), size * 8);
      else {
        x.beginPath();
        x.ellipse(xx, yy, size, size * 0.5, rng() * 3, 0, Math.PI * 2);
        x.fill();
      }
    }
    return c;
  }
  return pixelMap(input, (r, g, b, a, x, y) => {
    if (id === "noise") {
      const v = (rng() - 0.5) * amount * 255;
      return [r, g, b]
        .map((k) => k + (p.colored ? (rng() - 0.5) * amount * 255 : v))
        .concat(a);
    }
    if (id === "diffuse")
      return at(
        x + (rng() - 0.5) * n("amount", 4) * scale * 2,
        y + (rng() - 0.5) * n("amount", 4) * scale * 2,
      );
    if (id === "characterChromatic") {
      const cell = Math.max(1, n("cell", 11) * scale),
        seed = random(
          n("seed", 42) +
            Math.floor(x / cell) * 7919 +
            Math.floor(y / cell) * 104729,
        ),
        angle = seed() * Math.PI * 2,
        dx = Math.cos(angle) * n("amount", 3) * scale,
        dy = Math.sin(angle) * n("amount", 3) * scale;
      return [at(x + dx, y + dy)[0], g, at(x - dx, y - dy)[2], a];
    }
    if (id === "glitch") {
      const cell = Math.max(1, n("cell", 18) * scale),
        band = random(n("seed", 42) + Math.floor(y / cell) * 7919),
        shift = band() > 0.35 ? (band() - 0.5) * w * amount * 0.2 : 0,
        q = at(x + shift, y);
      return [
        at(x + shift + amount * 8 * scale, y)[0],
        q[1],
        at(x + shift - amount * 8 * scale, y)[2],
        a,
      ];
    }
    if (id === "fragment") {
      const distance = n("distance", 8) * scale,
        angle = (n("angle") * Math.PI) / 180,
        dx = Math.cos(angle) * distance,
        dy = Math.sin(angle) * distance;
      if (!distance) return [r, g, b, a];
      const qa = at(x + dx, y + dy),
        qb = at(x - dx, y - dy);
      return [r, g, b]
        .map((v, k) => v * (1 - amount) + (qa[k] + qb[k]) * 0.5 * amount)
        .concat(a);
    }
    const values = [r, g, b],
      sum = [0, 0, 0];
    let total = 0;
    for (const [dx, dy] of [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [0, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ]) {
      const q = at(x + dx * scale, y + dy * scale),
        difference = Math.abs(luma(q[0], q[1], q[2]) - luma(r, g, b));
      if (difference > n("threshold", 35) / 100) continue;
      for (let k = 0; k < 3; k++) sum[k] += q[k];
      total++;
    }
    return values
      .map((v, k) => v + (sum[k] / Math.max(1, total) - v) * amount)
      .concat(a);
  });
}
