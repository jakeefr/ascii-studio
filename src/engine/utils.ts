import { createCanvas, GlobalFonts, type Canvas } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
for (const [file, name] of [
  ["Geist.ttf", "Geist Sans"],
  ["GeistMono.ttf", "Geist Mono"],
  ["PressStart2P-Regular.ttf", "Press Start 2P"],
]) {
  const path = resolve("public/fonts", file);
  if (existsSync(path)) GlobalFonts.registerFromPath(path, name);
}
// Fontshare permits the owner's personal local use, but not redistribution.
// Keep this optional face in the private data directory, outside the source tree.
const personalSatoshi = resolve('.local-data/fonts/bundled/Satoshi-Variable.ttf');
if (existsSync(personalSatoshi)) GlobalFonts.registerFromPath(personalSatoshi, 'Satoshi');
export const canvas = (w: number, h: number) =>
  createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
export const clamp = (n: number, a = 0, b = 255) => Math.max(a, Math.min(b, n));
export const hex = (r: number, g: number, b: number) =>
  "#" +
  [r, g, b]
    .map((v) => Math.round(clamp(v)).toString(16).padStart(2, "0"))
    .join("");
export const rgb = (s: string) => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
export const luma = (r: number, g: number, b: number) =>
  (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
export function random(seed: number) {
  let a = seed | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const PALETTES: Record<string, string[]> = {
  mint: ["#07120f", "#174b3c", "#438a68", "#94d7ac", "#ecf9de"],
  amber: ["#140c07", "#643c1e", "#c68135", "#efc56d", "#fff0c2"],
  rose: ["#160c1a", "#50233e", "#a95177", "#e9a4b1", "#ffefe0"],
  ice: ["#080f18", "#163952", "#397b99", "#96d9d9", "#effaf4"],
  cobalt: ["#080c27", "#1538a5", "#386ee6", "#9bb7f1", "#f4eee0"],
  paper: ["#161c20", "#515858", "#93968a", "#cfcebb", "#f6f0dc"],
};
export function paletteAt(name: string, t: number) {
  const p = PALETTES[name] || PALETTES.mint;
  const f = clamp(t, 0, 1) * (p.length - 1),
    i = Math.min(p.length - 2, Math.floor(f)),
    a = rgb(p[i]),
    b = rgb(p[i + 1]),
    m = f - i;
  return hex(
    ...(a.map((v, j) => v + (b[j] - v) * m) as [number, number, number]),
  );
}
export function copy(input: Canvas): Canvas {
  const c = canvas(input.width, input.height);
  c.getContext("2d").drawImage(input, 0, 0);
  return c;
}
export function resize(input: Canvas, w: number, h: number, smooth = true) {
  const c = canvas(w, h),
    x = c.getContext("2d");
  x.imageSmoothingEnabled = smooth;
  x.drawImage(input, 0, 0, c.width, c.height);
  return c;
}
export function pixelMap(
  input: Canvas,
  fn: (
    r: number,
    g: number,
    b: number,
    a: number,
    x: number,
    y: number,
  ) => number[],
) {
  const c = copy(input),
    ctx = c.getContext("2d"),
    im = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < im.data.length; i += 4) {
    const result = fn(
      im.data[i],
      im.data[i + 1],
      im.data[i + 2],
      im.data[i + 3],
      (i / 4) % c.width,
      Math.floor(i / 4 / c.width),
    );
    for (let j = 0; j < result.length; j++) im.data[i + j] = clamp(result[j]);
  }
  ctx.putImageData(im, 0, 0);
  return c;
}
