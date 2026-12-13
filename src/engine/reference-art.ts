import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import {
  canvas,
  copy,
  pixelMap,
  clamp,
  luma,
  hex,
  rgb,
  random,
} from "./utils.js";
import { applyEffect } from "./effects.js";
import { bilinearSampler, warpImage } from "./reference-distortions.js";
import { spectrum } from "./reference-materials.js";
const IDS = new Set([
  "pixelsort",
  "oilpaint",
  "lowpoly",
  "comic",
  "sketch",
  "watercolor",
  "chrome",
  "hexmosaic",
  "stainedglass",
  "anaglyph",
  "thinfilm",
]);
const luminance = (q: number[]) => luma(q[0], q[1], q[2]);
function mesh(
  input: Canvas,
  cell: number,
  jitter: number,
  bias: number,
  stroke: number,
  seed: number,
) {
  const w = input.width,
    h = input.height,
    c = canvas(w, h),
    x = c.getContext("2d"),
    at = bilinearSampler(input),
    rng = random(seed),
    cols = Math.ceil(w / cell),
    rows = Math.ceil(h / cell),
    points: { x: number; y: number }[][] = [];
  for (let row = 0; row <= rows; row++) {
    points[row] = [];
    for (let col = 0; col <= cols; col++) {
      let px = Math.min(w, col * cell),
        py = Math.min(h, row * cell);
      const gx = luminance(at(px + 1, py)) - luminance(at(px - 1, py)),
        gy = luminance(at(px, py + 1)) - luminance(at(px, py - 1));
      if (col && col < cols)
        px += (rng() - 0.5) * cell * jitter + gx * cell * bias;
      if (row && row < rows)
        py += (rng() - 0.5) * cell * jitter + gy * cell * bias;
      points[row].push({ x: px, y: py });
    }
  }
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const a = points[row][col],
        b = points[row][col + 1],
        d = points[row + 1][col],
        e = points[row + 1][col + 1];
      for (const vertices of (row + col) % 2
        ? [
            [a, b, d],
            [b, e, d],
          ]
        : [
            [a, b, e],
            [a, e, d],
          ]) {
        const cx = vertices.reduce((s, v) => s + v.x, 0) / 3,
          cy = vertices.reduce((s, v) => s + v.y, 0) / 3,
          q = at(cx, cy);
        x.beginPath();
        vertices.forEach((v, i) =>
          i ? x.lineTo(v.x, v.y) : x.moveTo(v.x, v.y),
        );
        x.closePath();
        x.fillStyle = hex(q[0], q[1], q[2]);
        x.globalAlpha = q[3] / 255;
        x.fill();
        if (stroke) {
          x.strokeStyle = `rgba(15,21,24,${stroke})`;
          x.lineWidth = Math.max(0.3, stroke * 2);
          x.stroke();
        }
      }
    }
  return c;
}
export function referenceArt(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
) {
  if (!IDS.has(id)) return undefined;
  const input = p.invertToggle
      ? applyEffect(original, "invert", { amount: 100 })
      : original,
    w = input.width,
    h = input.height,
    n = (key: string, fallback = 0) => Number(p[key] ?? fallback),
    at = bilinearSampler(input);
  if (id === "pixelsort") {
    const c = copy(input),
      x = c.getContext("2d"),
      image = x.getImageData(0, 0, w, h),
      src = new Uint8ClampedArray(image.data),
      vertical = p.psortDir === "vertical",
      length = vertical ? h : w,
      count = vertical ? w : h,
      low = n("psort-low", 25) / 100,
      high = n("psort-high", 80) / 100,
      max = n("psort-max")
        ? Math.max(2, Math.round((length * n("psort-max")) / 100))
        : length;
    const offset = (line: number, k: number) =>
        (vertical ? k * w + line : line * w + k) * 4,
      brightness = (i: number) => luma(src[i], src[i + 1], src[i + 2]);
    const key = (i: number) => {
      const r = src[i] / 255,
        g = src[i + 1] / 255,
        b = src[i + 2] / 255,
        hi = Math.max(r, g, b),
        lo = Math.min(r, g, b),
        d = hi - lo;
      if (p.psortKey === "red") return r;
      if (p.psortKey === "saturation") return hi ? d / hi : 0;
      if (p.psortKey === "hue") {
        if (!d) return 0;
        return (
          (((hi === r
            ? (g - b) / d
            : hi === g
              ? (b - r) / d + 2
              : (r - g) / d + 4) +
            6) %
            6) /
          6
        );
      }
      return brightness(i);
    };
    for (let line = 0; line < count; line++) {
      let k = 0;
      while (k < length) {
        while (
          k < length &&
          (brightness(offset(line, k)) < low ||
            brightness(offset(line, k)) > high)
        )
          k++;
        const start = k;
        while (
          k < length &&
          k - start < max &&
          brightness(offset(line, k)) >= low &&
          brightness(offset(line, k)) <= high
        )
          k++;
        const indices = Array.from({ length: k - start }, (_, j) =>
          offset(line, start + j),
        ).sort(
          (a, b) => (key(a) - key(b)) * (p.psortOrder === "desc" ? -1 : 1),
        );
        indices.forEach((i, j) => {
          const to = offset(line, start + j);
          for (let channel = 0; channel < 4; channel++)
            image.data[to + channel] = src[i + channel];
        });
      }
    }
    x.putImageData(image, 0, 0);
    return { canvas: c };
  }
  if (id === "oilpaint") {
    const brush = Math.max(0.5, n("oil-brush", 6) * scale),
      levels = Math.round(4 + n("oil-detail", 100) / 5),
      poster = n("oil-levels"),
      counts = new Float64Array(levels),
      rr = new Float64Array(levels),
      gg = new Float64Array(levels),
      bb = new Float64Array(levels);
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        counts.fill(0);
        rr.fill(0);
        gg.fill(0);
        bb.fill(0);
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const q = at(x + ox * brush, y + oy * brush),
              bucket = Math.min(levels - 1, Math.floor(luminance(q) * levels));
            counts[bucket]++;
            rr[bucket] += q[0];
            gg[bucket] += q[1];
            bb[bucket] += q[2];
          }
        let best = 0;
        for (let i = 1; i < levels; i++) if (counts[i] > counts[best]) best = i;
        return [rr[best], gg[best], bb[best]].map((value) => {
          value /= Math.max(1, counts[best]);
          return poster
            ? (Math.round((value / 255) * Math.max(1, poster)) /
                Math.max(1, poster)) *
                255
            : value;
        });
      }),
    };
  }
  if (id === "lowpoly")
    return {
      canvas: mesh(
        input,
        Math.sqrt((w * h) / n("lp-density", 1640)),
        0.45,
        n("lp-bias", 100) / 100,
        n("lp-stroke", 8) / 100,
        n("lp-seed"),
      ),
    };
  if (id === "comic") {
    const smooth = applyEffect(
        input,
        "blur",
        { amount: n("cm-smooth", 40) * 0.035 },
        time,
        scale,
      ),
      s = bilinearSampler(smooth),
      levels = n("cm-levels", 5) - 1,
      thickness = n("cm-thickness", 1) * scale,
      threshold = n("cm-threshold", 45) / 250;
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const q = s(x, y),
          edge = Math.hypot(
            luminance(s(x - thickness, y)) - luminance(s(x + thickness, y)),
            luminance(s(x, y - thickness)) - luminance(s(x, y + thickness)),
          ),
          ink = (clamp((edge - threshold) * 5, 0, 1) * n("cm-ink", 90)) / 100;
        return q
          .slice(0, 3)
          .map(
            (value) =>
              (Math.round((value / 255) * levels) / levels) * 255 * (1 - ink),
          );
      }),
    };
  }
  if (id === "sketch") {
    const narrow = applyEffect(
        input,
        "blur",
        { amount: n("sk-scale", 2) * 0.5 },
        time,
        scale,
      ),
      wide = applyEffect(
        input,
        "blur",
        { amount: n("sk-scale", 2) * 1.5 },
        time,
        scale,
      ),
      a = bilinearSampler(narrow),
      b = bilinearSampler(wide),
      threshold = n("sk-threshold", 52) / 100,
      sharp = n("sk-phi", 60) / 8;
    return {
      canvas: pixelMap(input, (r, g, bl, alpha, x, y) => {
        const detail =
            luminance(a(x, y)) - (n("sk-tau", 100) / 100) * luminance(b(x, y)),
          line =
            p.skPenToggle === false
              ? 1
              : clamp(
                  0.5 +
                    Math.tanh((detail + (1 - threshold) * 0.09) * sharp * 6) *
                      0.5,
                  0,
                  1,
                ),
          shade = 1 - ((1 - luma(r, g, bl)) * n("sk-shading", 54)) / 250,
          v = 255 * line * shade;
        return [v * 0.98, v * 0.975, v * 0.94];
      }),
    };
  }
  if (id === "watercolor") {
    const washed = applyEffect(
        input,
        "blur",
        { amount: n("wc-wash", 45) * 0.055 },
        time,
        scale,
      ),
      s = bilinearSampler(washed),
      rng = random(71);
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const wobble = n("wc-wobble", 40) * scale * 0.11,
          q = s(
            x +
              Math.sin(
                y / Math.max(3, scale * 12) +
                  Math.sin(x / Math.max(3, scale * 23)),
              ) *
                wobble,
            y + Math.cos(x / Math.max(3, scale * 14)) * wobble,
          ),
          v = luminance(q),
          edge = Math.hypot(
            luminance(s(x + scale * 2, y)) - luminance(s(x - scale * 2, y)),
            luminance(s(x, y + scale * 2)) - luminance(s(x, y - scale * 2)),
          ),
          grain = (rng() - 0.5) * n("wc-grain", 30) * 0.75,
          wash = n("wc-wash", 45) / 180,
          pigment = n("wc-pigment", 60) / 100;
        return q
          .slice(0, 3)
          .map(
            (value) =>
              (value + (value - v * 255) * pigment * 0.5) *
                (1 - (edge * n("wc-edge", 55)) / 80) *
                (1 - wash) +
              250 * wash +
              grain,
          );
      }),
    };
  }
  if (id === "chrome") {
    const smooth = applyEffect(
        input,
        "blur",
        { amount: n("ch-smooth", 50) * 0.07 },
        time,
        scale,
      ),
      s = bilinearSampler(smooth),
      angle = (n("ch-light", 135) * Math.PI) / 180,
      tints: Record<string, number[]> = {
        steel: [0.83, 0.93, 1.08],
        gold: [1.12, 0.88, 0.4],
        copper: [1.1, 0.59, 0.4],
        mono: [1, 1, 1],
      };
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const v = luminance(s(x, y)),
          dx = luminance(s(x + scale, y)) - luminance(s(x - scale, y)),
          dy = luminance(s(x, y + scale)) - luminance(s(x, y - scale)),
          reflection =
            0.45 +
            0.42 *
              Math.sin(
                v * n("ch-bands", 6) * Math.PI * 2 +
                  dx * Math.cos(angle) * 5 +
                  dy * Math.sin(angle) * 5,
              ),
          shine =
            (Math.pow(Math.max(0, 1 - Math.abs(v - 0.72) * 3), 8) *
              n("ch-shine", 60)) /
            100,
          tint =
            p.chTint === "oilslick"
              ? spectrum(v + angle / 7, 0.6, 0.6).map((q) => q / 180)
              : tints[String(p.chTint)] || tints.steel;
        return tint.map((q) => (reflection + shine) * 230 * q);
      }),
    };
  }
  if (id === "hexmosaic") {
    const c = canvas(w, h),
      x = c.getContext("2d"),
      size = n("hex-size", 16) * scale,
      flat = p.hexOrient === "flat",
      grout = n("hex-grout") / 100;
    x.fillStyle = p.hexGroutColor === "white" ? "#ffffff" : "#060708";
    x.fillRect(0, 0, w, h);
    const dx = flat ? size * 1.5 : Math.sqrt(3) * size,
      dy = flat ? Math.sqrt(3) * size : size * 1.5;
    for (let row = -1; row <= h / dy + 1; row++)
      for (let col = -1; col <= w / dx + 1; col++) {
        const cx = col * dx + (flat ? 0 : ((row % 2) * dx) / 2),
          cy = row * dy + (flat ? ((col % 2) * dy) / 2 : 0),
          q = at(cx, cy);
        x.fillStyle = hex(q[0], q[1], q[2]);
        x.globalAlpha = q[3] / 255;
        x.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2 + (flat ? 0 : Math.PI / 6),
            px = cx + Math.cos(angle) * size * (1 - grout * 0.6),
            py = cy + Math.sin(angle) * size * (1 - grout * 0.6);
          if (i) x.lineTo(px, py);
          else x.moveTo(px, py);
        }
        x.closePath();
        x.fill();
      }
    return { canvas: c };
  }
  if (id === "stainedglass") {
    const cell = n("sg-cells", 26) * scale,
      pattern = String(p.sgPattern),
      lead = n("sg-lead", 2) * scale,
      colour = (q: number[], x: number, y: number) => {
        const v = luminance(q),
          saturation = 1 + n("sg-sat", 60) / 70,
          c =
            p.sgColorMode === "palette"
              ? spectrum(
                  (Math.floor(x / cell) + Math.floor(y / cell) * 3) * 0.13,
                  0.7,
                  0.4 + v * 0.35,
                )
              : q.slice(0, 3).map((k) => v * 255 + (k - v * 255) * saturation);
        return c;
      };
    const c = canvas(w, h),
      x = c.getContext("2d");
    x.fillStyle = "#101317";
    x.fillRect(0, 0, w, h);
    x.shadowColor = "#f5e5ac";
    x.shadowBlur = n("sg-glow", 40) * scale * 0.1;
    for (let row = -1; row < h / cell + 1; row++)
      for (let col = -1; col < w / cell + 1; col++) {
        const xx = col * cell,
          yy = row * cell,
          jitter = n("sg-jitter", 70) / 100,
          offset = Math.sin(row * 12.7 + col * 31.1) * cell * jitter * 0.15,
          q = at(xx + cell / 2 + offset, yy + cell / 2),
          v = colour(q, xx, yy);
        x.fillStyle = hex(...(v as [number, number, number]));
        x.strokeStyle = "#11151c";
        x.lineWidth = lead;
        x.beginPath();
        if (pattern === "rose") {
          x.arc(xx + cell / 2, yy + cell / 2, cell * 0.58, 0, Math.PI * 2);
        } else if (pattern === "hexagon") {
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            x.lineTo(
              xx + cell / 2 + Math.cos(a) * cell * 0.56,
              yy + cell / 2 + Math.sin(a) * cell * 0.56,
            );
          }
          x.closePath();
        } else if (pattern === "diamond") {
          x.moveTo(xx + cell / 2, yy);
          x.lineTo(xx + cell, yy + cell / 2);
          x.lineTo(xx + cell / 2, yy + cell);
          x.lineTo(xx, yy + cell / 2);
          x.closePath();
        } else if (pattern === "triangle" || pattern === "shards") {
          x.moveTo(xx, yy);
          x.lineTo(xx + cell, yy + offset);
          x.lineTo(xx + cell * (0.25 + jitter * 0.5), yy + cell);
          x.closePath();
        } else if (pattern === "fan") {
          x.moveTo(xx, yy + cell);
          x.arc(xx, yy + cell, cell * 1.05, -Math.PI / 2, -Math.PI / 8);
          x.closePath();
        } else if (pattern === "chevron") {
          x.moveTo(xx, yy);
          x.lineTo(xx + cell / 2, yy + cell * 0.4 + offset);
          x.lineTo(xx + cell, yy);
          x.lineTo(xx + cell, yy + cell * 0.6);
          x.lineTo(xx + cell / 2, yy + cell);
          x.lineTo(xx, yy + cell * 0.6);
          x.closePath();
        } else x.rect(xx + offset, yy, cell, cell);
        x.fill();
        x.stroke();
      }
    return { canvas: c };
  }
  if (id === "anaglyph") {
    const blurred = applyEffect(
        input,
        "blur",
        { amount: n("ag-blur", 60) * 0.08 },
        time,
        scale,
      ),
      depth = bilinearSampler(blurred),
      disparity = n("ag-disparity", 40) * scale * 0.45,
      focus = n("ag-focus", 50) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const z = luminance(depth(x, y)),
          offset = (z - focus) * disparity,
          left = at(x + offset, y),
          right = at(x - offset, y);
        if (p.agScheme === "greenmagenta") return [right[0], left[1], right[2]];
        if (p.agScheme === "chromadepth") {
          const c = spectrum((1 - z) * 0.7, 0.85, 0.5);
          return [r, g, b].map(
            (v, k) => v + ((c[k] - v) * n("ag-disparity", 40)) / 100,
          );
        }
        return [left[0], right[1], right[2]];
      }),
    };
  }
  const thickness = n("tf-thickness", 40) / 100,
    bands = n("tf-bands", 45) / 100,
    swirl = n("tf-swirl", 55) / 100,
    sheen = n("tf-sheen", 80) / 100,
    hue = n("tf-hue") / 360;
  return {
    canvas: pixelMap(input, (r, g, b, a, x, y) => {
      const u = x / w - 0.5,
        v = y / h - 0.5,
        field =
          luma(r, g, b) * (1 + bands * 5) +
          thickness * 2 +
          Math.sin(Math.atan2(v, u) * 3 + Math.hypot(u, v) * 9 + time) *
            swirl *
            0.5,
        c = spectrum(field + hue, 0.78, 0.58),
        light = 0.35 + luma(r, g, b) * 0.9;
      return [r, g, b].map(
        (value, k) => value * (1 - sheen) + c[k] * light * sheen,
      );
    }),
  };
}
