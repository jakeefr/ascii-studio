import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type {ProcessingSettings} from '../shared/processing.js';
import {paletteColor} from './palette.js';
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
import { bilinearSampler } from "./reference-distortions.js";
import { spectrum } from "./reference-materials.js";
const IDS = new Set([
  "truchet",
  "isoextrude",
  "flowfield",
  "warhol",
  "shatter",
  "lattice",
  "topography",
  "prism",
  "marble",
  "dreamdust",
  "forms",
  "schematic",
  "crystallize",
  "mezzotint",
  "pointillize",
]);
const lum = (q: number[]) => luma(q[0], q[1], q[2]);
export function referenceGeometry(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  processing?:ProcessingSettings,
) {
  if (!IDS.has(id)) return undefined;
  const input = p.invertToggle
      ? applyEffect(original, "invert", { amount: 100 })
      : original,
    w = input.width,
    h = input.height,
    n = (key: string, fallback = 0) => Number(p[key] ?? fallback),
    at = bilinearSampler(input),
    c = canvas(w, h),
    x = c.getContext("2d"),
    rng = random(42);
  if (id === "truchet") {
    const cell = (8 + n("tr-tile") * 0.55) * scale,
      weight = cell * (0.02 + n("tr-weight", 30) / 250);
    x.fillStyle = p.trColor === "ink" ? "#ede9df" : "#070a0d";
    x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = lum(q);
        x.save();
        x.beginPath();
        x.rect(xx, yy, cell, cell);
        x.clip();
        x.strokeStyle =
          p.trColor === "source"
            ? hex(q[0], q[1], q[2])
            : p.trColor === "ink"
              ? "#192c30"
              : "#eae7d9";
        x.fillStyle = x.strokeStyle;
        x.globalAlpha =
          (clamp(v * 1.4 - n("tr-tone") / 100, 0, 1) * q[3]) / 255;
        x.lineWidth = weight;
        const turn = rng() > 0.5;
        if (p.trStyle === "triangle") {
          x.beginPath();
          x.moveTo(xx, yy);
          x.lineTo(xx + cell, turn ? yy : yy + cell);
          x.lineTo(xx, yy + cell);
          x.closePath();
          x.fill();
        } else if (p.trStyle === "diagonal") {
          x.beginPath();
          x.moveTo(xx, turn ? yy : yy + cell);
          x.lineTo(xx + cell, turn ? yy + cell : yy);
          x.stroke();
        } else {
          for (const [cx, cy, start] of turn
            ? [
                [xx, yy, 0],
                [xx + cell, yy + cell, Math.PI],
              ]
            : [
                [xx + cell, yy, Math.PI / 2],
                [xx, yy + cell, -Math.PI / 2],
              ]) {
            x.beginPath();
            x.arc(cx, cy, cell * 0.5, start, start + Math.PI / 2);
            x.stroke();
          }
        }
        x.restore();
      }
    return { canvas: c };
  }
  if (id === "isoextrude") {
    const cell = (5 + n("ce-cell", 55) * 0.55) * scale,
      height = (n("ce-height", 55) / 100) * Math.min(w, h) * 0.23,
      gap = n("ce-gap", 12) / 160,
      angle = (n("ce-rotate", 45) * Math.PI) / 180,
      pitch = (n("ce-pitch", 32) * Math.PI) / 180,
      zoom = n("ce-zoom", 100) / 100,
      light = n("ce-light", 55) / 100;
    x.fillStyle = "#080a0e";
    x.fillRect(0, 0, w, h);
    const project = (u: number, v: number, z: number) => {
      const xx = u - w / 2,
        yy = v - h / 2,
        rx = xx * Math.cos(angle) - yy * Math.sin(angle),
        ry = xx * Math.sin(angle) + yy * Math.cos(angle),
        perspective =
          p.ceProject === "persp" ? 1 / (1 + (ry / Math.max(w, h)) * 0.55) : 1;
      return [
        w / 2 + rx * zoom * perspective,
        h / 2 +
          (ry * Math.sin(pitch) - z * Math.cos(pitch)) * zoom * perspective,
      ];
    };
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = lum(q),
          z = v * height,
          col =
            p.ceColor === "mono"
              ? [200, 208, 211]
              : p.ceColor === "heat"
                ? spectrum((1 - v) * 0.65, 0.8, 0.55)
                : q.slice(0, 3),
          s = cell * (1 - gap),
          faces = [
            [
              [xx, yy, z],
              [xx + s, yy, z],
              [xx + s, yy + s, z],
              [xx, yy + s, z],
            ],
            [
              [xx + s, yy, 0],
              [xx + s, yy, z],
              [xx + s, yy + s, z],
              [xx + s, yy + s, 0],
            ],
            [
              [xx, yy + s, 0],
              [xx, yy + s, z],
              [xx + s, yy + s, z],
              [xx + s, yy + s, 0],
            ],
          ];
        faces.forEach((face, index) => {
          x.beginPath();
          face.forEach((point, i) => {
            const xy = project(point[0], point[1], point[2]);
            if (i) x.lineTo(xy[0], xy[1]);
            else x.moveTo(xy[0], xy[1]);
          });
          x.closePath();
          x.globalAlpha = q[3] / 255;
          const gain =
            index === 0
              ? 0.85 + light * 0.35
              : index === 1
                ? 0.4 + light * 0.4
                : 0.25 + light * 0.3;
          x.fillStyle = hex(
            ...(col.map((v) => v * gain) as [number, number, number]),
          );
          x.fill();
        });
      }
    return { canvas: c };
  }
  if (id === "flowfield") {
    x.fillStyle = p.ffColor === "ink" ? "#eee9dc" : "#05090b";
    x.fillRect(0, 0, w, h);
    x.lineWidth = Math.max(0.2, scale * (0.1 + n("ff-weight", 100) / 80));
    x.lineCap = "round";
    const count = n("ff-density", 6000),
      steps = Math.max(3, Math.round(n("ff-length", 46) / 4)),
      distance = (n("ff-length", 46) * scale) / steps;
    for (let i = 0; i < count; i++) {
      let px = rng() * w,
        py = rng() * h;
      const q = at(px, py),
        v = lum(q);
      x.strokeStyle =
        p.ffColor === "source"
          ? hex(q[0], q[1], q[2])
          : p.ffColor === "ink"
            ? "#18303b"
            : "#ebeadd";
      x.globalAlpha = (q[3] / 255) * (0.15 + v * 0.7);
      x.beginPath();
      x.moveTo(px, py);
      for (let j = 0; j < steps; j++) {
        const dx = lum(at(px + scale * 2, py)) - lum(at(px - scale * 2, py)),
          dy = lum(at(px, py + scale * 2)) - lum(at(px, py - scale * 2)),
          angle =
            Math.atan2(dy, dx) +
            Math.PI / 2 +
            (Math.sin((px / w) * 8 + (py / h) * 5 + time) * n("ff-swirl")) / 25;
        px += Math.cos(angle) * distance;
        py += Math.sin(angle) * distance;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    return { canvas: c };
  }
  if (id === "warhol") {
    const count = n("wh-grid", 3),
      cw = w / count,
      ch = h / count,
      gap = n("wh-gap", 13) / 200,
      levels = n("wh-levels", 4) - 1,
      palettes: Record<string, number[]> = {
        pop: [0.0, 0.15, 0.55, 0.78, 0.38, 0.9],
        neon: [0.32, 0.55, 0.83, 0.92, 0.12],
        acid: [0.18, 0.3, 0.55, 0.8],
        warm: [0.0, 0.05, 0.1, 0.95],
      };
    const hues = palettes[String(p.whPalette)] || palettes.pop;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const col = Math.floor(xx / cw),
          row = Math.floor(yy / ch),
          u = xx / cw - col,
          v = yy / ch - row;
        if (u < gap || v < gap || u > 1 - gap || v > 1 - gap)
          return [12, 12, 16, a];
        const q = at(
            ((u - gap) / (1 - gap * 2)) * w,
            ((v - gap) / (1 - gap * 2)) * h,
          ),
          tone = clamp(
            (lum(q) - 0.5) * (1 + n("wh-contrast", 43) / 50) + 0.5,
            0,
            1,
          ),
          step = Math.round(tone * levels) / levels,
          hue = hues[(row * count + col) % hues.length];
        return spectrum(hue + step * 0.14, 0.85, 0.12 + step * 0.7).concat(
          q[3],
        );
      }),
    };
  }
  if (id === "shatter") {
    const cx = (w * n("centerX", 50)) / 100,
      cy = (h * n("centerY", 50)) / 100,
      count = Math.round(5 + n("sh-cracks", 100) * 0.28),
      reach = Math.hypot(w, h) * 2,
      spread = (n("sh-spread", 30) / 100) * Math.min(w, h) * 0.12,
      seam = n("sh-seam", 14) * scale * 0.08;
    x.fillStyle = "#080a0c";
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2,
        b = ((i + 1) / count) * Math.PI * 2,
        shift = spread * (0.35 + rng() * 0.65),
        dx = Math.cos((a + b) / 2) * shift,
        dy = Math.sin((a + b) / 2) * shift;
      x.save();
      x.beginPath();
      x.moveTo(cx + dx, cy + dy);
      x.lineTo(cx + Math.cos(a) * reach + dx, cy + Math.sin(a) * reach + dy);
      x.lineTo(cx + Math.cos(b) * reach + dx, cy + Math.sin(b) * reach + dy);
      x.closePath();
      x.clip();
      x.drawImage(input, dx, dy);
      x.restore();
      if (seam) {
        x.strokeStyle = "#ecf4f48c";
        x.lineWidth = seam;
        x.beginPath();
        x.moveTo(cx + dx, cy + dy);
        x.lineTo(cx + Math.cos(a) * reach + dx, cy + Math.sin(a) * reach + dy);
        x.stroke();
      }
    }
    return { canvas: c };
  }
  if (id === "lattice") {
    const cell = (5 + n("lattice-resolution", 69) * 0.5) * scale,
      threshold = n("lattice-threshold", 60) / 160,
      dimming = n("lattice-dimming", 40) / 100;
    x.drawImage(input, 0, 0);
    x.fillStyle = `rgba(0,0,0,${dimming})`;
    x.fillRect(0, 0, w, h);
    const points: { x: number; y: number; q: number[]; v: number }[][] = [];
    for (let row = 0; row < h / cell; row++) {
      points[row] = [];
      for (let col = 0; col < w / cell; col++) {
        const px = (col + 0.5) * cell,
          py = (row + 0.5) * cell,
          q = at(px, py);
        points[row][col] = { x: px, y: py, q, v: lum(q) };
      }
    }
    x.lineWidth = Math.max(0.2, n("lattice-wireThick", 15) * scale * 0.1);
    x.shadowBlur = n("lattice-bloom", 50) * scale * 0.12;
    for (let row = 0; row < points.length; row++)
      for (let col = 0; col < points[row].length; col++) {
        const point = points[row][col];
        if (point.v < threshold) continue;
        const colour = hex(point.q[0], point.q[1], point.q[2]);
        x.strokeStyle = colour;
        x.fillStyle = colour;
        x.shadowColor = colour;
        x.globalAlpha =
          ((point.q[3] / 255) * n("lattice-wireOpacity", 70)) / 100;
        const offsets =
          p.latticeConnections === "ortho"
            ? [
                [1, 0],
                [0, 1],
              ]
            : p.latticeConnections === "diag"
              ? [
                  [1, 1],
                  [-1, 1],
                ]
              : [
                  [1, 0],
                  [0, 1],
                  [1, 1],
                  [-1, 1],
                ];
        for (const [dx, dy] of offsets) {
          const other = points[row + dy]?.[col + dx];
          if (other && other.v >= threshold) {
            x.beginPath();
            x.moveTo(point.x, point.y);
            x.lineTo(other.x, other.y);
            x.stroke();
          }
        }
        x.globalAlpha = point.q[3] / 255;
        x.beginPath();
        x.arc(
          point.x,
          point.y,
          Math.max(0.2, n("lattice-nodeSize", 20) * scale * 0.11),
          0,
          Math.PI * 2,
        );
        x.fill();
      }
    return { canvas: c };
  }
  if (id === "topography") {
    const themes: Record<string, [string, string]> = {
        gold: ["#101315", "#d5bf7e"],
        cyberpunk: ["#0a1428", "#f454ca"],
        topsecret: ["#eae3d1", "#294536"],
        monochrome: ["#101215", "#f2f1e9"],
        relief: ["#d3d4ce", "#525e62"],
        custom: ["#0c1014", String(p.topographyInk || "#ddc679")],
      },
      palette = themes[String(p.topographyTheme)] || themes.gold,
      ground = rgb(palette[0]),
      ink = rgb(palette[1]),
      levels = 4 + n("topography-elevation", 15) * 0.45,
      flow = n("topography-flow") / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const field = (x: number, y: number) =>
            lum(at(x, y)) +
            Math.sin((x / w) * 14 + (y / h) * 7 + time) * flow * 0.08,
          v = field(xx, yy),
          band = Math.floor(v * levels),
          edge =
            Math.floor(field(xx + scale, yy) * levels) !== band ||
            Math.floor(field(xx, yy + scale) * levels) !== band,
          shade = edge
            ? 1
            : p.topographyTheme === "relief"
              ? 0.2 + v * 0.35
              : 0.05 + v * 0.07;
        return ground.map((value, k) => value + (ink[k] - value) * shade);
      }),
    };
  }
  if (id === "prism") {
    const cell = (8 + n("prism-facets", 6) * 1.5) * scale,
      bend = n("prism-refraction", 60) / 100,
      split = n("prism-dispersion", 70) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const col = Math.floor(xx / cell),
          row = Math.floor(yy / cell),
          u = xx / cell - col,
          v = yy / cell - row,
          flip = (row + col) % 2 ? 1 : -1,
          nx = (u + v > 1 ? 1 : -1) * flip,
          ny = flip * (u - v),
          dx = nx * cell * bend * 0.4,
          dy = ny * cell * bend * 0.4,
          q = at(xx + dx, yy + dy),
          colour = [
            at(xx + dx * (1 + split * 0.6), yy + dy)[0],
            q[1],
            at(xx + dx * (1 - split * 0.6), yy + dy)[2],
          ],
          tint =
            p.prismTheme === "iridescent"
              ? spectrum((col + row) * 0.13 + u * 0.2, 0.7, 0.65)
              : p.prismTheme === "jewel"
                ? spectrum(col * 0.19 + row * 0.3, 0.8, 0.5)
                : [255, 255, 255];
        return colour.map(
          (value, k) =>
            value *
            (0.8 + 0.2 * u) *
            (p.prismTheme === "clear" ? 1 : 0.65 + (tint[k] / 255) * 0.6),
        );
      }),
    };
  }
  if (id === "marble") {
    const turbulence = n("marble-turbulence", 50) / 100,
      vein = 3 + n("marble-viscosity", 40) * 0.15,
      detail = 1 + Math.round(n("marble-detail", 60) / 20);
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        let u = xx / w,
          v = yy / h,
          field = 0;
        for (let i = 1; i <= detail; i++) {
          field +=
            Math.sin(u * vein * i + Math.sin(v * vein * i + time * 0.2)) / i;
        }
        const offset = field * turbulence * 0.13,
          q = at(
            (u + offset) * w,
            (v + Math.cos(field) * turbulence * 0.08) * h,
          ),
          wave = 0.5 + 0.5 * Math.sin(field * 4 + u * vein),
          tone = lum(q);
        if (p.marbleTheme === "monochrome")
          return [
            wave * 200 + tone * 40,
            wave * 200 + tone * 40,
            wave * 200 + tone * 40,
          ];
        if (p.marbleTheme === "oilspill")
          return spectrum(wave * 0.8 + tone * 0.2, 0.75, 0.2 + tone * 0.5);
        if (p.marbleTheme === "goldvein") {
          const gold = wave > 0.8 ? rgb("#d3ae50") : rgb("#e7e5df");
          return gold.map((k) => k * (0.65 + tone * 0.35));
        }
        return q.slice(0, 3).map((value) => value * (0.7 + wave * 0.6));
      }),
    };
  }
  if (id === "dreamdust") {
    x.fillStyle = "#04050b";
    x.fillRect(0, 0, w, h);
    const count = Math.round(
        (((w * h) / Math.max(1, scale * scale)) * n("dream-density", 100)) /
          100 /
          35,
      ),
      threshold = n("dream-threshold", 15) / 100,
      soft = n("dream-softness", 66) / 100,
      drift = n("dream-dispersion", 14) * scale * 0.5,
      swirl = n("dream-swirl", 22) / 100;
    for (let i = 0; i < count; i++) {
      const ox = rng() * w,
        oy = rng() * h,
        q = at(ox, oy),
        v = lum(q);
      if (v < threshold) continue;
      const phase = rng() * Math.PI * 2,
        px = ox + Math.sin(phase + time + (oy / h) * swirl * 8) * drift,
        py = oy + Math.cos(phase + time + (ox / w) * swirl * 8) * drift,
        radius = (0.3 + rng() * 1.5) * (1 + soft * 2) * scale,
        colour =
          p.dreamColorMode === "mono"
            ? "#f3f0e5"
            : p.dreamColorMode === "dream"
              ? hex(...(spectrum(rng(), 0.55, 0.7) as [number, number, number]))
              : hex(q[0], q[1], q[2]);
      x.globalAlpha =
        (q[3] / 255) * v * (0.35 + (rng() * n("dream-grain", 40)) / 100);
      x.shadowColor = colour;
      x.shadowBlur = n("dream-glow", 72) * scale * 0.09;
      if (soft > 0.05) {
        const g = x.createRadialGradient(px, py, 0, px, py, radius);
        g.addColorStop(0, colour);
        g.addColorStop(1, colour + "00");
        x.fillStyle = g;
      } else x.fillStyle = colour;
      x.beginPath();
      x.arc(px, py, radius, 0, Math.PI * 2);
      x.fill();
    }
    return { canvas: c };
  }
  if (id === "forms") {
    const cell = n("fontSize", 17) * scale,
      seed = random(n("formSeed", 42)),
      size = n("form-scale", 100) / 100,
      power = 0.3 + n("form-power", 60) / 70,
      jitter = n("form-jitter") / 100,
      petals = Math.round(n("form-rays", 6));
    x.fillStyle = "#080b10";
    x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = Math.pow(lum(q), power),
          r = cell * 0.48 * size * v * (1 + (seed() - 0.5) * jitter),
          cx = xx + cell / 2,
          cy = yy + cell / 2;
        x.fillStyle = hex(q[0], q[1], q[2]);
        x.strokeStyle = x.fillStyle;
        x.globalAlpha = q[3] / 255;
        x.lineWidth = Math.max(0.5, scale);
        x.beginPath();
        const shape = String(p.formType || "flower");
        if (shape === "circle" || shape === "ring") {
          x.arc(cx, cy, r, 0, Math.PI * 2);
          if (shape === "ring") x.stroke();
          else x.fill();
        } else if (shape === "square") x.fillRect(cx - r, cy - r, r * 2, r * 2);
        else if (shape === "cross") {
          x.fillRect(cx - r, cy - r * 0.2, r * 2, r * 0.4);
          x.fillRect(cx - r * 0.2, cy - r, r * 0.4, r * 2);
        } else if (shape === "wave") {
          for (let i = 0; i < 16; i++) {
            const px = cx - r + (i / 15) * r * 2,
              py = cy + Math.sin((i / 15) * Math.PI * 2) * r * 0.6;
            if (i) x.lineTo(px, py);
            else x.moveTo(px, py);
          }
          x.stroke();
        } else {
          const count = shape === "star" ? petals * 2 : 48;
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2,
              rad =
                shape === "star"
                  ? r * (i % 2 ? 0.35 : 1)
                  : r * (0.5 + 0.5 * Math.cos(angle * petals));
            x.lineTo(cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad);
          }
          x.closePath();
          x.fill();
        }
      }
    return { canvas: c };
  }
  if (id === "schematic") {
    const cell = n("fontSize", 14) * scale,
      palettes: Record<string, string> = {
        blueprint: "#8ccaff",
        amber: "#ecc274",
        phosphor: "#9ce76b",
        magenta: "#f08bce",
        white: "#f2f0e7",
        custom: String(p.schematicInk || "#86c9ff"),
      },
      ink = palettes[String(p.schematicPalette)] || palettes.blueprint;
    x.fillStyle = p.schematicPalette==='custom'&&processing?.palette?processing.palette.colors[0]:"#08111c";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = ink;
    x.lineWidth = Math.max(0.3, scale * 0.5);
    x.globalAlpha = 0.2;
    for (let yy = 0; yy < h; yy += cell) {
      x.beginPath();
      x.moveTo(0, yy);
      x.lineTo(w, yy);
      x.stroke();
    }
    for (let xx = 0; xx < w; xx += cell) {
      x.beginPath();
      x.moveTo(xx, 0);
      x.lineTo(xx, h);
      x.stroke();
    }
    for (let yy = cell / 2; yy < h; yy += cell)
      for (let xx = cell / 2; xx < w; xx += cell) {
        const q = at(xx, yy),
          v = lum(q);
        x.fillStyle =
          p.schematicColorMode === "custom" ? p.schematicPalette==='custom'&&processing?.palette?hex(...paletteColor(processing.palette.colors,v) as [number,number,number]):ink : hex(q[0], q[1], q[2]);
        x.globalAlpha = (q[3] / 255) * v;
        x.beginPath();
        x.arc(xx, yy, cell * 0.35 * v, 0, Math.PI * 2);
        x.fill();
      }
    return { canvas: c };
  }
  if (id === "crystallize") {
    const cell = n("crystal-cells", 24) * scale,
      jitter = n("crystal-jitter", 70) / 100,
      seed = random(n("crystal-seed")),
      cols = Math.ceil(w / cell) + 2,
      rows = Math.ceil(h / cell) + 2,
      points: { x: number; y: number; q: number[] }[][] = [];
    for (let row = 0; row < rows; row++) {
      points[row] = [];
      for (let col = 0; col < cols; col++) {
        const px = (col - 0.5 + (seed() - 0.5) * jitter) * cell,
          py = (row - 0.5 + (seed() - 0.5) * jitter) * cell;
        points[row][col] = { x: px, y: py, q: at(px, py) };
      }
    }
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const cx = Math.floor(xx / cell) + 1,
          cy = Math.floor(yy / cell) + 1;
        let first = Infinity,
          second = Infinity,
          colour = [r, g, b, a];
        for (let row = cy - 1; row <= cy + 1; row++)
          for (let col = cx - 1; col <= cx + 1; col++) {
            const point = points[row]?.[col];
            if (!point) continue;
            const d = (xx - point.x) ** 2 + (yy - point.y) ** 2;
            if (d < first) {
              second = first;
              first = d;
              colour = point.q;
            } else if (d < second) second = d;
          }
        return Math.sqrt(second) - Math.sqrt(first) <
          n("crystal-outline") * scale * 0.04
          ? [10, 13, 18, a]
          : colour;
      }),
    };
  }
  if (id === "mezzotint") {
    const noise = random(91),
      density = n("mezzo-density", 40) / 100,
      contrast = n("mezzo-contrast", 80) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const v = clamp((luma(r, g, b) - 0.5) * (1 + contrast * 3) + 0.5, 0, 1),
          t = String(p.mezzoType),
          grain =
            t === "lines"
              ? 0.5 +
                0.5 *
                  Math.sin(
                    (yy / Math.max(0.5, scale)) * (2 + density * 3) +
                      Math.sin(xx / Math.max(3, scale * 9)),
                  )
              : t === "strokes"
                ? 0.5 +
                  0.5 * Math.sin(((yy + xx * 0.5) / Math.max(scale, 1)) * 1.5)
                : t === "coarse"
                  ? 0.5 +
                    0.5 *
                      Math.sin(
                        Math.floor(xx / (scale * 3)) * 17.2 +
                          Math.floor(yy / (scale * 3)) * 31.1,
                      )
                  : t === "dots"
                    ? Math.floor(xx / scale) % 3 === 0 &&
                      Math.floor(yy / scale) % 3 === 0
                      ? 0.1
                      : 0.8
                    : noise(),
          ink = v > grain * (0.5 + density);
        if (p.mezzoColor === "mono")
          return ink ? [239, 233, 212] : [16, 20, 24];
        const gray = luma(r, g, b) * 255,
          gain = ink ? 1.2 : 0.12;
        return [r, g, b].map(
          (value) =>
            (p.mezzoColor === "saturated"
              ? gray + (value - gray) * 1.8
              : value) * gain,
        );
      }),
    };
  }
  const cell = n("point-cell", 15) * scale,
    fill = n("point-fill", 83) / 100,
    jitter = n("point-jitter", 60) / 100,
    backgrounds: Record<string, string> = {
      white: "#ffffff",
      black: "#050608",
      cream: "#eee6d4",
      charcoal: "#25282c",
    };
  x.fillStyle = backgrounds[String(p.pointBg)] || backgrounds.black;
  x.fillRect(0, 0, w, h);
  for (let yy = 0; yy < h; yy += cell)
    for (let xx = 0; xx < w; xx += cell) {
      const px = xx + cell / 2 + (rng() - 0.5) * cell * jitter,
        py = yy + cell / 2 + (rng() - 0.5) * cell * jitter,
        q = at(px, py),
        radius = cell * 0.55 * Math.sqrt(fill) * (0.35 + lum(q) * 0.65);
      x.fillStyle = hex(q[0], q[1], q[2]);
      x.globalAlpha = q[3] / 255;
      if (p.pointShape === "square")
        x.fillRect(px - radius, py - radius, radius * 2, radius * 2);
      else {
        x.beginPath();
        x.arc(px, py, radius, 0, Math.PI * 2);
        x.fill();
      }
    }
  return { canvas: c };
}
