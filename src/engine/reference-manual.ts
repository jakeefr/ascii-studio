import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type { ManualGeometry } from "../shared/manual.js";
import {
  canvas,
  copy,
  pixelMap,
  clamp,
  luma,
  rgb,
  hex,
  random,
} from "./utils.js";
import { bilinearSampler } from "./reference-distortions.js";
import { applyEffect } from "./effects.js";
type Region = { x: number; y: number; w: number; h: number };
export function referenceManual(
  input: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  manual?: ManualGeometry,
) {
  if (!["specimen", "forensics", "smudge"].includes(id)) return;
  const w = input.width,
    h = input.height,
    n = (key: string, f = 0) => Number(p[key] ?? f),
    c = copy(input),
    x = c.getContext("2d"),
    at = bilinearSampler(input),
    rng = random(n(id === "specimen" ? "specimen-seed" : "forensics-seed", 42));
  if (id === "smudge") {
    const low = rgb(String(p.smudgeShadow || "#10212c")),
      high = rgb(String(p.smudgeHighlight || "#ead2a3"));
    // Sample the immutable original along each actual brush segment. No synthetic marks.
    for (const stroke of manual?.strokes || []) {
      const radius =
          (stroke.radius * Math.min(w, h) * n("smudge-radius", 18)) / 18,
        strength = (stroke.strength * n("smudge-strength", 100)) / 100,
        colored = n("smudge-color") / 100,
        reveal = n("smudge-reveal", 40) / 100;
      for (let i = 1; i < stroke.points.length; i++) {
        const a = stroke.points[i - 1],
          b = stroke.points[i],
          ax = a.x * w,
          ay = a.y * h,
          bx = b.x * w,
          by = b.y * h,
          dx = bx - ax,
          dy = by - ay,
          len2 = dx * dx + dy * dy;
        if (!len2) continue;
        const left = Math.max(0, Math.floor(Math.min(ax, bx) - radius)),
          top = Math.max(0, Math.floor(Math.min(ay, by) - radius)),
          right = Math.min(w, Math.ceil(Math.max(ax, bx) + radius)),
          bottom = Math.min(h, Math.ceil(Math.max(ay, by) + radius));
        const im = x.getImageData(left, top, right - left, bottom - top);
        for (let yy = top; yy < bottom; yy++)
          for (let xx = left; xx < right; xx++) {
            const t = clamp(((xx - ax) * dx + (yy - ay) * dy) / len2, 0, 1),
              distance = Math.hypot(xx - (ax + t * dx), yy - (ay + t * dy));
            if (distance >= radius) continue;
            const influence = (1 - distance / radius) ** 2 * strength,
              q = at(xx - dx * influence * 0.7, yy - dy * influence * 0.7),
              tone = luma(q[0], q[1], q[2]),
              offset = ((yy - top) * (right - left) + xx - left) * 4;
            for (let k = 0; k < 3; k++) {
              const target =
                q[k] * (1 - colored) +
                (low[k] + (high[k] - low[k]) * tone) * colored;
              im.data[offset + k] =
                im.data[offset + k] * (1 - influence) +
                target * influence * (1 - reveal * 0.15);
            }
          }
        x.putImageData(im, left, top);
      }
    }
    return { canvas: c };
  }
  let regions: Region[] = [];
  if (p[id === "specimen" ? "specimenManualToggle" : "forensicsManualToggle"])
    regions = manual?.regions || [];
  else {
    const count =
      id === "specimen"
        ? Math.max(1, Math.round(n("specimen-swatchCount", 100) / 15))
        : Math.round(n("forensics-regions", 2));
    for (let i = 0; i < count; i++) {
      const size =
          id === "specimen"
            ? n("specimen-boxSize", 133) / 500
            : n("forensics-size", 45) / 200,
        rw = size * (0.5 + rng() * 0.8),
        rh = size * (0.5 + rng() * 0.8);
      regions.push({ x: rng() * (1 - rw), y: rng() * (1 - rh), w: rw, h: rh });
    }
  }
  if (id === "specimen") {
    const ink = String(p.specimenInk || "#eae8d7"),
      blur = applyEffect(
        input,
        "blur",
        { amount: n("specimen-blur") },
        0,
        scale,
      ),
      weight = Math.max(0.3, (n("specimen-boxWeight", 400) / 200) * scale),
      round = n("specimen-radius", 24) * scale * 0.3;
    x.strokeStyle = ink;
    x.fillStyle = ink;
    x.lineWidth = weight;
    x.font = `${Math.max(scale, n("specimen-labelSize", 100) * 0.07 * scale)}px "Geist Mono"`;
    let previous: Region | undefined;
    for (const [index, r] of regions.entries()) {
      const left = r.x * w,
        top = r.y * h,
        rw = r.w * w,
        rh = r.h * h;
      x.save();
      x.beginPath();
      x.roundRect(left, top, rw, rh, Math.min(round, rw / 2, rh / 2));
      x.clip();
      x.drawImage(blur, 0, 0);
      x.restore();
      x.beginPath();
      x.roundRect(left, top, rw, rh, Math.min(round, rw / 2, rh / 2));
      x.stroke();
      if (p.specimenOverlay !== "none")
        x.fillText(
          `${String(index + 1).padStart(2, "0")} / ${r.x.toFixed(2)}, ${r.y.toFixed(2)}`,
          left,
          Math.max(8 * scale, top - 5 * scale),
        );
      if (previous && n("specimen-connectors", 35) > 0) {
        x.save();
        x.globalAlpha = n("specimen-connectors", 35) / 100;
        x.beginPath();
        x.moveTo(
          (previous.x + previous.w / 2) * w,
          (previous.y + previous.h / 2) * h,
        );
        x.lineTo(left + rw / 2, top + rh / 2);
        x.stroke();
        x.restore();
      }
      previous = r;
    }
    return { canvas: c };
  }
  // Forensic overlays remain restricted to the selected regions when manual mode is on.
  const amount = n("forensics-overlay", 55) / 100,
    soft = n("forensics-softness", 12) / 100;
  return {
    canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
      let mask = 0;
      for (const region of regions) {
        const u = (xx / w - region.x) / region.w,
          v = (yy / h - region.y) / region.h;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        mask = Math.max(
          mask,
          soft ? clamp(Math.min(u, v, 1 - u, 1 - v) / soft, 0, 1) : 1,
        );
      }
      if (!mask) return [r, g, b, a];
      const q = at(xx, yy),
        tone = luma(r, g, b),
        edge =
          Math.abs(
            luma(
              ...(at(xx + scale, yy).slice(0, 3) as [number, number, number]),
            ) - tone,
          ) +
          Math.abs(
            luma(
              ...(at(xx, yy + scale).slice(0, 3) as [number, number, number]),
            ) - tone,
          ),
        chroma = n("forensics-chroma", 35) * scale * 0.08,
        scan =
          Math.sin(
            (yy / scale) * 0.6 + time * n("forensics-scanspeed", 15) * 0.1,
          ) > 0
            ? 1
            : 0.7,
        ascii = n("forensics-ascii") / 100,
        glyph =
          (Math.floor(xx / (5 * scale)) + Math.floor(yy / (8 * scale))) % 3 ===
          0
            ? 1
            : 0.4,
        target = [at(xx + chroma, yy)[0], q[1], at(xx - chroma, yy)[2]].map(
          (v) =>
            (v * scan +
              edge * n("forensics-edge", 45) * 12 +
              (rng() - 0.5) * n("forensics-noise", 20)) *
            (1 - ascii + glyph * ascii),
        );
      return [r, g, b]
        .map((v, k) => v + (target[k] - v) * mask * amount)
        .concat(a);
    }),
  };
}
