import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import {
  canvas,
  copy,
  pixelMap,
  rgb,
  hex,
  luma,
  random,
  resize,
  clamp,
  paletteAt,
  PALETTES,
} from "./utils.js";
import { glyphStyles, type Project } from "../shared/model.js";
import { drawGlyphs, type GlyphGrid } from "./glyphs.js";
import { applyEffect } from "./effects.js";
import { referenceMaterial } from "./reference-materials.js";
import { referenceDistortion } from "./reference-distortions.js";
import { referenceArt } from "./reference-art.js";
import { referenceGeometry } from "./reference-geometry.js";
import { referenceOptics } from "./reference-optics.js";
import { referenceClassic } from "./reference-classic.js";
import { referenceManual } from "./reference-manual.js";
import type { ManualGeometry } from "../shared/manual.js";
import { renderDither } from "./dither.js";
import { referencePixels } from "./reference-pixels.js";
import { referenceTone } from "./reference-tone.js";
import { referencePrint } from "./reference-print.js";
import { referenceFocus } from "./reference-focus.js";
import type { ProcessingSettings } from "../shared/processing.js";
export function applyStyle(
  input: Canvas,
  id: string,
  p: Params,
  scale = 1,
  time = 0,
  manual?: ManualGeometry,
  processing?: ProcessingSettings,
  loop?: Project["animation"],
): { canvas: Canvas; grid?: GlyphGrid } {
  if (id === "dither" && p.renderVersion === "reference")
    return { canvas: renderDither(input, p, scale) };
  const classic = referenceClassic(input, id, p, scale);
  if (classic) return classic;
  const pixels = referencePixels(input, id, p, scale);
  if (pixels) return { canvas: pixels };
  const tone = referenceTone(input, id, p, scale, time, processing);
  if (tone) return { canvas: tone };
  const print = referencePrint(input, id, p, scale,processing);
  if (print) return { canvas: print };
  const focus = referenceFocus(input, id, p, scale);
  if (focus) return { canvas: focus };
  const reference = referenceMaterial(input, id, p, scale, time, processing, loop);
  if (reference) return reference;
  const distorted = referenceDistortion(input, id, p, scale, time,processing);
  if (distorted) return distorted;
  const artistic = referenceArt(input, id, p, scale, time);
  if (artistic) return artistic;
  const geometric = referenceGeometry(input, id, p, scale, time,processing);
  if (geometric) return geometric;
  const optical = referenceOptics(input, id, p, scale, time,processing);
  if (optical) return optical;
  const marked = referenceManual(input, id, p, scale, time, manual);
  if (marked) return marked;
  if (glyphStyles.includes(id))
    return drawGlyphs(input, id, p, scale, time,loop);
  const w = input.width,
    h = input.height,
    cell = Math.max(2, Math.round(Number(p.cell ?? 9) * scale));
  const amount = Number(p.amount ?? 65) / 100,
    foreground = String(p.foreground || "#b6f5d2"),
    background = String(p.background || "#080b0b");
  const rng = random(Number(p.seed ?? 42)),
    data = input.getContext("2d").getImageData(0, 0, w, h).data;
  const at = (x: number, y: number) => {
    const i =
      (Math.round(clamp(y, 0, h - 1)) * w + Math.round(clamp(x, 0, w - 1))) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const c = canvas(w, h),
    ctx = c.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  const each = (
    fn: (
      x: number,
      y: number,
      r: number,
      g: number,
      b: number,
      a: number,
      v: number,
    ) => void,
  ) => {
    for (let y = 0; y < h; y += cell)
      for (let x = 0; x < w; x += cell) {
        const [r, g, b, a] = at(x + cell / 2, y + cell / 2);
        fn(x, y, r, g, b, a, luma(r, g, b));
      }
  };
  if (
    [
      "pixel",
      "mosaic",
      "studs",
      "voxel",
      "shapes",
      "stippling",
      "halftone",
      "led",
    ].includes(id)
  ) {
    if (id === "pixel") {
      const levels = Number(p.levels ?? 6);
      each((x, y, r, g, b, a) => {
        ctx.globalAlpha = a / 255;
        ctx.fillStyle = hex(
          ...([r, g, b].map(
            (v) => (Math.round((v / 255) * (levels - 1)) / (levels - 1)) * 255,
          ) as [number, number, number]),
        );
        ctx.fillRect(x, y, cell, cell);
      });
    }
    if (id === "mosaic")
      each((x, y, r, g, b, a) => {
        const gap = ((Number(p.gap ?? 14) / 100) * cell) / 2;
        ctx.globalAlpha = a / 255;
        ctx.fillStyle = hex(r, g, b);
        ctx.fillRect(x + gap, y + gap, cell - gap * 2, cell - gap * 2);
      });
    if (id === "studs")
      each((x, y, r, g, b, a) => {
        const relief = Number(p.depth ?? 50) / 100;
        ctx.globalAlpha = a / 255;
        ctx.fillStyle = hex(r * 0.7, g * 0.7, b * 0.7);
        ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
        const glow = ctx.createRadialGradient(
          x + cell * 0.4,
          y + cell * 0.35,
          0,
          x + cell * 0.5,
          y + cell * 0.5,
          cell * 0.36,
        );
        glow.addColorStop(
          0,
          hex(r + 80 * relief, g + 80 * relief, b + 80 * relief),
        );
        glow.addColorStop(0.8, hex(r, g, b));
        glow.addColorStop(
          1,
          hex(
            r * (1 - 0.85 * relief),
            g * (1 - 0.85 * relief),
            b * (1 - 0.85 * relief),
          ),
        );
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.34, 0, Math.PI * 2);
        ctx.fill();
      });
    if (id === "voxel")
      each((x, y, r, g, b, a, v) => {
        const depth = (((1 - v) * Number(p.depth ?? 50)) / 100) * cell * 1.8;
        const poly = (points: number[][], colour: string) => {
          ctx.fillStyle = colour;
          ctx.beginPath();
          points.forEach(([px, py], i) =>
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py),
          );
          ctx.closePath();
          ctx.fill();
        };
        ctx.globalAlpha = a / 255;
        poly(
          [
            [x, y - depth],
            [x + cell, y - depth + cell * 0.25],
            [x + cell, y + cell],
            [x, y + cell * 0.75],
          ],
          hex(r * 0.65, g * 0.65, b * 0.65),
        );
        poly(
          [
            [x, y - depth],
            [x + cell * 0.7, y - depth - cell * 0.25],
            [x + cell * 1.4, y - depth],
            [x + cell * 0.7, y - depth + cell * 0.25],
          ],
          hex(r + 25, g + 25, b + 25),
        );
        poly(
          [
            [x + cell * 0.7, y - depth + cell * 0.25],
            [x + cell * 1.4, y - depth],
            [x + cell * 1.4, y + cell * 0.65],
            [x + cell * 0.7, y + cell * 0.9],
          ],
          hex(r * 0.8, g * 0.8, b * 0.8),
        );
      });
    if (id === "shapes")
      each((x, y, r, g, b, a, v) => {
        ctx.globalAlpha = (a / 255) * amount;
        const pal = rgb(paletteAt(String(p.palette), v)),
          ink = rgb(foreground);
        ctx.fillStyle = hex(
          ...(pal.map((value, k) => value * 0.65 + ink[k] * 0.35) as [
            number,
            number,
            number,
          ]),
        );
        const size = cell * (0.1 + v * 0.9),
          n = Math.floor(rng() * 3);
        ctx.beginPath();
        if (n === 0)
          ctx.arc(x + cell / 2, y + cell / 2, size * 0.45, 0, Math.PI * 2);
        else if (n === 1)
          ctx.rect(x + (cell - size) / 2, y + (cell - size) / 2, size, size);
        else {
          ctx.moveTo(x + cell / 2, y);
          ctx.lineTo(x + cell, y + cell);
          ctx.lineTo(x, y + cell);
          ctx.closePath();
        }
        ctx.fill();
      });
    if (id === "stippling")
      each((x, y, r, g, b, a, v) => {
        if (rng() > v * (0.4 + amount * 0.6)) return;
        ctx.fillStyle = foreground;
        ctx.globalAlpha = a / 255;
        ctx.beginPath();
        ctx.arc(
          x + rng() * cell,
          y + rng() * cell,
          Math.max(0.5, cell * 0.28 * v),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      });
    if (id === "halftone") {
      const angle = (Number(p.angle ?? 45) * Math.PI) / 180;
      each((x, y, r, g, b, a, v) => {
        const sx = x + Math.sin((y / cell) * angle) * cell * 0.18;
        ctx.fillStyle = foreground;
        ctx.globalAlpha = a / 255;
        ctx.beginPath();
        ctx.ellipse(
          sx + cell / 2,
          y + cell / 2,
          cell * 0.49 * Math.sqrt(v) * amount,
          cell * 0.49 * Math.sqrt(v) * amount,
          angle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      });
    }
    if (id === "led") {
      each((x, y, r, g, b, a, v) => {
        ctx.globalAlpha = a / 255;
        ctx.fillStyle = hex(r * 0.55, g * 0.55, b * 0.55);
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hex(r + 25 * v, g + 25 * v, b + 25 * v);
        ctx.shadowColor = hex(r, g, b);
        ctx.shadowBlur = Number(p.glow ?? 50) * scale * 0.12;
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      });
    }
    ctx.globalAlpha = 1;
    return { canvas: c };
  }
  if (id === "dither") {
    const small = resize(input, Math.ceil(w / cell), Math.ceil(h / cell)),
      sw = small.width,
      sh = small.height,
      im = small.getContext("2d").getImageData(0, 0, sw, sh),
      arr = Float32Array.from(im.data);
    const selectedPalette = (PALETTES[String(p.palette)] || PALETTES.mint).map(
      rgb,
    );
    const ink = rgb(foreground),
      paper = rgb(background);
    const palette = selectedPalette.map((col, i) => {
      const t = i / (selectedPalette.length - 1);
      return col.map(
        (v, k) => v * 0.35 + (paper[k] * (1 - t) + ink[k] * t) * 0.65,
      );
    });
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4;
        const d =
          p.algorithm === "bayer"
            ? (bayer[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 90 * amount
            : 0;
        let best = palette[0],
          dist = Infinity;
        for (const col of palette) {
          const score = col.reduce(
            (s, v, k) => s + (arr[i + k] + d - v) ** 2,
            0,
          );
          if (score < dist) {
            best = col;
            dist = score;
          }
        }
        for (let k = 0; k < 3; k++) {
          const err = arr[i + k] - best[k];
          im.data[i + k] = best[k];
          if (p.algorithm === "floyd-steinberg")
            for (const [dx, dy, f] of [
              [1, 0, 7],
              [-1, 1, 3],
              [0, 1, 5],
              [1, 1, 1],
            ])
              if (x + dx >= 0 && x + dx < sw && y + dy < sh)
                arr[((y + dy) * sw + x + dx) * 4 + k] +=
                  ((err * f) / 16) * amount;
        }
      }
    small.getContext("2d").putImageData(im, 0, 0);
    return { canvas: resize(small, w, h, false) };
  }
  if (id === "cmyk") {
    ctx.fillStyle = "#faf6e9";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "multiply";
    const angle = (Number(p.angle ?? 45) * Math.PI) / 180;
    ["#00bfd1", "#ec207e", "#f5d826", "#15191e"].forEach((ink, k) => {
      ctx.fillStyle = ink;
      each((x, y, r, g, b, a) => {
        const darkness =
          k === 3 ? 1 - Math.max(r, g, b) / 255 : 1 - [r, g, b][k] / 255;
        ctx.globalAlpha = a / 255;
        ctx.beginPath();
        ctx.arc(
          x + cell / 2 + Math.cos(angle + k) * cell * 0.15,
          y + cell / 2 + Math.sin(angle + k) * cell * 0.15,
          Math.sqrt(Math.max(0, darkness)) * cell * 0.5 * amount,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      });
    });
    return { canvas: c };
  }
  if (id === "risograph") {
    ctx.fillStyle = "#f4ecd7";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "multiply";
    const pal = PALETTES[String(p.palette)] || PALETTES.mint;
    const offset = Number(p.offset ?? 3) * scale;
    each((x, y, r, g, b, a, v) => {
      ctx.fillStyle = pal[1];
      ctx.globalAlpha = (a / 255) * (1 - v) * 0.8;
      ctx.fillRect(x, y, cell * 0.92, cell * 0.92);
      ctx.fillStyle = "#ec7255";
      ctx.globalAlpha = (a / 255) * (r / 255) * 0.75;
      ctx.beginPath();
      ctx.arc(
        x + cell / 2 + offset,
        y + cell / 2 - offset,
        cell * 0.48,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    });
    return {
      canvas: applyEffect(c, "grain", { amount: p.grain, seed: p.seed }),
    };
  }
  if (id === "cyanotype") {
    const exposure = Number(p.exposure ?? 52) / 50;
    let out = pixelMap(input, (r, g, b) => {
      const v = clamp(Math.pow(luma(r, g, b), 1.4 / exposure), 0, 1);
      return [11 + v * 229, 42 + v * 196, 104 + v * 110];
    });
    out = applyEffect(out, "grain", {
      amount: Number(p.grain) * 0.65,
      seed: p.seed,
    });
    return { canvas: mixTreatment(input, out, amount) };
  }
  const edgeAt = (x: number, y: number) => {
    const a = at(x - 1, y),
      b = at(x + 1, y),
      c = at(x, y - 1),
      d = at(x, y + 1);
    return Math.hypot(
      luma(...(a.slice(0, 3) as [number, number, number])) -
        luma(...(b.slice(0, 3) as [number, number, number])),
      luma(...(c.slice(0, 3) as [number, number, number])) -
        luma(...(d.slice(0, 3) as [number, number, number])),
    );
  };
  if (id === "blueprint" || id === "edge") {
    const ink = rgb(id === "edge" ? foreground : "#c1ddf0"),
      bg = rgb(id === "edge" ? background : "#113774");
    const outlined = pixelMap(input, (r, g, b, a, x, y) => {
      let e = clamp(edgeAt(x, y) * (2 + Number(p.detail ?? 55) / 10), 0, 1);
      if (
        id === "blueprint" &&
        (x % Math.max(4, Math.round(Number(p.grid) * scale)) === 0 ||
          y % Math.max(4, Math.round(Number(p.grid) * scale)) === 0)
      )
        e = Math.max(e, 0.13);
      return bg.map(
        (v, k) => v + (ink[k] - v) * e * (id === "edge" ? amount : 1),
      );
    });
    return {
      canvas:
        id === "blueprint"
          ? applyEffect(outlined, "grain", { amount: p.grain, seed: 42 })
          : outlined,
    };
  }
  if (id === "duotone") {
    const a = rgb(background),
      b = rgb(foreground),
      contrast = Number(p.contrast ?? 110) / 100;
    return {
      canvas: pixelMap(input, (r, g, bl) => {
        const v = clamp((luma(r, g, bl) - 0.5) * contrast + 0.5, 0, 1);
        return a.map((c, k) => c + (b[k] - c) * v);
      }),
    };
  }
  if (id === "gradient")
    return {
      canvas: pixelMap(input, (r, g, b) => {
        const col = rgb(paletteAt(String(p.palette), luma(r, g, b)));
        return [r, g, b].map((v, k) => v + (col[k] - v) * amount);
      }),
    };
  if (id === "posterize") {
    const levels = Number(p.levels ?? 4) - 1;
    return {
      canvas: pixelMap(input, (r, g, b) =>
        [r, g, b].map((v) => (Math.round((v / 255) * levels) / levels) * 255),
      ),
    };
  }
  if (id === "crosshatch" || id === "engraving") {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = foreground;
    ctx.lineWidth = Math.max(0.6, scale);
    const pitch = Math.max(2, cell * 0.45);
    if (id === "crosshatch") {
      const reach = Math.hypot(w, h),
        theta = (Number(p.angle ?? 45) * Math.PI) / 180;
      ctx.lineWidth = Math.max(0.5, scale * (0.5 + amount));
      for (const [rotation, cut] of [
        [theta, 0.15],
        [theta + Math.PI / 2, 0.35],
      ]) {
        const cosine = Math.cos(rotation),
          sine = Math.sin(rotation);
        for (let offset = -reach / 2; offset <= reach / 2; offset += pitch) {
          ctx.beginPath();
          let drawing = false;
          for (let along = -reach / 2; along <= reach / 2; along += 2) {
            const x = w / 2 + along * cosine - offset * sine,
              y = h / 2 + along * sine + offset * cosine,
              q = at(x, y);
            if (
              x >= 0 &&
              x < w &&
              y >= 0 &&
              y < h &&
              luma(q[0], q[1], q[2]) > cut
            ) {
              if (drawing) ctx.lineTo(x, y);
              else ctx.moveTo(x, y);
              drawing = true;
            } else drawing = false;
          }
          ctx.stroke();
        }
      }
      return { canvas: c };
    }
    for (let y = 0; y < h; y += pitch) {
      ctx.beginPath();
      for (let x = 0; x < w; x += 2) {
        const q = at(x, y),
          v = luma(q[0], q[1], q[2]);
        const yy =
          y +
          Math.sin((x / Math.max(3, cell)) * 0.7) * v * cell * 0.35 * amount;
        if (v > 0.15) {
          ctx.lineTo(x, yy);
        } else ctx.moveTo(x, yy);
      }
      ctx.stroke();
    }
    return { canvas: c };
  }
  if (id === "crt") {
    let out = pixelMap(input, (r, g, b, a, x, y) => {
      const phosphor = Math.floor(x / cell) % 3;
      return [
        r * (phosphor === 0 ? 1.2 : 0.78),
        g * (phosphor === 1 ? 1.2 : 0.78),
        b * (phosphor === 2 ? 1.2 : 0.78),
      ];
    });
    out = applyEffect(
      out,
      "scanlines",
      { cell: 3, amount: amount * 60 },
      time,
      scale,
    );
    out = applyEffect(out, "vignette", { amount: 40, size: 50 }, time, scale);
    return { canvas: applyEffect(out, "grain", { amount: p.grain, seed: 19 }) };
  }
  if (id === "rgb") {
    const rotation = (Number(p.angle ?? 45) * Math.PI) / 180,
      offset = Number(p.offset ?? 6) * amount * scale,
      dx = Math.cos(rotation) * offset,
      dy = Math.sin(rotation) * offset;
    const out = pixelMap(input, (r, g, b, a, x, y) => [
      at(x + dx, y + dy)[0],
      g,
      at(x - dx, y - dy)[2],
    ]);
    return { canvas: out };
  }
  if (id === "thermal") {
    const heat = [
      "#100520",
      "#261791",
      "#3241ba",
      "#e0258b",
      "#fa612a",
      "#fee448",
      "#fffcd5",
    ];
    const out = pixelMap(input, (r, g, b) => {
      const v = luma(r, g, b) * (heat.length - 1),
        i = Math.min(heat.length - 2, Math.floor(v)),
        a = rgb(heat[i]),
        bb = rgb(heat[i + 1]);
      return a.map((n, k) => n + (bb[k] - n) * (v - i));
    });
    return {
      canvas: mixTreatment(
        input,
        applyEffect(out, "grain", {
          amount: Number(p.grain) * 0.4,
          seed: p.seed,
        }),
        amount,
      ),
    };
  }
  if (id === "scanline") {
    const out = pixelMap(input, (r, g, b, a, x, y) => {
      const phase = (y + Math.floor(time * Number(p.speed ?? 20))) % cell;
      const d = phase < Math.max(1, cell * 0.2) ? 1 - amount : 0.95;
      return [r * d, g * d, b * d];
    });
    return { canvas: out };
  }
  if (id === "frosted") {
    const out = pixelMap(input, (r, g, b, a, x, y) => {
      const jitter = () => Math.round((rng() - 0.5) * cell * amount * 2),
        q = at(x + jitter(), y + jitter());
      return q.slice(0, 3).map((v) => v * 0.93 + 18);
    });
    return {
      canvas: applyEffect(
        applyEffect(out, "blur", { amount: amount * 2 }, time, scale),
        "grain",
        { amount: p.grain, seed: p.seed },
      ),
    };
  }
  if (id === "fluted") {
    const depth = Number(p.depth ?? 55) / 100,
      angle = (Number(p.angle ?? 0) * Math.PI) / 180,
      cosine = Math.cos(angle),
      sine = Math.sin(angle);
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const pos = x * cosine + y * sine + Math.hypot(w, h),
          phase = (pos % cell) / cell,
          displace = Math.sin(phase * Math.PI * 2) * cell * depth * amount,
          q = at(x + cosine * displace, y + sine * displace);
        return q
          .slice(0, 3)
          .map(
            (v, k) =>
              v * (1 + amount * (-0.2 + 0.3 * Math.cos(phase * Math.PI * 2))),
          );
      }),
    };
  }
  if (id === "radial") {
    if (amount === 0) return { canvas: copy(input) };
    const cx = (w * Number(p.centerX ?? 50)) / 100,
      cy = (h * Number(p.centerY ?? 50)) / 100;
    const count = 12;
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        let red = 0,
          green = 0,
          blue = 0,
          alpha = 0;
        for (let i = 0; i < count; i++) {
          const zoom = 1 + (i / count) * amount * 0.25,
            sx = Math.round(clamp(cx + (x - cx) / zoom, 0, w - 1)),
            sy = Math.round(clamp(cy + (y - cy) / zoom, 0, h - 1)),
            k = (sy * w + sx) * 4,
            coverage = data[k + 3] / 255;
          red += data[k] * coverage;
          green += data[k + 1] * coverage;
          blue += data[k + 2] * coverage;
          alpha += coverage;
        }
        return alpha
          ? [red / alpha, green / alpha, blue / alpha, (alpha / count) * 255]
          : [0, 0, 0, 0];
      }),
    };
  }

  if (id === "tiltshift") {
    const blurred = applyEffect(
        input,
        "blur",
        { amount: amount * 14 },
        time,
        scale,
      ),
      blurData = blurred.getContext("2d").getImageData(0, 0, w, h).data;
    const center = Number(p.focus ?? 50) / 100,
      band = Number(p.width ?? 35) / 200;
    return {
      canvas: pixelMap(input, (r, g, b, a, x, y) => {
        const angle = (Number(p.angle ?? 0) * Math.PI) / 180;
        const d = Math.abs(
          ((y - h * center) * Math.cos(angle) + (x - w / 2) * Math.sin(angle)) /
            h,
        );
        const t = clamp((d - band) / Math.max(0.05, 0.5 - band), 0, 1);
        const i = (y * w + x) * 4;
        return [r, g, b].map((v, k) => v + (blurData[i + k] - v) * t);
      }),
    };
  }
  throw new Error(`Unsupported style ${id}`);
}
function mixTreatment(input: Canvas, treated: Canvas, amount: number): Canvas {
  const data = treated
    .getContext("2d")
    .getImageData(0, 0, treated.width, treated.height).data;
  return pixelMap(input, (r, g, b, a, x, y) => {
    const i = (y * input.width + x) * 4;
    return [r, g, b].map((v, k) => v + (data[i + k] - v) * amount);
  });
}
