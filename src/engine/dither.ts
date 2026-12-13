import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { canvas, copy, resize, clamp, rgb, luma } from "./utils.js";

const grey = (levels: number) =>
  Array.from(
    { length: levels },
    (_, i) => Array(3).fill(Math.round((i * 255) / (levels - 1))) as number[],
  );
const colors = (values: string[]) => values.map(rgb);
export const DITHER_PALETTES: Record<string, number[][]> = {
  mono: grey(2),
  grey4: grey(4),
  grey8: grey(8),
  gameboy: colors(["#0f380f", "#306230", "#8bac0f", "#9bbc0f"]),
  cga0: colors(["#000000", "#00aa00", "#aa0000", "#aaaa00"]),
  cga1: colors(["#000000", "#00aaaa", "#aa00aa", "#aaaaaa"]),
  pico8: colors([
    "#000000",
    "#1d2b53",
    "#7e2553",
    "#008751",
    "#ab5236",
    "#5f574f",
    "#c2c3c7",
    "#fff1e8",
    "#ff004d",
    "#ffa300",
    "#ffec27",
    "#00e436",
    "#29adff",
    "#83769c",
    "#ff77a8",
    "#ffccaa",
  ]),
  c64: colors([
    "#000000",
    "#ffffff",
    "#813338",
    "#75cec8",
    "#8e3c97",
    "#56ac4d",
    "#2e2c9b",
    "#edf171",
    "#8e5029",
    "#553800",
    "#c46c71",
    "#4a4a4a",
    "#7b7b7b",
    "#a9ff9f",
    "#706deb",
    "#b2b2b2",
  ]),
  nes16: colors([
    "#101010",
    "#ffffff",
    "#606060",
    "#b0b0b0",
    "#002a88",
    "#155fd9",
    "#64b0ff",
    "#1412a7",
    "#bc1dbc",
    "#ff6bc1",
    "#b53120",
    "#ef6c00",
    "#ffce58",
    "#006b3c",
    "#58b832",
    "#b8f7a2",
  ]),
  rgb3: Array.from({ length: 8 }, (_, i) => [
    i & 4 ? 255 : 0,
    i & 2 ? 255 : 0,
    i & 1 ? 255 : 0,
  ]),
  cyberpunk: colors(["#0b0925", "#542a96", "#ee268c", "#00d6ce", "#f7f76b"]),
  pastel: colors([
    "#374862",
    "#8aa6bb",
    "#b6d8c0",
    "#e9b7b1",
    "#eddbb2",
    "#fbf4e9",
  ]),
  riso: colors(["#172741", "#007f84", "#ef5360", "#f1ab47", "#f8f0d8"]),
  sepia: colors(["#21160f", "#63462c", "#a07c50", "#d1b685", "#f7e9c6"]),
};
// The standard ordered-matrix recurrence, built locally rather than copied from a renderer.
function bayer(size: number): number[] {
  let matrix = [0],
    n = 1;
  while (n < size) {
    const next = Array(n * n * 4).fill(0);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        for (const [dx, dy, offset] of [
          [0, 0, 0],
          [1, 0, 2],
          [0, 1, 3],
          [1, 1, 1],
        ])
          next[(y + dy * n) * n * 2 + x + dx * n] =
            matrix[y * n + x] * 4 + offset;
    matrix = next;
    n *= 2;
  }
  return matrix.map((v) => (v + 0.5) / (size * size));
}
const matrices = new Map([2, 4, 8, 16].map((n) => [n, bayer(n)]));
const kernels: Record<string, number[][]> = {
  floyd: [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  atkinson: [
    [1, 0, 1 / 8],
    [2, 0, 1 / 8],
    [-1, 1, 1 / 8],
    [0, 1, 1 / 8],
    [1, 1, 1 / 8],
    [0, 2, 1 / 8],
  ],
  stucki: [
    [1, 0, 8 / 42],
    [2, 0, 4 / 42],
    [-2, 1, 2 / 42],
    [-1, 1, 4 / 42],
    [0, 1, 8 / 42],
    [1, 1, 4 / 42],
    [2, 1, 2 / 42],
    [-2, 2, 1 / 42],
    [-1, 2, 2 / 42],
    [0, 2, 4 / 42],
    [1, 2, 2 / 42],
    [2, 2, 1 / 42],
  ],
  sierraLite: [
    [1, 0, 0.5],
    [-1, 1, 0.25],
    [0, 1, 0.25],
  ],
};
function noise(x: number, y: number) {
  let n = Math.imul(x + 1013, 374761393) ^ Math.imul(y + 7919, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function pattern(id: string, x: number, y: number, w: number, h: number) {
  if (id.startsWith("bayer")) {
    const n = Number(id.slice(5));
    return matrices.get(n)![(y % n) * n + (x % n)];
  }
  if (id === "halftone") {
    const dx = (((x + 0.5) % 8) - 4) / 4,
      dy = (((y + 0.5) % 8) - 4) / 4;
    return Math.min(1, (dx * dx + dy * dy) / 1.5);
  }
  if (id === "radial") return (Math.hypot(x - w / 2, y - h / 2) % 7) / 7;
  if (id === "linesH") return ((y % 6) + 0.5) / 6;
  if (id === "linesV") return ((x % 6) + 0.5) / 6;
  if (id === "linesD") return (((x + y) % 8) + 0.5) / 8;
  if (id === "blueNoise") {
    // High-pass decorrelation suppresses broad clumps in the seeded white field.
    const neighbors =
      (noise(x - 1, y) + noise(x + 1, y) + noise(x, y - 1) + noise(x, y + 1)) /
      4;
    return clamp(0.5 + (noise(x, y) - neighbors) * 1.25, 0, 1);
  }
  return noise(x, y);
}
export function renderDither(input: Canvas, p: Params, scale = 1): Canvas {
  const strength = Number(p.ditherStrength ?? 100) / 100;
  if (strength === 0) return copy(input);
  const size = Math.max(1, Math.round(Number(p.ditherScale ?? 2) * scale)),
    small = resize(
      input,
      Math.ceil(input.width / size),
      Math.ceil(input.height / size),
    ),
    w = small.width,
    h = small.height,
    ctx = small.getContext("2d"),
    im = ctx.getImageData(0, 0, w, h),
    arr = Float32Array.from(im.data),
    paletteName = String(p.ditherPalette ?? "mono"),
    chroma = String(p.ditherChromaMode ?? "standard"),
    palette =
      paletteName === "custom"
        ? String(p.ditherCustom ?? "#000000,#ffffff")
            .split(",")
            .map((v) => rgb(v.trim()))
        : (DITHER_PALETTES[paletteName] ?? DITHER_PALETTES.mono),
    original = paletteName === "original",
    algo = String(p.ditherAlgo ?? "floyd"),
    kernel = kernels[algo],
    contrast = Number(p.ditherContrast ?? 110) / 100,
    bias = (0.5 - Number(p.ditherThreshold ?? 50) / 100) * 255,
    lum = palette.map((c) => luma(c[0], c[1], c[2]) * 255);
  for (let i = 0; i < arr.length; i += 4)
    for (let k = 0; k < 3; k++)
      arr[i + k] = clamp((arr[i + k] - 127.5) * contrast + 127.5 + bias);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!im.data[i + 3]) continue;
      const offset = kernel ? 0 : (pattern(algo, x, y, w, h) - 0.5) * 255,
        sample = [arr[i] + offset, arr[i + 1] + offset, arr[i + 2] + offset];
      let chosen: number[];
      if (original) {
        const tone = luma(...(sample as [number, number, number]));
        chosen = sample.map((_, k) => (tone >= 0.5 ? im.data[i + k] : 0));
      } else if (chroma === "perChannel") {
        chosen = sample.map((v, k) =>
          palette.reduce(
            (best, c) =>
              Math.abs(c[k] - v) < Math.abs(best - v) ? c[k] : best,
            palette[0][k],
          ),
        );
      } else {
        let best = 0,
          distance = Infinity;
        const tone = luma(...(sample as [number, number, number])) * 255;
        for (let j = 0; j < palette.length; j++) {
          const score =
            chroma === "luminance"
              ? (tone - lum[j]) ** 2
              : palette[j].reduce((s, v, k) => s + (sample[k] - v) ** 2, 0);
          if (score < distance) {
            distance = score;
            best = j;
          }
        }
        chosen = palette[best];
      }
      for (let k = 0; k < 3; k++) {
        const error = arr[i + k] - chosen[k];
        im.data[i + k] = chosen[k];
        if (kernel)
          for (const [dx, dy, weight] of kernel) {
            const nx = x + dx,
              ny = y + dy;
            if (nx >= 0 && nx < w && ny < h && im.data[(ny * w + nx) * 4 + 3])
              arr[(ny * w + nx) * 4 + k] += error * weight;
          }
      }
    }
  ctx.putImageData(im, 0, 0);
  const result = resize(small, input.width, input.height, false);
  // Source alpha stays exact even when pixel blocks cross a transparent boundary.
  const out = result.getContext("2d"),
    pixels = out.getImageData(0, 0, input.width, input.height),
    src = input
      .getContext("2d")
      .getImageData(0, 0, input.width, input.height).data;
  for (let i = 0; i < pixels.data.length; i += 4) {
    for (let k = 0; k < 3; k++)
      pixels.data[i + k] =
        pixels.data[i + k] * strength + src[i + k] * (1 - strength);
    pixels.data[i + 3] = src[i + 3];
  }
  out.putImageData(pixels, 0, 0);
  return result;
}
