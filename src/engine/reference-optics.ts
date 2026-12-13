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
  rgb,
  hex,
  random,
} from "./utils.js";
import { bilinearSampler } from "./reference-distortions.js";
import { applyEffect } from "./effects.js";
import { spectrum } from "./reference-materials.js";
const IDS = new Set([
  "disco",
  "waves",
  "glitch",
  "datamosh",
  "ukiyoe",
  "molten",
  "vitrine",
  "lightwind",
  "starburst",
  "warpbloom",
  "lofi",
  "beacon",
  "emboss",
  "lens",
  "glassorb",
  "liquidglass",
]);
const lum = (q: number[]) => luma(q[0], q[1], q[2]);
export function referenceOptics(
  input: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  processing?:ProcessingSettings,
) {
  if (!IDS.has(id)) return;
  const w = input.width,
    h = input.height,
    n = (k: string, f = 0) => Number(p[k] ?? f),
    at = bilinearSampler(input),
    c = canvas(w, h),
    x = c.getContext("2d"),
    rng = random(n("variation", 42));
  if (id === "disco") {
    const cell = n("fontSize", 11) * scale,
      uniform = n("discoUniformity", 80) / 100;
    x.fillStyle = "#030509";
    x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = lum(q),
          angle = (1 - uniform) * (rng() - 0.5) * Math.PI + time * 0.2,
          cx = xx + cell / 2,
          cy = yy + cell / 2;
        x.save();
        x.translate(cx, cy);
        x.rotate(angle);
        x.globalAlpha = q[3] / 255;
        const fill = x.createLinearGradient(
          -cell / 2,
          -cell / 2,
          cell / 2,
          cell / 2,
        );
        fill.addColorStop(0, hex(q[0] * 0.35, q[1] * 0.35, q[2] * 0.35));
        fill.addColorStop(0.48, hex(q[0], q[1], q[2]));
        fill.addColorStop(
          1,
          hex(q[0] * 1.4 + v * 30, q[1] * 1.4 + v * 30, q[2] * 1.4 + v * 30),
        );
        x.fillStyle = fill;
        x.fillRect(-cell * 0.46, -cell * 0.46, cell * 0.92, cell * 0.92);
        x.restore();
      }
    if (p.dotGridToggle) {
      x.fillStyle = "#ffffff";
      x.globalAlpha = 0.45;
      for (let yy = 0; yy < h; yy += cell)
        for (let xx = 0; xx < w; xx += cell) {
          const q = at(xx, yy);
          if (q[3] < 16) continue;
          x.beginPath();
          x.arc(xx, yy, Math.max(0.4, scale * 0.65), 0, Math.PI * 2);
          x.fill();
        }
      x.globalAlpha = 1;
    }
    return { canvas: c };
  }
  if (id === "waves") {
    const angle = (n("wave-angle", 30) * Math.PI) / 180,
      cell = n("fontSize", 17) * scale,
      chop = n("wave-chop", 50) / 100,
      sheen = n("wave-sheen", 65) / 100,
      weave = n("wave-weave") / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const u = xx * Math.cos(angle) + yy * Math.sin(angle),
          v = -xx * Math.sin(angle) + yy * Math.cos(angle),
          phase =
            (v / cell) * Math.PI * 2 +
            Math.sin((u / cell) * 0.7 + time) * chop * 3,
          crest =
            Math.sin(phase) + Math.sin((u / cell) * Math.PI * 2) * weave * 0.5,
          shift = crest * cell * 0.2 * chop,
          q = at(xx + Math.sin(angle) * shift, yy + Math.cos(angle) * shift),
          light = 1 + Math.cos(phase) * sheen * 0.38,
          grain = (rng() - 0.5) * n("wave-grain", 45) * 0.35;
        return q
          .slice(0, 3)
          .map((k) => k * light + grain)
          .concat(a);
      }),
    };
  }
  if (id === "glitch" || id === "datamosh") {
    const dm = id === "datamosh",
      cell = (2 + n(dm ? "dm-block" : "glitch-blocks", 35) * 0.5) * scale,
      strength = dm ? n("dm-intensity", 100) / 100 : 1,
      spread = (n(dm ? "dm-displace" : "glitch-displace", 55) / 100) * w * 0.13,
      split = (n(dm ? "dm-split" : "glitch-split", 55) / 100) * scale * 10,
      seed = n("variation", 42),
      noise = n(dm ? "dm-grain" : "glitch-noise", 20),
      low = rgb(String(p.inkA || "#163239")),
      high = rgb(String(p.inkB || "#edb576"));
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const col = Math.floor(xx / cell),
          row = Math.floor(yy / cell),
          r0 = random(
            seed + row * 7919 + (p.layout === "scattered" ? col * 104729 : 0),
          ),
          active = dm
            ? r0() < 0.35 + n("dm-scatter", 22) / 150
            : Math.abs(yy / h - n("glitch-position", 30) / 100) <
              n("glitch-coverage", 70) / 200;
        if (!active) return [r, g, b, a];
        const displacement = (r0() - 0.5) * spread * strength,
          u = p.layout === "vertical" ? xx : xx + displacement,
          v = p.layout === "vertical" ? yy + displacement : yy,
          q = at(dm ? u + ((xx % cell) * n("dm-smear", 45)) / 50 : u, v),
          color = [at(u + split, v)[0], q[1], at(u - split, v)[2]],
          tone = lum(q),
          desat = dm ? n("dm-duotone", 90) / 100 : n("glitch-desat", 85) / 100,
          band = spectrum((row * 0.13 + time * 0.05) % 1, 0.9, 0.5);
        return color
          .map((value, k) => {
            const target = dm
              ? processing?.palette?paletteColor(processing.palette.colors,tone)[k]:low[k] + (high[k] - low[k]) * tone
              : tone * 255 + ((band[k] - 128) * n("glitch-spectrum", 70)) / 130;
            return value + (target - value) * desat + (rng() - 0.5) * noise;
          })
          .concat(q[3]);
      }),
    };
  }
  if (id === "ukiyoe") {
    const palettes: Record<string, string[]> = {
        blue: ["#152e42", "#376577", "#9ab1a7", "#e5d8ba"],
        sunset: ["#3b2d44", "#9e5147", "#daa573", "#f1dfb2"],
        sakura: ["#343a52", "#967d94", "#d3a4ad", "#eee1d0"],
        night: ["#0e2431", "#284453", "#a29e75", "#ded5b5"],
      },
      colors = (palettes[String(p.ukPalette)] || palettes.blue).map(rgb),
      blur = applyEffect(
        input,
        "blur",
        { amount: n("uk-bleed", 40) * 0.045 },
        0,
        scale,
      ),
      sample = bilinearSampler(blur);
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const q = sample(xx, yy),
          tone = lum(q),
          level = Math.min(3, Math.floor(tone * 4)),
          edge =
            Math.abs(lum(at(xx + scale, yy)) - tone) +
            Math.abs(lum(at(xx, yy + scale)) - tone),
          ink =
            (clamp(edge * n("uk-edge", 45) * 0.12, 0, 1) * n("uk-ink", 60)) /
            100,
          offset = n("uk-offset", 30) * scale * 0.08,
          register = lum(at(xx + offset, yy - offset)),
          gradient = n("uk-gradient", 55) / 100,
          paper = (rng() - 0.5) * n("uk-paper", 20),
          screen =
            Math.sin((xx / (2 + n("uk-texscale", 31) * 0.08)) * Math.PI) *
              Math.sin((yy / (2 + n("uk-texscale", 31) * 0.08)) * Math.PI) >
            0.7
              ? n("uk-halftone", 35) * 0.2
              : 0;
        return colors[level]
          .map(
            (v, k) =>
              (v * (1 - gradient * 0.15) + register * 25 * gradient) *
                (1 - ink) +
              paper -
              screen,
          )
          .concat(a);
      }),
    };
  }
  if (id === "emboss" || id === "molten") {
    const molten = id === "molten",
      flow = n("molten-flow", 55) / 100,
      visc = 2 + n("molten-visc", 45) / 10,
      drip = n("molten-drip", 45) / 100,
      angle =
        (n(molten ? "molten-light" : "emboss-sweep", molten ? 135 : 63) *
          Math.PI) /
        180,
      depth =
        n(molten ? "molten-relief" : "emboss-depth", molten ? 55 : 100) / 100,
      detail = n("emboss-detail", 1) * scale,
      palettes: Record<string, string> = {
        gold: "#d6aa4a",
        copper: "#bc6747",
        mercury: "#a9b7c8",
        obsidian: "#343342",
        crimson: "#ad2d37",
        custom: String(p.moltenTint || "#e5b451"),
      },
      tint = rgb(
        molten
          ? palettes[String(p.moltenPalette)] || palettes.gold
          : String(p.embossTint || "#c0c5cb"),
      );
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const u =
            xx + Math.sin((yy / h) * visc * 3 + time * 0.3) * flow * w * 0.025,
          v =
            yy +
            Math.sin((xx / w) * visc * 2 + time * 0.2) * flow * h * 0.02 +
            lum(at(xx, yy)) * drip * h * 0.045,
          q = at(molten ? u : xx, molten ? v : yy),
          gx = lum(at(u + detail, v)) - lum(at(u - detail, v)),
          gy = lum(at(u, v + detail)) - lum(at(u, v - detail)),
          relief = (gx * Math.cos(angle) + gy * Math.sin(angle)) * depth * 5,
          shine = n(molten ? "molten-sheen" : "emboss-shine", 60) / 100,
          spec = Math.pow(Math.max(0, 0.6 + relief), 8) * shine,
          grain = molten ? (rng() - 0.5) * n("molten-grain", 40) * 0.3 : 0,
          heat = molten ? n("molten-heat", 55) / 100 : 0,
          contrast = molten ? 1 + n("molten-contrast", 55) / 100 : 1;
        return (
          p["emboss-color"] === "source" && !molten ? q.slice(0, 3) : molten&&p.moltenPalette==='custom'&&processing?.palette?paletteColor(processing.palette.colors,lum(q)):tint
        )
          .map(
            (value, k) =>
              value * (0.65 + relief) * contrast +
              spec * 120 +
              (k === 0 ? heat * 30 : heat * -10) +
              grain,
          )
          .concat(q[3]);
      }),
    };
  }
  if (id === "glassorb") {
    const cx = (w * n("centerX", 50)) / 100,
      cy = (h * n("centerY", 50)) / 100,
      radius = Math.max(
        0.001,
        ((Math.min(w, h) * n("orb-size", 55)) / 100) * 0.7,
      ),
      bend = n("orb-refraction", 55) / 100,
      chroma = n("orb-chroma", 35) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const dx = (xx - cx) / radius,
          dy = (yy - cy) / radius,
          d = Math.hypot(dx, dy);
        if (d >= 1) return [r, g, b, a];
        const z = Math.sqrt(1 - d * d),
          gain = 1 - bend * z * 0.7,
          u = cx + dx * radius * gain,
          v = cy + dy * radius * gain,
          q = at(u, v),
          rim = Math.pow(d, 12) * n("orb-rim", 60) * 1.1,
          ca = at(cx + dx * radius * (gain + chroma * 0.1), v),
          cb = at(cx + dx * radius * (gain - chroma * 0.1), v);
        return [ca[0] + rim, q[1] + rim, cb[2] + rim, a];
      }),
    };
  }
  if (id === "liquidglass" || id === "vitrine") {
    const glass = id === "liquidglass",
      cell =
        (glass ? n("glass-scale", 14) : 8 + n("vitrine-panel", 45) * 0.7) *
        scale,
      bend =
        n(glass ? "glassRefraction" : "vitrine-refract", glass ? 110 : 50) /
        100,
      depth = glass ? n("glassDepth", 100) / 100 : 1,
      chroma = glass ? n("glassDispersion", 25) / 100 : 0.2,
      variant = String(p.glassVariant || "crossReeded");
    const field = (xx: number, yy: number) => {
      const u = xx / cell,
        v = yy / cell;
      if (!glass)
        return (
          Math.sin(
            u * Math.PI * 2 +
              (Math.sin(v * 0.7 + time * 0.2) * n("vitrine-flow", 55)) / 60,
          ) *
          (0.2 + n("vitrine-visc", 40) / 100)
        );
      switch (variant) {
        case "hammered":
          return (
            Math.sin(u * 5 + Math.cos(v * 4)) *
            Math.cos(v * 6 + Math.sin(u * 3))
          );
        case "diamond":
          return Math.abs((u % 1) - 0.5) + Math.abs((v % 1) - 0.5);
        case "hexagon":
          return (
            Math.cos(u * 6.28) +
            Math.cos((u * 0.5 + v * 0.866) * 6.28) +
            Math.cos((u * 0.5 - v * 0.866) * 6.28)
          );
        case "ripple":
          return Math.sin((Math.hypot(xx - w / 2, yy - h / 2) / cell) * 6.28);
        case "iceCrackle":
          return (
            Math.abs(Math.sin(u * 5.7 + Math.sin(v * 4))) *
            Math.abs(Math.cos(v * 7.1 + u))
          );
        case "chevron":
          return Math.sin((u + Math.abs((v % 2) - 1)) * 6.28);
        case "seedy":
          return (
            Math.sin(u * 6.28) *
            Math.sin(v * 6.28) *
            Math.exp(-(((u % 1) - 0.5) ** 2 + ((v % 1) - 0.5) ** 2) * 8)
          );
        case "pixel":
          return Math.sin(Math.floor(u) * 1.71 + Math.floor(v) * 2.33);
        case "jello":
          return (
            Math.sin(u * 2 + time * 0.5 + Math.sin(v * 3)) *
            Math.cos(v * 2 + Math.sin(u * 4))
          );
        default:
          return Math.sin(u * 6.28) * 0.7 + Math.cos(v * 6.28) * 0.3;
      }
    };
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const f = field(xx, yy),
          dx = (field(xx + scale, yy) - f) * cell * bend * depth * 2,
          dy = (field(xx, yy + scale) - f) * cell * bend * depth * 2,
          q = at(xx + dx, yy + dy),
          shine = glass
            ? f * 12
            : Math.pow(Math.abs(f), 8) * n("vitrine-sheen", 60) * 0.35,
          grain = glass ? (rng() - 0.5) * n("glassFrost") * 0.8 : 0,
          seam =
            !glass && xx % cell < (scale * n("vitrine-seam", 55)) / 25
              ? 0.5
              : 1;
        return [
          at(xx + dx * (1 + chroma), yy + dy)[0],
          q[1],
          at(xx + dx * (1 - chroma), yy + dy)[2],
        ]
          .map((v) => (v + shine + grain) * seam)
          .concat(q[3]);
      }),
    };
  }
  if (id === "lofi") {
    const soft = applyEffect(
        input,
        "blur",
        { amount: n("lofi-blur", 42) * 0.07 },
        0,
        scale,
      ),
      sample = bilinearSampler(soft);
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const q = sample(xx, yy),
          bloom = Math.max(0, lum(q) - 0.5) * n("lofi-bloom", 30),
          grain = (rng() - 0.5) * n("lofi-grain", 55);
        return q
          .slice(0, 3)
          .map((v) => v + bloom + grain)
          .concat(a);
      }),
    };
  }
  if (id === "starburst" || id === "warpbloom") {
    const star = id === "starburst",
      cx = (w * n("centerX", 50)) / 100,
      cy = (h * n("centerY", 50)) / 100,
      strength = n(star ? "starburst-length" : "warpbloom-strength", 60) / 100,
      focus = n(star ? "starburst-core" : "warpbloom-focus", 25) / 100,
      twist =
        (n(star ? "starburst-spin" : "warpbloom-twist", 0) - (star ? 50 : 0)) /
        100,
      bloom = n(star ? "starburst-streaks" : "warpbloom-bloom", 45) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const dx = xx - cx,
          dy = yy - cy,
          dist = Math.hypot(dx / w, dy / h),
          t = clamp((dist - focus * 0.3) * strength, 0, 1);
        const out = [0, 0, 0];
        for (let i = 0; i < 12; i++) {
          const f = (i / 11) * t * 0.65,
            angle = twist * f * 2,
            cs = Math.cos(angle),
            sn = Math.sin(angle),
            q = at(
              cx + (dx * cs - dy * sn) * (1 - f),
              cy + (dx * sn + dy * cs) * (1 - f),
            );
          for (let k = 0; k < 3; k++) out[k] += q[k] / 12;
        }
        const vig = star
            ? 1 - clamp((dist * n("starburst-vig", 42)) / 100, 0, 0.8)
            : 1,
          chroma = star ? n("starburst-chroma") / 100 : 0,
          hue = spectrum(Math.atan2(dy, dx) / Math.PI / 2 + 0.5, 0.8, 0.5);
        return out
          .map(
            (v, k) =>
              (v +
                Math.max(0, v - 128) * bloom * 0.7 +
                (hue[k] - 128) * chroma * 0.25) *
              vig,
          )
          .concat(a);
      }),
    };
  }
  if (id === "beacon" || id === "lightwind") {
    const beacon = id === "beacon",
      angle = (n(beacon ? "beaconAngle" : "lightwind-angle") * Math.PI) / 180,
      length = beacon
        ? n("beacon-decay", 36) * scale
        : n("lightwind-length", 70) * scale,
      steps = 16,
      glow = n(beacon ? "beacon-glow" : "lightwind-glow", 50) / 100;
    return {
      canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
        const out = [r, g, b],
          spacing = beacon ? Math.max(1, n("beacon-scale", 8) * scale) : 1;
        if (
          beacon &&
          yy % spacing >
            Math.max(scale, spacing - n("beacon-spacing") * scale * 0.05)
        )
          return [r * 0.1, g * 0.1, b * 0.1, a];
        for (let i = 1; i <= steps; i++) {
          const t = i / steps,
            d = t * length,
            theta =
              beacon && p.beaconAuto
                ? Math.atan2(yy - h / 2, xx - w / 2)
                : angle,
            wave = beacon
              ? 0
              : Math.sin(t * 6 + (yy / h) * 4) *
                n("lightwind-wave", 25) *
                scale *
                0.1,
            sx = xx - Math.cos(theta) * d,
            sy = yy - Math.sin(theta) * d + wave,
            q = at(
              beacon ? Math.floor(sx / spacing) * spacing + spacing / 2 : sx,
              beacon ? Math.floor(sy / spacing) * spacing + spacing / 2 : sy,
            ),
            threshold = beacon ? 0.3 : n("lightwind-thresh", 40) / 100;
          if (lum(q) < threshold) continue;
          const decay = Math.exp(
              -t *
                (1 +
                  n(beacon ? "beacon-glow-fade" : "lightwind-decay", 35) / 15),
            ),
            weight = decay * glow * 0.2;
          for (let k = 0; k < 3; k++)
            out[k] +=
              (beacon && p.beaconColorMode === "white" ? 255 : q[k]) * weight;
        }
        if (beacon) {
          const radius = n("beacon-glow-radius") * scale * 0.03;
          if (radius)
            for (let k = 0; k < 3; k++)
              out[k] += at(xx + radius, yy)[k] * glow * 0.05;
        }
        return out.concat(a);
      }),
    };
  }
  // Layered chromatic lens, with radial focus and projective, swirl and bulge controls.
  const cx = (w * n("centerX", 50)) / 100,
    cy = (h * n("centerY", 50)) / 100,
    count = n("lensdCount", 35),
    angle = (n("lensdAngle") * Math.PI) / 180,
    zoom = n("lensdScale", 1),
    spread = n("lensdSpread", 0.6),
    bias = n("lensdBias", 1),
    tint = spectrum(n("lensdDispColor", 0.6), 0.8, 0.5);
  return {
    canvas: pixelMap(input, (r, g, b, a, xx, yy) => {
      const dx = (xx - cx) / zoom,
        dy = (yy - cy) / zoom,
        dist = Math.hypot(dx / w, dy / h),
        focus =
          n("lensdFocusCenter", 0.8) +
          (n("lensdFocusEdges", 1) - n("lensdFocusCenter", 0.8)) *
            Math.min(1, dist * 2),
        noise =
          Math.sin(
            (xx / w) * (2 + n("lensdNoiseFreq", 0.25) * 30) +
              (yy / h) * 7 +
              n("lensdNoiseOffset") * 20,
          ) * n("lensdNoise"),
        swirl = (dist * n("lensdSwirl", 0.35) + noise) * 2,
        cs = Math.cos(swirl),
        sn = Math.sin(swirl),
        radial = 1 + n("lensdBulge") * dist * dist,
        px = (dx * cs - dy * sn) * radial,
        py = (dx * sn + dy * cs) * radial,
        out = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        const f =
            (i / (count - 1) - 0.5 + bias * 0.5) * spread * (1 - focus * 0.6),
          shift = f * Math.min(w, h) * 0.18,
          perspective = 1 + f * n("lensdPerspective", 0.1),
          q = at(
            cx + px * perspective + Math.cos(angle) * shift,
            cy + py * perspective + Math.sin(angle) * shift,
          );
        for (let k = 0; k < 3; k++) {
          const dispersion =
              (k - 1 + n("lensdDispShift")) *
              n("lensdDispersion", 1) *
              shift *
              0.25,
            channel = at(
              cx + px * perspective + Math.cos(angle) * shift + dispersion,
              cy + py * perspective + Math.sin(angle) * shift,
            )[k];
          out[k] +=
            ((channel * 0.9 + q[k] * 0.1) *
              (1 + (tint[k] / 255 - 0.5) * Math.abs(f) * 0.2)) /
            count;
        }
      }
      const grain = (rng() - 0.5) * n("lensdGrainMix") * 60,
        overlay = (rng() - 0.5) * n("lensdGrainOverlay") * 60,
        circle = n("lensdCircle"),
        clip = circle
          ? clamp((0.7 - dist) / Math.max(0.01, circle * 0.2), 0, 1)
          : 1;
      return out.map((v) => v + grain + overlay).concat(a * clip);
    }),
  };
}
