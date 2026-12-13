import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { referenceEffect } from "./reference-effects.js";
import { characterEffect } from "./character-effects.js";
import type { GlyphGrid } from "./glyphs.js";
import {
  canvas,
  copy,
  pixelMap,
  luma,
  rgb,
  random,
  clamp,
  resize,
} from "./utils.js";
export function applyEffect(
  input: Canvas,
  id: string,
  p: Params,
  time = 0,
  scale = 1,
  grid?: GlyphGrid,
): Canvas {
  if (id === "characterBloom" || id === "characterChromatic")
    return characterEffect(input, id, p, time, scale, grid);
  const reference = referenceEffect(input, id, p, time, scale);
  if (reference) return reference;
  const n = Number(p.amount ?? 50),
    m = n / 100,
    w = input.width,
    h = input.height;
  if (id === "brightness") {
    const c = Number(p.contrast ?? 100) / 100,
      b = Number(p.brightness ?? 0) * 2.55;
    return pixelMap(input, (r, g, bl) => [
      (r - 128) * c + 128 + b,
      (g - 128) * c + 128 + b,
      (bl - 128) * c + 128 + b,
    ]);
  }
  if (
    [
      "saturation",
      "grayscale",
      "tint",
      "invert",
      "threshold",
      "hue",
      "grain",
    ].includes(id)
  ) {
    const tint = rgb(String(p.foreground || "#b6f5d2")),
      rng = random(Number(p.seed ?? 42) + Math.floor(time * 24));
    return pixelMap(input, (r, g, b) => {
      const l = luma(r, g, b) * 255;
      if (id === "saturation")
        return [l + (r - l) * m, l + (g - l) * m, l + (b - l) * m];
      if (id === "grayscale")
        return [r + (l - r) * m, g + (l - g) * m, b + (l - b) * m];
      if (id === "tint")
        return [
          r + (tint[0] - r) * m,
          g + (tint[1] - g) * m,
          b + (tint[2] - b) * m,
        ];
      if (id === "invert")
        return [
          r + (255 - 2 * r) * m,
          g + (255 - 2 * g) * m,
          b + (255 - 2 * b) * m,
        ];
      if (id === "threshold") {
        const v = l >= n * 2.55 ? 255 : 0;
        return [v, v, v];
      }
      if (id === "grain") {
        const d = (rng() - 0.5) * n * 1.8;
        return [r + d, g + d, b + d];
      }
      const a = (n * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a);
      return [
        (0.213 + 0.787 * c - 0.213 * s) * r +
          (0.715 - 0.715 * c - 0.715 * s) * g +
          (0.072 - 0.072 * c + 0.928 * s) * b,
        (0.213 - 0.213 * c + 0.143 * s) * r +
          (0.715 + 0.285 * c + 0.14 * s) * g +
          (0.072 - 0.072 * c - 0.283 * s) * b,
        (0.213 - 0.213 * c - 0.787 * s) * r +
          (0.715 - 0.715 * c + 0.715 * s) * g +
          (0.072 + 0.928 * c + 0.072 * s) * b,
      ];
    });
  }
  if (id === "pixelate") {
    const cell = Math.max(1, Number(p.cell ?? 8) * scale);
    return resize(resize(input, w / cell, h / cell), w, h, false);
  }
  if (id === "blur") {
    const c = canvas(w, h),
      x = c.getContext("2d");
    x.filter = `blur(${Math.max(0, n * scale)}px)`;
    x.drawImage(input, 0, 0);
    return c;
  }
  if (id === "vignette") {
    const c = copy(input),
      x = c.getContext("2d");
    const g = x.createRadialGradient(
      w / 2,
      h / 2,
      (Math.min(w, h) * Number(p.size ?? 55)) / 200,
      w / 2,
      h / 2,
      Math.hypot(w, h) / 2,
    );
    g.addColorStop(0, "#00000000");
    g.addColorStop(1, `rgba(0,0,0,${m})`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    return c;
  }
  if (id === "bloom") {
    const c = copy(input),
      x = c.getContext("2d");
    const br = pixelMap(input, (r, g, b, a) => [
      r,
      g,
      b,
      luma(r, g, b) > Number(p.threshold ?? 65) / 100 ? a : 0,
    ]);
    x.globalCompositeOperation = "screen";
    x.globalAlpha = m;
    x.filter = `blur(${Math.max(0, Number(p.radius ?? 12) * scale)}px)`;
    x.drawImage(br, 0, 0);
    return c;
  }
  if (id === "scanlines")
    return pixelMap(input, (r, g, b, a, x, y) => {
      const d =
        y % Math.max(2, Math.round(Number(p.cell ?? 5) * scale)) === 0
          ? 1 - m
          : 1;
      return [r * d, g * d, b * d];
    });
  const src = input.getContext("2d").getImageData(0, 0, w, h).data;
  const sample = (x: number, y: number, k: number) =>
    src[
      (Math.round(clamp(y, 0, h - 1)) * w + Math.round(clamp(x, 0, w - 1))) *
        4 +
        k
    ];
  if (id === "rgb" || id === "chromatic") {
    const off = n * scale;
    return pixelMap(input, (r, g, b, a, x, y) => {
      const dx = id === "rgb" ? off : ((x - w / 2) / w) * off * 2,
        dy = id === "rgb" ? 0 : ((y - h / 2) / h) * off * 2;
      return [sample(x + dx, y + dy, 0), g, sample(x - dx, y - dy, 2)];
    });
  }
  if (id === "sharpen")
    return pixelMap(input, (r, g, b, a, x, y) =>
      [r, g, b].map(
        (v, k) =>
          v +
          m *
            (4 * v -
              sample(x - 1, y, k) -
              sample(x + 1, y, k) -
              sample(x, y - 1, k) -
              sample(x, y + 1, k)),
      ),
    );
  throw new Error(`Unsupported effect ${id}`);
}
