import { type Canvas, GlobalFonts } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type {ProcessingSettings} from '../shared/processing.js';
import {paletteColor} from './palette.js';
import {
  canvas,
  copy,
  clamp,
  luma,
  hex,
  rgb,
  random,
  pixelMap,
} from "./utils.js";
import { edgeGlyphs } from "./edge-glyphs.js";
import { glyphMotion } from "./glyph-motion.js";
import type { Project } from "../shared/model.js";
import type { GlyphGrid } from "./glyphs.js";
const blendModes = [
  "source-over",
  "multiply",
  "screen",
  "overlay",
  "soft-light",
  "hard-light",
  "color-dodge",
  "color-burn",
  "darken",
  "lighten",
  "difference",
  "exclusion",
  "luminosity",
  "color",
];
export function blended(input: Canvas, layer: Canvas, value: unknown) {
  const mode = blendModes[Number(value) || 0];
  if (mode === "source-over") return layer;
  const out = copy(input),
    x = out.getContext("2d");
  x.globalCompositeOperation = mode as any;
  x.drawImage(layer, 0, 0);
  return out;
}
export function spectrum(t: number, saturation = 0.8, lightness = 0.55) {
  const hue = ((t % 1) + 1) % 1;
  const c = (1 - Math.abs(2 * lightness - 1)) * saturation,
    m = lightness - c / 2,
    q = c * (1 - Math.abs(((hue * 6) % 2) - 1));
  const values =
    hue < 1 / 6
      ? [c, q, 0]
      : hue < 2 / 6
        ? [q, c, 0]
        : hue < 3 / 6
          ? [0, c, q]
          : hue < 4 / 6
            ? [0, q, c]
            : hue < 5 / 6
              ? [q, 0, c]
              : [c, 0, q];
  return values.map((v) => (v + m) * 255);
}
const palettes: Record<string, string[]> = {
  acidPop: ["#ffed00", "#ff297c", "#81ef00", "#6433fc"],
  cmykShock: ["#00dafa", "#ef00a9", "#ffde00", "#f6f5ef"],
  yvesDots: ["#103ae8", "#faf3df", "#f4da14"],
  candyDots: ["#fb78a5", "#97e4eb", "#ffd548"],
  toxicGreen: ["#9afa04", "#e5ff78", "#1a5b10"],
  purplePop: ["#a547f3", "#fe68ca", "#ffdd00"],
  nightDots: ["#6472ec", "#e851ad", "#61dbb1"],
  lemonade: ["#f7dc36", "#f5f1d5", "#69bda6"],
  neonSunset: ["#f15041", "#e04dd7", "#b5ef44"],
  cottonCandy: ["#ffa0d1", "#b5a7f8", "#98e3ed"],
  laserGrid: ["#64f5ed", "#f656b9", "#c5f935"],
  vapor: ["#b6a1e5", "#5ed4d5", "#f3b6d4"],
  heat: ["#fb4725", "#ff9a25", "#ffe75b"],
  mono: ["#eeeeee", "#a3a3a3", "#575757"],
  blueprint: ["#b6d5fa", "#ecf4ff", "#477bc2"],
};
const alphabets: Record<string, string> = {
  standard: "@#S08Xx+=-;:. ",
  classic: "@%#*+=-:. ",
  ink: "█▓▒░· ",
  minimal: "●○· ",
  blocks: "█▓▒░ ",
  bars: "▁▂▃▄▅▆▇█",
  quadrants: "▘▝▀▖▌▞▛▗▚▐▜▄▙▟█",
  braille: "⠁⠃⠇⡇⣇⣧⣷⣿",
  numeric: "0123456789",
  binary: "01",
  hacker: "01{}[]<>/=+",
  alpha: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  dots: "●•∙· ",
  geometric: "●■◆▲○□◇△",
  math: "∑∏∞√∫±×÷",
  katakana: "アイウエオカキクケコサシスセソ",
};
export function studioGlyphSettings(p: Params) {
  const chars = [
    ...(p.asciiStudioCharPreset === "custom"
      ? String(p.asciiStudioChars)
      : alphabets[String(p.asciiStudioCharPreset)] || alphabets.standard),
  ];
  return { chars, pal: palettes[String(p.asciiPalette)] || palettes.acidPop };
}
function sample(data: Uint8ClampedArray, w: number, h: number) {
  return (x: number, y: number) => {
    const i =
      (Math.round(clamp(y, 0, h - 1)) * w + Math.round(clamp(x, 0, w - 1))) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
}
function polygon(
  ctx: ReturnType<Canvas["getContext"]>,
  cx: number,
  cy: number,
  r: number,
  count: number,
  rotation = 0,
) {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = rotation + (i / count) * Math.PI * 2;
    if (i) ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}
export function referenceMaterial(
  input: Canvas,
  id: string,
  p: Params,
  scale: number,
  time: number,
  processing?:ProcessingSettings,
  loop?: Project["animation"],
): { canvas: Canvas; grid?: GlyphGrid } | undefined {
  if (
    ![
      "asciiStudio",
      "keycap",
      "neongrid",
      "hexhalftone",
      "paperstock",
      "oilpool",
      "anodized",
    ].includes(id)
  )
    return undefined;
  const w = input.width,
    h = input.height,
    n = (key: string, fallback = 0) => Number(p[key] ?? fallback),
    pixels = input.getContext("2d").getImageData(0, 0, w, h).data,
    at = sample(pixels, w, h);
  const motion = loop && glyphMotion(loop, time, w / h);
  if (id === "asciiStudio") {
    const cell = Math.max(3, n("fontSize", 11) * scale),
      edge = p.edgeToggle && p.asciiGlyphKind !== "shapes"
        ? edgeGlyphs(pixels, w, h, cell, p)
        : undefined,
      cw = cell * 0.65,
      cols = Math.ceil(w / cw),
      rows = Math.ceil(h / cell),
      c = canvas(w, h),
      x = c.getContext("2d"),
      rng = random(n("asciiSeed", 42));
    x.fillStyle = String(p.background || "#080808");
    x.fillRect(0, 0, w, h);
    x.font = `${cell}px "Geist Mono",monospace`;
    x.textBaseline = "top";
    const { chars, pal } = studioGlyphSettings(p);
    const grid: GlyphGrid = {
      cols,
      rows,
      cellWidth: cw,
      cellHeight: cell,
      fontSize: cell,
      background: String(p.background || "#080808"),
      cells: [],
    };
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const m = motion?.(((col + 0.5) * cw) / w, ((row + 0.5) * cell) / h, col);
        const [r, g, b, a] = at((col + 0.5) * cw, (row + 0.5) * cell + (m?.offset ?? 0) * h),
          v = clamp(luma(r, g, b) + (m?.tone ?? 0), 0, 1),
          chance = rng(),
          mode = String(p.asciiMixMode),
          cx = (col + 0.5) * cw,
          cy = (row + 0.5) * cell;
        let pick =
          mode === "ramp"
            ? Math.floor(v * 4)
            : mode === "interleave"
              ? (row + col) % 4
              : mode === "checker"
                ? (row + col) % 2
                : Math.floor(chance * 4);
        const colour =
          p.asciiPalette === "source"
            ? hex(r, g, b)
            : p.asciiPalette === "extract"
              ? hex(
                  ...(at(chance * w, rng() * h).slice(0, 3) as [
                    number,
                    number,
                    number,
                  ]),
                )
              : pal[
                  Math.min(
                    pal.length - 1,
                    Math.floor((v * 0.6 + chance * 0.4) * pal.length),
                  )
                ];
        const alpha = ((a / 255) * n("charOpacity", 100) * (m?.opacity ?? 1)) / 100;
        x.fillStyle = colour;
        x.strokeStyle = colour;
        x.globalAlpha = alpha;
        if (p.asciiGlyphKind !== "shapes") {
          const char =
            edge?.(cx, cy + (m?.offset ?? 0) * h) ??
            chars[
              Math.min(
                chars.length - 1,
                Math.floor((1 - v) * (chars.length - 0.001)),
              )
            ];
          x.fillText(char, col * cw, row * cell);
          grid.cells.push({ char, color: colour, alpha });
          continue;
        }
        const set = String(p.asciiShapeSet),
          size = Math.min(cw, cell) * (0.18 + v * 0.7),
          draw = (shape: number) => {
            x.beginPath();
            if (set === "squares" || (set === "basic" && shape % 3 === 1)) {
              x.rect(cx - size / 2, cy - size / 2, size, size);
              x.fill();
            } else if (set === "stars") {
              x.save();
              x.translate(cx, cy);
              for (let j = 0; j < 10; j++) {
                const angle = (j / 10) * Math.PI * 2,
                  radius = j % 2 ? size * 0.23 : size * 0.5;
                x.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
              }
              x.closePath();
              x.fill();
              x.restore();
            } else if (set === "hatch") {
              x.lineWidth = Math.max(0.5, scale);
              for (let j = -1; j <= 1; j++) {
                x.moveTo(cx - size / 2, cy + j * size * 0.22);
                x.lineTo(cx + size / 2, cy + j * size * 0.22);
              }
              x.stroke();
            } else {
              if (set === "mixed" && shape % 4 === 3) {
                polygon(x, cx, cy, size * 0.6, 3, -Math.PI / 2);
                x.fill();
              } else {
                x.arc(cx, cy, size / 2, 0, Math.PI * 2);
                if (shape % 2) {
                  x.lineWidth = Math.max(0.6, size * 0.16);
                  x.stroke();
                } else x.fill();
              }
            }
          };
        if (mode === "stack") {
          x.globalAlpha = alpha * 0.45;
          for (pick = 0; pick < 3; pick++) draw(pick);
        } else draw(pick);
      }
    x.globalAlpha = 1;
    return { canvas: c, ...(p.asciiGlyphKind === "chars" ? { grid } : {}) };
  }
  if (id === "keycap") {
    const c = canvas(w, h),
      x = c.getContext("2d"),
      rng = random(42),
      cell = (9 + n("kc-size", 30) * 0.6) * scale,
      cw = cell * (0.75 + n("kc-aspect", 15) / 100),
      gap = (cell * n("kc-gap", 60)) / 220,
      light = p.kcBackground === "light",
      ground = String(p.kcGround || "#080b0c");
    x.fillStyle = light ? "#e8e3d7" : ground;
    x.fillRect(0, 0, w, h);
    const pal: Record<string, string> = {
        teal: "#4bac9f",
        graphite: "#929aa2",
        amber: "#dca652",
        phosphor: "#9cdd58",
        ice: "#8bc8ef",
        rose: "#dc89ae",
      },
      baseTint = rgb(pal[String(p.kcPalette)] || pal.teal),
      customTint = rgb(String(p.kcTint || "#60c4b6")),
      tint = baseTint.map((value, k) => value * 0.7 + customTint[k] * 0.3);
    const keys =
      p.kcChars === "custom"
        ? String(p.kcCustomChars)
        : p.kcChars === "binary"
          ? "01"
          : p.kcChars === "hex"
            ? "0123456789ABCDEF"
            : p.kcChars === "letters"
              ? alphabets.alpha
              : p.kcChars === "blocks"
                ? alphabets.blocks
                : alphabets.classic;
    for (let y = 0; y < h; y += cell)
      for (let xx = 0; xx < w; xx += cw) {
        const m = motion?.((xx + cw / 2) / w, (y + cell / 2) / h, Math.round(xx / cw));
        const [r, g, b, a] = at(xx + cw / 2, y + cell / 2 + (m?.offset ?? 0) * h),
          v = Math.pow(clamp(luma(r, g, b) + (m?.tone ?? 0), 0, 1), 0.5 + n("kc-focus", 50) / 70),
          rr = rng();
        if (v < n("kc-cutoff", 26) / 150) continue;
        const colour =
            p.kcColor === "source"
              ? [r, g, b]
              : tint.map(
                  (q, k) =>
                    q * (0.25 + v * 0.8) +
                    (spectrum(n("kc-accent") / 100 + v * 0.1, 0.6, 0.5)[k] *
                      n("kc-accent")) /
                      500,
                ),
          inverted = rr < n("kc-invert", 20) / 100;
        x.save();
        x.translate(
          xx + cw / 2 + ((rng() - 0.5) * cw * n("kc-scatter", 20)) / 180,
          y + cell / 2 + ((rng() - 0.5) * cell * n("kc-scatter", 20)) / 180,
        );
        x.rotate(((rng() - 0.5) * n("kc-scatter", 20)) / 180);
        x.globalAlpha = (a / 255) * (m?.opacity ?? 1);
        const kw = Math.max(1, cw - gap),
          kh = Math.max(1, cell - gap),
          radius = (Math.min(kw, kh) * n("kc-radius", 22)) / 200;
        x.fillStyle = hex(
          ...(colour.map((q) => q * 0.42) as [number, number, number]),
        );
        x.beginPath();
        x.roundRect(-kw / 2, -kh / 2 + cell * 0.08, kw, kh, radius);
        x.fill();
        x.fillStyle = inverted
          ? light
            ? "#292b2c"
            : "#c8e3dc"
          : hex(...(colour as [number, number, number]));
        x.beginPath();
        x.roundRect(-kw / 2, -kh / 2, kw, kh, radius);
        x.fill();
        x.strokeStyle = `rgba(245,255,250,${n("kc-border", 25) / 150})`;
        x.lineWidth = Math.max(0.3, (scale * n("kc-border", 25)) / 40);
        x.stroke();
        x.fillStyle = inverted
          ? hex(...(colour as [number, number, number]))
          : light
            ? "#f4f0e8"
            : "#08231e";
        x.textAlign = "center";
        x.textBaseline = "middle";
        const family =
          p.kcFont === "__upload"
            ? String(p.kcCustomFont)
            : p.kcFont === "pixel"
              ? "Press Start 2P"
              : p.kcFont === "satoshi"
                ? "Satoshi"
                : p.kcFont === "geist"
                  ? "Geist Sans"
                  : p.kcFont === "typewriter"
                    ? "Courier New"
                    : "Geist Mono";
        if (p.kcFont === "__upload" && !GlobalFonts.has(family))
          throw Error("Choose an uploaded font in the Keycap panel.");
        if (p.kcFont === "satoshi" && !GlobalFonts.has(family))
          throw Error(
            "Satoshi is not installed locally. Download your personal copy from Fontshare or choose another face.",
          );
        x.font = `600 ${Math.max(2, (kh * n("kc-glyph", 74)) / 120)}px "${family}",monospace`;
        x.fillText(
          [...keys][
            Math.min(
              [...keys].length - 1,
              Math.floor(v * ([...keys].length - 0.001)),
            )
          ],
          0,
          -cell * 0.02,
        );
        x.restore();
      }
    x.strokeStyle = `rgba(140,165,160,${n("kc-grid", 12) / 200})`;
    x.lineWidth = Math.max(0.3, scale * 0.5);
    for (let y = 0; y < h; y += cell) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(w, y);
      x.stroke();
    }
    for (let xx = 0; xx < w; xx += cw) {
      x.beginPath();
      x.moveTo(xx, 0);
      x.lineTo(xx, h);
      x.stroke();
    }
    return { canvas: c };
  }
  if (id === "neongrid") {
    const c = canvas(w, h),
      x = c.getContext("2d"),
      cell = (9 + n("grid-scale") * 0.45) * scale,
      colours: Record<string, string> = {
        cyan: "#52f5ee",
        magenta: "#fc3db4",
        acid: "#b6fc35",
        amber: "#ffba4f",
        violet: "#b58bff",
        ice: "#b9eaff",
        white: "#ffffff",
      },
      colour = colours[String(p.gridPalette)] || colours.cyan;
    x.fillStyle = p.gridPalette==='custom'&&processing?.palette?processing.palette.colors[0]:"#020608";
    x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const [r, g, b, a] = at(xx + cell / 2, yy + cell / 2);
        let v = luma(r, g, b);
        if (p.invertToggle) v = 1 - v;
        const visibility = clamp((v - n("grid-confine", 65) / 230) * 2, 0, 1);
        if (!visibility) continue;
        const dx =
            (Math.sin((yy / cell) * 0.7 + time) * cell * n("grid-warp", 35)) /
            200,
          dy =
            (Math.cos((xx / cell) * 0.55 + time) * cell * n("grid-warp", 35)) /
            220;
        x.globalAlpha = (a / 255) * visibility;
        const mapped=p.gridPalette==='custom'&&processing?.palette?hex(...paletteColor(processing.palette.colors,v) as [number,number,number]):colour;
        x.strokeStyle = mapped;
        x.shadowColor = mapped;
        x.shadowBlur = n("grid-glow", 60) * scale * 0.22;
        x.lineWidth = Math.max(0.5, cell * 0.055);
        x.strokeRect(
          xx + dx + cell * 0.08,
          yy + dy + cell * 0.08,
          cell * 0.79,
          cell * 0.79,
        );
        x.fillStyle = mapped;
        x.globalAlpha *= v * 0.33;
        x.fillRect(
          xx + dx + cell * 0.16,
          yy + dy + cell * 0.16,
          cell * 0.63,
          cell * 0.63,
        );
      }
    x.globalAlpha = 1;
    return { canvas: c };
  }
  if (id === "hexhalftone") {
    const c = canvas(w, h),
      x = c.getContext("2d"),
      size = n("sfx-hexhalftone-size", 13) * scale,
      tone = n("sfx-hexhalftone-paper", 0.45),
      angle = (n("sfx-hexhalftone-angle") * Math.PI) / 180,
      cos = Math.cos(angle),
      sin = Math.sin(angle),
      reach = Math.hypot(w, h);
    x.fillStyle = hex(255 - tone * 24, 255 - tone * 30, 255 - tone * 40);
    x.fillRect(0, 0, w, h);
    for (
      let row = -Math.ceil(reach / size);
      row < Math.ceil(reach / size);
      row++
    )
      for (
        let col = -Math.ceil(reach / size);
        col < Math.ceil(reach / size);
        col++
      ) {
        const gx = (col + (row % 2) * 0.5) * size,
          gy = row * size * 0.866,
          cx = w / 2 + gx * cos - gy * sin,
          cy = h / 2 + gx * sin + gy * cos;
        if (cx < -size || cy < -size || cx > w + size || cy > h + size)
          continue;
        const [r, g, b, a] = at(cx, cy),
          v = luma(r, g, b),
          radius = size * 0.53 * Math.sqrt(1 - v),
          colour = n("sfx-hexhalftone-color");
        x.fillStyle = hex(
          14 + (r - 14) * colour,
          20 + (g - 20) * colour,
          27 + (b - 27) * colour,
        );
        x.globalAlpha = a / 255;
        if (n("sfx-hexhalftone-shape") > 0.5) {
          polygon(x, cx, cy, radius, 6, angle);
          x.fill();
        } else {
          x.beginPath();
          x.ellipse(
            cx,
            cy,
            radius,
            radius * (1 - n("sfx-hexhalftone-shape") * 0.7),
            angle,
            0,
            Math.PI * 2,
          );
          x.fill();
        }
      }
    return { canvas: blended(input, c, p["sfx-hexhalftone-blendmode"]) };
  }
  if (id === "paperstock") {
    const seed = n("sfx-paperstock-seed"),
      strength = n("sfx-paperstock-intensity", 0.8),
      crush = n("sfx-paperstock-crumple", 0.95),
      size = n("sfx-paperstock-crumple_scale", 5),
      smooth = n("sfx-paperstock-flatness", 7),
      fiber = n("sfx-paperstock-fiber", 0.44),
      fiberLength = n("sfx-paperstock-fiber_scale", 1.7),
      angle = n("sfx-paperstock-light_angle", 0.18) * Math.PI * 2,
      elevation = (n("sfx-paperstock-light_elev", 0.52) * Math.PI) / 2;
    const surface = (xx: number, yy: number) =>
      Math.sin(
        (xx / w) * size * 13 +
          Math.sin((yy / h) * size * 7 + seed) * 1.7 +
          seed,
      ) * Math.cos((yy / h) * size * 9 + (xx / w) * 3 + seed * 0.7);
    const c = pixelMap(input, (r, g, b, a, xx, yy) => {
      const u = xx / w,
        v = yy / h,
        z = surface(xx, yy),
        dx = ((surface(xx + 1, yy) - z) * crush * 10) / (1 + smooth / 12),
        dy = ((surface(xx, yy + 1) - z) * crush * 10) / (1 + smooth / 12),
        shade = clamp(
          Math.sin(elevation) -
            Math.cos(elevation) * (dx * Math.cos(angle) + dy * Math.sin(angle)),
          -1,
          2,
        ),
        warp = n("sfx-paperstock-displace", 0.0016),
        q = at(xx + dx * warp * w, yy + dy * warp * h),
        fibres =
          Math.sin(
            (xx / Math.max(0.5, scale)) * 3.7 +
              Math.sin(yy / (fiberLength * scale)) * 1.7 +
              seed,
          ) *
          fiber *
          8;
      const edge = Math.min(u, v, 1 - u, 1 - v),
        tear = n("sfx-paperstock-tear"),
        edgeCut =
          tear *
          (0.015 +
            0.02 *
              (0.5 +
                0.5 *
                  Math.sin((xx * 0.13) / scale + (yy * 0.1) / scale + seed)));
      return q
        .slice(0, 3)
        .map(
          (value, k) =>
            value * (1 + strength * (shade - 0.5) * 0.7) +
            fibres * strength +
            [3, 1, -4][k] * strength,
        )
        .concat(edge < edgeCut ? 0 : a);
    });
    return { canvas: blended(input, c, p["sfx-paperstock-blendmode"]) };
  }
  if (id === "oilpool") {
    const seed = n("sfx-oilpool-seed"),
      size = n("sfx-oilpool-scale", 1),
      bands = n("sfx-oilpool-bands", 0.6),
      strength = n("sfx-oilpool-strength", 0.6),
      islands = n("sfx-oilpool-islands");
    const c = pixelMap(input, (r, g, b, a, xx, yy) => {
      const u = (xx / w) * size,
        v = (yy / h) * size,
        field =
          Math.sin(u * 7 + Math.sin(v * 5 + seed) * 1.4 + seed * 0.1) +
          Math.cos(v * 9 - u * 3 + seed * 0.3),
        gate = islands
          ? clamp((field * 0.25 + 0.5 - islands * 0.6) * 4, 0, 1)
          : 1,
        hue =
          field * (0.1 + bands * 0.8) +
          luma(r, g, b) * (0.6 + bands * 2) +
          seed * 0.01 +
          time * 0.04,
        col = spectrum(hue, 0.85, 0.5);
      return [r, g, b].map(
        (value, k) =>
          value +
          (col[k] * (0.35 + luma(r, g, b) * 0.8) - value) * strength * gate,
      );
    });
    return { canvas: blended(input, c, p["sfx-oilpool-blendmode"]) };
  }
  if (id === "anodized") {
    const shift = n("sfx-anodized-shift", 0.18),
      brush = n("sfx-anodized-brush", 0.5),
      metal = n("sfx-anodized-metal", 0.6),
      torch = n("sfx-anodized-torch");
    const c = pixelMap(input, (r, g, b, a, xx, yy) => {
      const v = luma(r, g, b),
        distance = Math.hypot((xx - w * 0.56) / w, (yy - h * 0.45) / h),
        rings = Math.sin(distance * 45) * torch,
        hue = shift + v * 0.7 + rings * 0.2,
        col = spectrum(hue, 0.65, 0.2 + v * 0.6),
        grain =
          Math.sin(
            (xx / Math.max(scale, 0.1)) * 2.9 +
              Math.sin((yy * 0.2) / Math.max(scale, 0.1)),
          ) *
          brush *
          12,
        sheen =
          Math.pow(
            Math.max(0, Math.cos((xx / w + yy / h) * 4 + shift * 5)),
            12,
          ) *
          metal *
          90;
      return [r, g, b].map(
        (value, k) =>
          value * (1 - metal * 0.6) + col[k] * metal * 0.6 + grain + sheen,
      );
    });
    return { canvas: blended(input, c, p["sfx-anodized-blendmode"]) };
  }
  return undefined;
}
