import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type {ProcessingSettings} from '../shared/processing.js';
import {motionPathSamples} from '../shared/motion-path.js';
import { copy, clamp, pixelMap } from "./utils.js";
import { applyEffect } from "./effects.js";
import { drawGlyphs } from "./glyphs.js";
const IDS = new Set([
  "cross",
  "diamond",
  "lines",
  "diagonal",
  "pinch",
  "spherize",
  "twirl",
  "ripple",
  "zigzag",
  "polar",
  "shear",
  "droste",
  "motionblur",
  "gaussianblur",
]);
export function bilinearSampler(input: Canvas) {
  const w = input.width,
    h = input.height,
    data = input.getContext("2d").getImageData(0, 0, w, h).data;
  return (x: number, y: number) => {
    x = clamp(x, 0, w - 1);
    y = clamp(y, 0, h - 1);
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy;
    let red = 0,
      green = 0,
      blue = 0,
      alpha = 0;
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy),
          i = (Math.min(h - 1, iy + dy) * w + Math.min(w - 1, ix + dx)) * 4,
          a = (data[i + 3] / 255) * weight;
        red += data[i] * a;
        green += data[i + 1] * a;
        blue += data[i + 2] * a;
        alpha += a;
      }
    return alpha
      ? [red / alpha, green / alpha, blue / alpha, alpha * 255]
      : [0, 0, 0, 0];
  };
}
export function warpImage(
  input: Canvas,
  transform: (x: number, y: number) => [number, number],
) {
  const sample = bilinearSampler(input);
  return pixelMap(input, (r, g, b, a, x, y) => sample(...transform(x, y)));
}
export function referenceDistortion(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  processing?:ProcessingSettings,
) {
  if (!IDS.has(id)) return undefined;
  const n = (key: string, fallback = 0) => Number(p[key] ?? fallback),
    glyphs: Record<string, string> = {
      cross: " +✚",
      diamond: " ◇◆",
      lines: " ▁▂▃▄▅▆▇█",
      diagonal: " /╱╲",
    };
  if (glyphs[id]) {
    const out = drawGlyphs(
      original,
      p.randomCharsToggle ? "mixed" : "characters",
      {
        cell: n("fontSize", 11),
        chars: glyphs[id],
        background: String(p.background || "#080808"),
        colorMode: "source",
        foreground: "#ffffff",
        backdrop: "solid",
        coverage: n("coverage", 100),
        shadow: n("hideShadows", 8),
        opacity: n("charOpacity", 100),
        invert: Boolean(p.invertToggle),
      },
      scale,
      time,
    );
    if (p.dotGridToggle) {
      const x = out.canvas.getContext("2d"),
        cell = n("fontSize", 11) * scale;
      x.fillStyle = "#ffffff44";
      for (let yy = 0; yy < original.height; yy += cell)
        for (let xx = 0; xx < original.width; xx += cell * 0.62) {
          x.beginPath();
          x.arc(xx, yy, Math.max(0.3, scale * 0.5), 0, Math.PI * 2);
          x.fill();
        }
      return { canvas: out.canvas };
    }
    return out;
  }
  const input = p.invertToggle
      ? applyEffect(original, "invert", { amount: 100 })
      : original,
    w = input.width,
    h = input.height,
    cx = (w * n("centerX", 50)) / 100,
    cy = (h * n("centerY", 50)) / 100;
  if (id === "gaussianblur")
    return {
      canvas: applyEffect(
        input,
        "blur",
        { amount: n("gb-amount", 40) * 0.16 },
        time,
        scale,
      ),
    };
  if (id === "motionblur") {
    const amount = n("motion-amount", 35) * scale;
    if (!amount) return { canvas: copy(input) };
    const sample = bilinearSampler(input),
      count = 15,path=motionPathSamples(processing?.motionPath?.points||[],count);
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        let red = 0,
          green = 0,
          blue = 0,
          alpha = 0;
        for (let i = 0; i < count; i++) {
          const q = sample(x + path[i].x * amount, y+path[i].y*amount),
            coverage = q[3] / 255;
          red += q[0] * coverage;
          green += q[1] * coverage;
          blue += q[2] * coverage;
          alpha += coverage;
        }
        return alpha
          ? [red / alpha, green / alpha, blue / alpha, (alpha / count) * 255]
          : [0, 0, 0, 0];
      }),
    };
  }
  const amount = n("distort-amount", 50);
  if (!amount && id !== "polar" && id !== "droste")
    return { canvas: copy(input) };
  const radius = (Math.min(w, h) * n("distort-radius", 100)) / 200;
  return {
    canvas: warpImage(input, (x, y) => {
      const dx = x - cx,
        dy = y - cy,
        length = Math.hypot(dx, dy),
        r = length / Math.max(radius, 0.001),
        theta = Math.atan2(dy, dx);
      if (
        id === "pinch" ||
        id === "spherize" ||
        id === "twirl" ||
        id === "zigzag"
      ) {
        if (r >= 1 || length < 1e-8) return [x, y];
        let distance = r,
          angle = theta;
        if (id === "pinch") distance = Math.pow(r, Math.exp(amount / 100));
        if (id === "spherize")
          distance =
            r +
            ((Math.asin(clamp(r, 0, 1)) / (Math.PI / 2) - r) * amount) / 100;
        if (id === "twirl")
          angle += ((amount * Math.PI) / 180) * (1 - r) * (1 - r);
        if (id === "zigzag")
          distance +=
            ((Math.sin(r * n("distort-ridges", 20) * Math.PI * 2) * amount) /
              1500) *
            (1 - r);
        return [
          cx + Math.cos(angle) * distance * radius,
          cy + Math.sin(angle) * distance * radius,
        ];
      }
      if (id === "ripple")
        return [
          x +
            Math.sin(
              (y / Math.max(2, n("distort-wave", 40) * scale)) * Math.PI * 2,
            ) *
              amount *
              scale *
              0.35,
          y,
        ];
      if (id === "shear")
        return [
          x +
            Math.sin(((y / h) * Math.PI * 2 * n("distort-period", 100)) / 100) *
              amount *
              scale *
              0.35,
          y,
        ];
      if (id === "polar") {
        const rotation = (amount / 100) * Math.PI * 2;
        if (p.distortPolarMode === "polar2rect") {
          const angle = (x / w) * Math.PI * 2 + rotation,
            rad = ((y / h) * Math.min(w, h)) / 2;
          return [cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad];
        }
        return [
          (((theta + rotation) / (Math.PI * 2) + 1) % 1) * w,
          clamp(length / (Math.min(w, h) / 2), 0, 1) * h,
        ];
      }
      const zoom = n("dr-zoom", 3),
        rn = Math.max(0.00001, length / (Math.min(w, h) * 0.5)),
        cycles = Math.floor(-Math.log(rn) / Math.log(zoom)),
        wrapped = rn * Math.pow(zoom, cycles),
        angle =
          theta +
          (n("dr-spin") * Math.PI) / 180 +
          (Math.log(rn) * n("dr-twist", 20)) / 70;
      return [
        cx + Math.cos(angle) * wrapped * Math.min(w, h) * 0.5,
        cy + Math.sin(angle) * wrapped * Math.min(w, h) * 0.5,
      ];
    }),
  };
}
