import type { Canvas } from "@napi-rs/canvas";
import {
  processingSchema,
  type ProcessingInput,
  type ProcessingSettings,
} from "../shared/processing.js";
import { canvas, copy, pixelMap, clamp, rgb, luma, random } from "./utils.js";
import { applyEffect } from "./effects.js";
import { bilinearSampler } from "./reference-distortions.js";
function mix(a: Canvas, b: Canvas, t: number) {
  const c = copy(a),
    x = c.getContext("2d");
  x.globalAlpha = t;
  x.drawImage(b, 0, 0);
  return c;
}
function curveAt(points: { x: number; y: number }[], x: number) {
  if (x <= points[0].x) return points[0].y;
  for (let i = 1; i < points.length; i++)
    if (x <= points[i].x) {
      const a = points[i - 1],
        b = points[i];
      return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    }
  return points.at(-1)!.y;
}
export function advancedBlur(
  input: Canvas,
  b: NonNullable<ProcessingSettings["blur"]>,
  scale: number,
) {
  if (b.type === "off" || b.radius === 0 || b.strength === 0) return input;
  const w = input.width,
    h = input.height,
    radius = b.radius * scale,
    angle = (b.angle * Math.PI) / 180,
    cx = b.x * w,
    cy = b.y * h;
  if (b.type === "gaussian")
    return mix(
      input,
      applyEffect(input, "blur", { amount: b.radius }, 0, scale),
      b.strength / 100,
    );
  const at = bilinearSampler(input),
    rng = random(b.seed),
    blurred = ["tilt", "progressive", "perspective"].includes(b.type)
      ? bilinearSampler(
          applyEffect(input, "blur", { amount: b.radius }, 0, scale),
        )
      : undefined;
  return pixelMap(input, (r, g, bl, a, x, y) => {
    const dx = x - cx,
      dy = y - cy,
      d = Math.hypot(dx / w, dy / h);
    let samples = 16;
    const sum = [0, 0, 0],
      alpha = [0];
    if (blurred) {
      const u = (x / w) * Math.sin(angle) + (y / h) * Math.cos(angle),
        factor =
          b.type === "tilt"
            ? clamp((Math.abs(u - b.focus) - b.width / 2) * 5, 0, 1)
            : b.type === "progressive"
              ? clamp((u - b.focus + 1) / 2, 0, 1)
              : clamp(Math.abs(x / w - b.x) * (1 + y / h), 0, 1),
        q = blurred(x, y);
      return [r, g, bl]
        .map((v, k) => v + ((q[k] - v) * factor * b.strength) / 100)
        .concat(a + ((q[3] - a) * factor * b.strength) / 100);
    }
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1) - 0.5;
      let px = x,
        py = y;
      if (b.type === "directional") {
        px += Math.cos(angle) * t * radius * 2;
        py += Math.sin(angle) * t * radius * 2;
      } else if (b.type === "radial") {
        const theta = ((t * radius) / Math.max(w, h)) * 3,
          cs = Math.cos(theta),
          sn = Math.sin(theta);
        px = cx + dx * cs - dy * sn;
        py = cy + dx * sn + dy * cs;
      } else if (b.type === "zoom") {
        const factor = 1 + ((t * radius) / Math.max(w, h)) * 3;
        px = cx + dx * factor;
        py = cy + dy * factor;
      } else if (b.type === "lens") {
        const theta = i * 2.399963,
          r = Math.sqrt((i + 0.5) / samples) * radius;
        px += Math.cos(theta) * r;
        py += Math.sin(theta) * r;
      } else {
        px += (rng() - 0.5) * radius * 2;
        py += (rng() - 0.5) * radius * 2;
      }
      const q = at(px, py),
        weight = q[3] / 255;
      alpha[0] += q[3] / samples;
      for (let k = 0; k < 3; k++) sum[k] += q[k] * weight;
    }
    const out = sum.map((v) =>
        alpha[0] > 0 ? v / samples / (alpha[0] / 255) : 0,
      ),
      strength = b.strength / 100;
    return [r, g, bl]
      .map((v, k) => v + (out[k] - v) * strength)
      .concat(a + (alpha[0] - a) * strength);
  });
}
export function processFrame(
  styled: Canvas,
  source: Canvas,
  settings: ProcessingInput,
  scale = 1,
  time = 0,
  depthMap?: Canvas,
): Canvas {
  const s = processingSchema.parse(settings),
    w = styled.width,
    h = styled.height;
  let out = styled;
  if (s.depth?.enabled) {
    if (!depthMap)
      throw new Error(
        "Depth requires a real estimated depth map. Generate depth first.",
      );
    const d = s.depth,
      depth = bilinearSampler(depthMap),
      sample = bilinearSampler(out);
    out = pixelMap(out, (r, g, b, a, x, y) => {
      const z =
          depth((x / w) * depthMap.width, (y / h) * depthMap.height)[0] / 255,
        phase = (time * d.speed) / 50,
        dx = Math.sin(phase) * (z - 0.5) * d.parallax * scale * 0.3,
        dy = Math.cos(phase) * (z - 0.5) * d.parallax * scale * 0.15,
        q = sample(x + dx, y + dy),
        fog = ((1 - z) * d.fog) / 100,
        fall = 1 - ((1 - z) * d.falloff) / 100;
      return q
        .slice(0, 3)
        .map((v) => v * fall + (255 - v) * fog)
        .concat(a);
    });
  }
  if (s.color) {
    const c = s.color;
    const preset = c.preset;
    let saturation = c.saturation,
      gray = c.grayscale;
    if (preset === "bw") gray = 100;
    if (preset === "sepia") saturation *= 0.6;
    if (preset === "vintage") saturation *= 0.65;
    if (preset === "cyber") saturation *= 1.4;
    out = applyEffect(out, "saturation", { amount: saturation });
    if (c.hue) out = applyEffect(out, "hue", { amount: c.hue });
    const maps: Record<string, string[]> = {
      mono: ["#000000", "#ffffff"],
      fire: ["#120818", "#ce2432", "#ffb843", "#fff3b0"],
      ice: ["#05142e", "#217baf", "#c0f3ed"],
      sepia: ["#211a11", "#886b3e", "#eee1b6"],
      viridis: ["#440154", "#31688e", "#35b779", "#fde725"],
      magma: ["#08051c", "#8c2981", "#f57d15", "#fcfdbf"],
      sunset: ["#231b52", "#d64f76", "#ffb963"],
    };
    const stops =
      c.gradient === "custom"
        ? c.stops
        : maps[c.gradient]?.map((color, i, a) => ({
            at: i / (a.length - 1),
            color,
          }));
    out = pixelMap(out, (r, g, b, a) => {
      const tone = luma(r, g, b),
        sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255,
        vibrance = (c.vibrance / 100) * (1 - sat),
        values = [r, g, b].map(
          (v) => tone * 255 + (v - tone * 255) * (1 + vibrance),
        );
      if (stops) {
        const points = stops.map((s) => ({ ...s, rgb: rgb(s.color) })),
          lo = [...points].reverse().find((s) => s.at <= tone) || points[0],
          hi = points.find((s) => s.at >= tone) || points.at(-1)!,
          t = hi.at === lo.at ? 0 : (tone - lo.at) / (hi.at - lo.at);
        for (let k = 0; k < 3; k++)
          values[k] = lo.rgb[k] + (hi.rgb[k] - lo.rgb[k]) * t;
      }
      if (preset === "warm" || preset === "sepia") {
        values[0] += 14;
        values[2] -= 14;
      }
      if (preset === "cool") {
        values[0] -= 9;
        values[2] += 16;
      }
      if (preset === "fade")
        for (let k = 0; k < 3; k++) values[k] = values[k] * 0.8 + 32;
      return values
        .map((v) => {
          const g = v + ((tone * 255 - v) * gray) / 100;
          return c.invert ? 255 - g : g;
        })
        .concat(a);
    });
    const filters: Record<string, string> = {
      warming85: "#ec9c53",
      warming81: "#e4bd91",
      cooling80: "#5d82ce",
      cooling82: "#8ec4de",
      red: "#ff302a",
      orange: "#f59a38",
      yellow: "#f4dc50",
      green: "#45b959",
      cyan: "#2ecbdb",
      blue: "#466deb",
      violet: "#aa5cdb",
      magenta: "#dc43ba",
      sepia: "#99744a",
      deepRed: "#b11f28",
      deepBlue: "#184487",
      deepEmerald: "#107858",
      deepYellow: "#d0a91c",
      underwater: "#168f9f",
    };
    for (const [tint, opacity, blend] of [
      [filters[c.photoFilter], c.photoFilter === "none" ? 0 : 25, "soft-light"],
      [c.tint, c.tintOpacity, c.tintBlend],
    ] as const) {
      if (tint && opacity) {
        const alpha = out.getContext("2d").getImageData(0, 0, w, h).data;
        const next = pixelMap(out, (r, g, b) => [r, g, b, 255]),
          ctx = next.getContext("2d");
        ctx.globalCompositeOperation = blend;
        ctx.globalAlpha = opacity / 100;
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, w, h);
        out = pixelMap(next, (r, g, b, a, x, y) => [
          r,
          g,
          b,
          alpha[(y * w + x) * 4 + 3],
        ]);
      }
    }
  }
  if (s.levels?.enabled || s.curves?.enabled) {
    out = pixelMap(out, (r, g, b, a) =>
      [r, g, b]
        .map((value, index) => {
          let v = value / 255;
          for (const channel of ["rgb", ["r", "g", "b"][index]] as const) {
            const level = s.levels?.enabled
              ? s.levels.channels[channel as "rgb" | "r" | "g" | "b"]
              : undefined;
            if (level) {
              v =
                clamp(
                  (v * 255 - level.inputBlack) /
                    (level.inputWhite - level.inputBlack),
                  0,
                  1,
                ) **
                (1 / level.gamma);
              v =
                (level.outputBlack +
                  v * (level.outputWhite - level.outputBlack)) /
                255;
            }
            const curve = s.curves?.enabled
              ? s.curves.channels[channel as "rgb" | "r" | "g" | "b"]
              : undefined;
            if (curve) v = curveAt(curve, v);
          }
          return v * 255;
        })
        .concat(a),
    );
  }
  if (s.blur) out = advancedBlur(out, s.blur, scale);
  if (s.motion?.enabled) {
    const m = s.motion;
    out = pixelMap(out, (r, g, b, a, x, y) => {
      const u = x / w,
        v = y / h,
        phase = time * m.speed * Math.PI * 2,
        spatial =
          m.pattern === "ripple"
            ? Math.hypot(u - 0.5, v - 0.5) * 16
            : m.pattern === "pulse"
              ? 0
              : m.pattern === "left"
                ? u * 8
                : m.pattern === "right"
                  ? -u * 8
                  : m.pattern === "top"
                    ? v * 8
                    : m.pattern === "bottom"
                      ? -v * 8
                      : m.pattern === "diagonalDown"
                        ? (u + v) * 8
                        : m.pattern === "diagonalUp"
                          ? (u - v) * 8
                          : Math.sin(v * 6) * 2 + u * 8,
        noise =
          (Math.sin(
            Math.floor(x / Math.max(scale * 8, 1)) * 91.3 +
              Math.floor(y / Math.max(scale * 8, 1)) * 31.7 +
              m.seed,
          ) *
            m.randomness) /
          100,
        factor =
          m.type === "shimmer"
            ? 1 + (Math.sin(spatial - phase + noise) * m.intensity) / 250
            : 1 -
              ((0.5 + 0.5 * Math.sin(spatial - phase + noise)) * m.intensity) /
                100;
      return [r * factor, g * factor, b * factor, a];
    });
  }
  if (s.lights?.enabled && s.lights.items.length) {
    const lights = s.lights.items;
    out = pixelMap(out, (r, g, b, a, x, y) => {
      const add = [0, 0, 0];
      for (const light of lights) {
        const distance =
            Math.hypot((x / w - light.x) * w, (y / h - light.y) * h) /
            (light.radius * Math.min(w, h)),
          falloff = Math.max(0, 1 - distance) ** 2 * light.intensity,
          col = rgb(light.color);
        for (let k = 0; k < 3; k++) add[k] += col[k] * falloff;
      }
      return [r, g, b]
        .map((value, k) => value + add[k] * (1 - value / 255))
        .concat(a);
    });
  }
  if (s.intensity) {
    const i = s.intensity;
    if (i.brightness || i.contrast)
      out = applyEffect(out, "brightness", {
        brightness: i.brightness,
        contrast: 100 + i.contrast,
      });
    const sourceAt = bilinearSampler(source);
    if (i.hideShadows)
      out = pixelMap(out, (r, g, b, a, x, y) => [
        r,
        g,
        b,
        a *
          clamp(
            (luma(...(sourceAt(x, y).slice(0, 3) as [number, number, number])) -
              i.hideShadows / 100) *
              8,
            0,
            1,
          ),
      ]);
    if (i.coverage < 100)
      out = pixelMap(out, (r, g, b, a, x, y) => {
        // A fixed source-space rank pattern changes the density of treated
        // regions; opacity independently controls how strongly they blend.
        const col = Math.floor(x / Math.max(1, 4 * scale)),
          row = Math.floor(y / Math.max(1, 4 * scale));
        const rank = ((col * 13 + row * 23 + (col ^ row) * 7) % 64) / 64;
        return [r, g, b, rank < i.coverage / 100 ? a : 0];
      });
    if (i.coverage < 100 || i.opacity < 100 || i.blend !== "source-over") {
      const layer = copy(source),
        ctx = layer.getContext("2d");
      ctx.globalAlpha = i.opacity / 100;
      ctx.globalCompositeOperation = i.blend;
      ctx.drawImage(out, 0, 0);
      out = layer;
    }
  }
  if (s.backdrop && s.backdrop.mode !== "none") {
    const b = s.backdrop,
      bg = canvas(w, h),
      ctx = bg.getContext("2d");
    ctx.globalAlpha = b.opacity / 100;
    if (b.mode === "solid") {
      ctx.fillStyle = b.color;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.filter = b.mode === "blur" ? `blur(${b.softness * scale}px)` : "none";
      ctx.drawImage(source, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.filter = "none";
    ctx.drawImage(out, 0, 0);
    out = bg;
  }
  if (s.mask?.enabled) {
    const m = s.mask,
      mask = canvas(w, h),
      ctx = mask.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#ffffff";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const shape of m.shapes) {
      ctx.beginPath();
      if (shape.kind === "rectangle")
        ctx.rect(shape.x * w, shape.y * h, shape.w * w, shape.h * h);
      else
        ctx.ellipse(
          (shape.x + shape.w / 2) * w,
          (shape.y + shape.h / 2) * h,
          (shape.w * w) / 2,
          (shape.h * h) / 2,
          0,
          0,
          Math.PI * 2,
        );
      ctx.fill();
    }
    for (const stroke of m.strokes) {
      ctx.globalAlpha = stroke.strength;
      ctx.lineWidth = stroke.radius * Math.min(w, h) * 2;
      ctx.beginPath();
      stroke.points.forEach((p, index) =>
        index ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h),
      );
      ctx.stroke();
    }
    const maskData = ctx.getImageData(0, 0, w, h).data,
      old = source.getContext("2d").getImageData(0, 0, w, h).data;
    out = pixelMap(out, (r, g, b, a, x, y) => {
      const k = (y * w + x) * 4,
        t = m.invert ? 1 - maskData[k + 3] / 255 : maskData[k + 3] / 255,
        alpha = a * t + old[k + 3] * (1 - t);
      return [r, g, b]
        .map((v, c) =>
          alpha ? (v * a * t + old[k + c] * old[k + 3] * (1 - t)) / alpha : 0,
        )
        .concat(alpha);
    });
  }
  return out;
}
