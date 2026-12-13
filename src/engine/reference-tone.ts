import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type { ProcessingSettings } from "../shared/processing.js";
import {
  canvas,
  copy,
  pixelMap,
  clamp,
  luma,
  rgb,
  random,
  resize,
} from "./utils.js";
import { bilinearSampler, warpImage } from "./reference-distortions.js";
import { applyEffect } from "./effects.js";
export const TONE_RAMPS: Record<string, string[]> = {
  inferno: ["#0b071c", "#6a176e", "#d94e39", "#ffbd42", "#fff4c2"],
  magma: ["#0e1028", "#5d287d", "#c64f79", "#f3a188", "#fff4c6"],
  viridis: ["#40104c", "#3c5485", "#258a82", "#8bc557", "#f0e95d"],
  sunset: ["#211c59", "#8a308d", "#e84d68", "#f6b872"],
  tealorange: ["#073940", "#1b8586", "#edc18b", "#e96526"],
  cyberpunk: ["#100f36", "#642c91", "#ec37aa", "#27e2df", "#eafb8a"],
  gold: ["#111717", "#68502b", "#d1a53f", "#fff0b8"],
  noir: ["#090b12", "#565968", "#f0eddd"],
  rainbow: ["#101047", "#3d1da5", "#da1f68", "#f89826", "#ffffc6"],
  ironbow: ["#0d091d", "#351a75", "#c53148", "#fdb647", "#fff7ce"],
  whitehot: ["#000000", "#ffffff"],
  blackhot: ["#ffffff", "#000000"],
  lava: ["#0f0b13", "#b51020", "#fd7021", "#ffe87d"],
  arctic: ["#02091c", "#194882", "#39b5d2", "#edfaff"],
};
export function rampAt(colours: string[], v: number) {
  const i = clamp(v, 0, 1) * (colours.length - 1),
    a = Math.floor(i),
    b = Math.min(colours.length - 1, a + 1),
    t = i - a,
    lo = rgb(colours[a]),
    hi = rgb(colours[b]);
  return lo.map((x, k) => x + (hi[k] - x) * t);
}
export function referenceTone(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  settings?: ProcessingSettings,
): Canvas | undefined {
  if (
    p.renderVersion !== "reference" ||
    ![
      "duotone",
      "gradient",
      "posterize",
      "edge",
      "crt",
      "rgb",
      "thermal",
      "scanline",
    ].includes(id)
  )
    return;
  const input = p.invertToggle
      ? pixelMap(original, (r, g, b) => [255 - r, 255 - g, 255 - b])
      : original,
    w = input.width,
    h = input.height,
    n = (k: string, f: number) => Number(p[k] ?? f),
    at = bilinearSampler(input),
    rng = random(42 + Math.floor(time * 24));
  if (id === "duotone") {
    const presets: Record<string, string[]> = {
        Amber: ["#102535", "#ffc26f"],
        Rose: ["#241627", "#f1a8bc"],
        Toxic: ["#141b20", "#d4fa48"],
        Mono: ["#101010", "#f0edde"],
        Ember: ["#291818", "#ff794a"],
      },
      colours =
        p.duotonePreset === "custom"
          ? [String(p.duotoneShadow), String(p.duotoneHighlight)]
          : presets[String(p.duotonePreset)] || presets.Amber;
    return pixelMap(input, (r, g, b) => {
      const v = clamp(
        ((luma(r, g, b) - n("duo-mid", 50) / 100) * n("duo-contrast", 100)) /
          100 +
          0.5,
        0,
        1,
      );
      return rampAt(colours, v);
    });
  }
  if (id === "gradient")
    return pixelMap(input, (r, g, b) => {
      let v = clamp(
        (luma(r, g, b) - n("gm-midpoint", 50) / 100) *
          (1 + n("gm-contrast", 30) / 50) +
          0.5,
        0,
        1,
      );
      const bands = n("gm-bands", 0);
      if (bands > 1) v = Math.round(v * (bands - 1)) / (bands - 1);
      const stops = settings?.color?.stops;
      let mapped: number[];
      if (p.gmPalette === "custom" && stops) {
        const lo = [...stops].reverse().find((s) => s.at <= v) || stops[0],
          hi = stops.find((s) => s.at >= v) || stops.at(-1)!,
          t = hi.at === lo.at ? 0 : clamp((v - lo.at) / (hi.at - lo.at), 0, 1);
        mapped = rampAt([lo.color, hi.color], t);
      } else
        mapped = rampAt(
          TONE_RAMPS[String(p.gmPalette)] || TONE_RAMPS.inferno,
          v,
        );
      const mix = n("gm-mix", 100) / 100;
      return [
        r + (mapped[0] - r) * mix,
        g + (mapped[1] - g) * mix,
        b + (mapped[2] - b) * mix,
      ];
    });
  if (id === "posterize") {
    const levels = n("posterize-levels", 6) - 1;
    return pixelMap(input, (r, g, b) =>
      [r, g, b].map((v) => (Math.round((v / 255) * levels) / levels) * 255),
    );
  }
  if (id === "edge") {
    const width = Math.max(1, n("eg-width", 0) * scale + 1),
      gain = n("eg-int", 120) / 100,
      threshold = n("eg-thresh", 30) / 350,
      falloff = n("eg-falloff", 100) / 100,
      plate = n("eg-bg", 80) / 100;
    return pixelMap(input, (r, g, b, a, x, y) => {
      const sample = (dx: number, dy: number) => {
          const q = at(x + dx, y + dy);
          return luma(q[0], q[1], q[2]);
        },
        dx = sample(width, 0) - sample(-width, 0),
        dy = sample(0, width) - sample(0, -width),
        edge =
          clamp((Math.hypot(dx, dy) - threshold) * 5, 0, 1) **
            (1 / Math.max(0.2, falloff)) *
          gain;
      return [
        r * plate + edge * 105,
        g * plate + edge * 225,
        b * plate + edge * 255,
        a,
      ];
    });
  }
  if (id === "rgb") {
    const angle = (n("rgb-angle", 0) * Math.PI) / 180,
      amount = n("rgb-amount", 40) * scale * 0.3,
      balance = n("rgb-balance", 50) / 100,
      falloff = n("rgb-falloff", 0) / 100;
    return pixelMap(input, (r, g, b, a, x, y) => {
      const radius = clamp(Math.hypot(x / w - 0.5, y / h - 0.5) * 1.414, 0, 1),
        strength = amount * (1 - falloff + falloff * radius * radius),
        dx = Math.cos(angle) * strength,
        dy = Math.sin(angle) * strength,
        red = at(x - dx * balance * 2, y - dy * balance * 2),
        blue = at(x + dx * (1 - balance) * 2, y + dy * (1 - balance) * 2);
      return [red[0], g, blue[2], a];
    });
  }
  if (id === "thermal") {
    const sensor = 1 + n("thermal-scale", 0) / 8,
      soft = applyEffect(
        input,
        "blur",
        { amount: n("thermal-bleed", 35) / 12 },
        0,
        scale,
      ),
      sampled = resize(resize(soft, w / sensor, h / sensor), w, h, false),
      sensitivity = 0.4 + n("thermal-sensitivity", 50) / 60,
      noise = n("thermal-noise", 20) / 600,
      solar = n("thermal-solarize", 0) / 100;
    return pixelMap(sampled, (r, g, b, a) => {
      let v = clamp(luma(r, g, b) ** sensitivity + (rng() - 0.5) * noise, 0, 1);
      v = v * (1 - solar) + (1 - Math.abs(v * 2 - 1)) * solar;
      return [
        ...rampAt(
          TONE_RAMPS[String(p.thermalPalette)] || TONE_RAMPS.rainbow,
          v,
        ),
        a,
      ];
    });
  }
  if (id === "crt") {
    const bend = (n("crt-curvature", 0) / 100) * 0.3,
      warped = warpImage(input, (x, y) => {
        const u = (x / w) * 2 - 1,
          v = (y / h) * 2 - 1;
        return [
          ((u * (1 + bend * v * v) + 1) * w) / 2,
          ((v * (1 + bend * u * u) + 1) * h) / 2,
        ];
      }),
      pitch = Math.max(1, (1 + n("crt-pitch", 30) / 10) * scale),
      scan = n("crt-scanlines", 30) / 100,
      noise = (n("crt-noise", 30) / 100) * 30,
      strength = n("crt-intensity", 100) / 100;
    let out = pixelMap(warped, (r, g, b, a, x, y) => {
      const col = Math.floor(x / pitch) % 3,
        row = Math.floor(y / pitch) % 3,
        mask =
          p.crtMask === "dots"
            ? Math.sin((x / pitch) * Math.PI) *
                Math.sin((y / pitch) * Math.PI) >
              0
              ? 0.9
              : 0.35
            : p.crtMask === "slot"
              ? row === 2
                ? 0.38
                : 1
              : 1,
        line =
          1 -
          scan * (0.5 + 0.5 * Math.cos((y / Math.max(0.5, scale)) * Math.PI)),
        grain = (rng() - 0.5) * noise,
        tint = rgb(String(p.crtTint || "#ffffff")),
        values = [r, g, b].map((v, k) => {
          if (p.crtMono) v = luma(r, g, b) * 255;
          v = (v * tint[k]) / 255;
          const treated = v * (col === k ? 1 : 0.62) * mask * line + grain;
          return v + (treated - v) * strength;
        });
      return [...values, a];
    });
    const glow = n("crt-glow", 60);
    if (glow)
      out = applyEffect(
        out,
        "bloom",
        { amount: glow * 0.65, threshold: 40 },
        time,
        scale,
      );
    return out;
  }
  const spacing = Math.max(1, n("scan-spacing", 4) * scale),
    thickness = n("scan-thickness", 1) * scale,
    drift = n("scan-drift", 15),
    phase = (drift / 100) * spacing + (time * drift * scale) / 8,
    dark = n("scan-dark", 55) / 100,
    tint = rgb(String(p.scanTint || "#ffffff"));
  let out = pixelMap(input, (r, g, b, a, x, y) => {
    const position = (y + phase) % spacing,
      coverage =
        thickness >= spacing
          ? 1
          : clamp(Math.min(1, thickness - position), 0, 1) +
            clamp(Math.min(thickness, position + 1 - spacing), 0, 1),
      opacity = dark * coverage;
    return [
      (r * (1 - opacity) * tint[0]) / 255,
      (g * (1 - opacity) * tint[1]) / 255,
      (b * (1 - opacity) * tint[2]) / 255,
      a,
    ];
  });
  if (n("scan-bloom", 0))
    out = applyEffect(
      out,
      "bloom",
      { amount: n("scan-bloom", 0), threshold: 30 },
      time,
      scale,
    );
  return out;
}
