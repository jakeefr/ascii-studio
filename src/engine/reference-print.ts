import type { Canvas, SKRSContext2D } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import type {ProcessingSettings} from '../shared/processing.js';
import { canvas, pixelMap, luma, rgb, hex, random, clamp } from "./utils.js";
import { bilinearSampler } from "./reference-distortions.js";
import { denseCmyk } from "./dense-print.js";
export function drawInkMark(
  x: SKRSContext2D,
  shape: string,
  cx: number,
  cy: number,
  r: number,
) {
  x.save();
  x.translate(cx, cy);
  x.beginPath();
  if (["round", "circle", "ring", "ellipse"].includes(shape)) {
    x.ellipse(0, 0, r, shape === "ellipse" ? r * 0.5 : r, 0, 0, Math.PI * 2);
    if (shape === "ring") {
      x.lineWidth = Math.max(0.35, r * 0.25);
      x.stroke();
    } else x.fill();
  } else if (shape === "square") {
    x.fillRect(-r, -r, r * 2, r * 2);
  } else if (["plus", "cross", "x", "dash"].includes(shape)) {
    if (shape === "x") x.rotate(Math.PI / 4);
    x.fillRect(-r, -r * 0.18, r * 2, r * 0.36);
    if (shape !== "dash") x.fillRect(-r * 0.18, -r, r * 0.36, r * 2);
  } else if (shape === "heart") {
    x.moveTo(0, r);
    x.bezierCurveTo(-r * 2, -r * 0.2, -r, -r * 1.7, 0, -r * 0.5);
    x.bezierCurveTo(r, -r * 1.7, r * 2, -r * 0.2, 0, r);
    x.fill();
  } else if (shape === "clover") {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      x.moveTo(Math.cos(a) * r * 0.5 + r * 0.55, Math.sin(a) * r * 0.5);
      x.arc(
        Math.cos(a) * r * 0.5,
        Math.sin(a) * r * 0.5,
        r * 0.55,
        0,
        Math.PI * 2,
      );
    }
    x.fillRect(-r * 0.15, 0, r * 0.3, r * 1.2);
    x.fill();
  } else {
    const count =
      shape === "triangle"
        ? 3
        : shape === "hexagon"
          ? 6
          : shape === "star"
            ? 10
            : shape === "sparkle"
              ? 8
              : 4;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2,
        inner =
          (shape === "star" || shape === "sparkle") && i % 2
            ? shape === "sparkle"
              ? 0.18
              : 0.43
            : 1,
        xx = Math.cos(a) * r * inner,
        yy = Math.sin(a) * r * inner;
      i ? x.lineTo(xx, yy) : x.moveTo(xx, yy);
    }
    x.closePath();
    x.fill();
  }
  x.restore();
}
function sourceAlpha(c: Canvas, input: Canvas) {
  const source = input
    .getContext("2d")
    .getImageData(0, 0, input.width, input.height).data;
  return pixelMap(c, (r, g, b, a, x, y) => [
    r,
    g,
    b,
    (a * source[(y * input.width + x) * 4 + 3]) / 255,
  ]);
}
export function referencePrint(
  original: Canvas,
  id: string,
  p: Params,
  scale: number,
  processing?:ProcessingSettings,
): Canvas | undefined {
  if (
    p.renderVersion !== "reference" ||
    ![
      "stippling",
      "halftone",
      "cmyk",
      "risograph",
      "crosshatch",
      "engraving",
      "led",
    ].includes(id)
  )
    return;
  const input = p.invertToggle
      ? pixelMap(original, (r, g, b) => [255 - r, 255 - g, 255 - b])
      : original,
    w = input.width,
    h = input.height,
    c = canvas(w, h),
    x = c.getContext("2d"),
    at = bilinearSampler(input),
    n = (k: string, f: number) => Number(p[k] ?? f),
    rng = random(n("seed", 42));
  let paper = String(p.printPaper || "#f1ead8"),
    ink = String(p.printInk || "#172530");
  if (id === "led") {
    x.fillStyle = String(p.ledPaper || "#030608");
    x.fillRect(0, 0, w, h);
    const cell = Math.max(2, (3 + n("led-scale", 8) * 0.55) * scale),
      bright = n("led-bright", 100) / 100,
      glow = n("led-glow", 60) / 100;
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = luma(q[0], q[1], q[2]),
          col =
            p.ledColorMode === "source"
              ? q.slice(0, 3)
              : rgb(String(p.ledInk || "#f2ba57")).map((vv) => vv * v);
        x.fillStyle = hex(col[0] * bright, col[1] * bright, col[2] * bright);
        x.strokeStyle = x.fillStyle;
        x.shadowColor = x.fillStyle;
        x.shadowBlur = cell * glow * 0.65;
        const shape =
          p.ledType === "square"
            ? "square"
            : p.ledType === "stripe"
              ? "dash"
              : "round";
        drawInkMark(
          x,
          shape,
          xx + cell / 2,
          yy + cell / 2,
          cell * (p.ledType === "bulb" ? 0.44 : 0.32),
        );
        if (p.ledType === "bulb") {
          x.shadowBlur = 0;
          x.globalAlpha = 0.4;
          x.fillStyle = "#ffffff";
          drawInkMark(
            x,
            "round",
            xx + cell * 0.43,
            yy + cell * 0.4,
            cell * 0.08,
          );
          x.globalAlpha = 1;
        }
      }
    return sourceAlpha(c, input);
  }
  if (id === "crosshatch") {
    const palettes: Record<string, string[]> = {
      drafting: ["#f1ebd9", "#203e49"],
      graphite: ["#eee9df", "#353535"],
      sepia: ["#eedaba", "#65422d"],
      oxblood: ["#f2e1ce", "#702f3b"],
      newsprint: ["#dedacf", "#242322"],
      chalk: ["#1d302c", "#e8e6d4"],
      blueline: ["#dfebed", "#245791"],
    };
    [paper, ink] =
      p.hatchPalette === "custom"
        ? [String(p.hatchPaper), String(p.hatchInk)]
        : palettes[String(p.hatchPalette)] || palettes.drafting;
    if(p.hatchPalette==='custom'&&processing?.palette){paper=processing.palette.colors[0];ink=processing.palette.colors.at(-1)!;}
  }
  if (id === "engraving") {
    const maps: Record<string, string[]> = {
      ink: ["#f1e9d7", "#223334"],
      mono: ["#ffffff", "#151515"],
      blueprint: ["#163d73", "#d5eaf0"],
      currency: ["#e4e4c9", "#28604a"],
    };
    [paper, ink] = maps[String(p.enColor)] || maps.ink;
  }
  if (id === "cmyk") paper = String(p.hcPaper || "#f4ebd6");
  x.fillStyle = paper;
  x.fillRect(0, 0, w, h);
  x.fillStyle = ink;
  x.strokeStyle = ink;
  if (id === "stippling") {
    const cell = Math.max(2, n("fontSize", 17) * scale),
      size = n("stipple-dot-size", 170) / 200,
      jitter = n("stipple-size-jitter", 30) / 100;
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = 1 - luma(q[0], q[1], q[2]),
          r = cell * 0.52 * Math.sqrt(v) * size * (1 + (rng() - 0.5) * jitter);
        drawInkMark(
          x,
          String(p.stippleShape || "circle"),
          xx + cell / 2,
          yy + cell / 2,
          Math.max(0, r),
        );
      }
  }
  if (id === "halftone") {
    const cell = Math.max(2, n("fontSize", 14) * scale),
      angle = (n("ht-angle", 15) * Math.PI) / 180,
      cs = Math.cos(angle),
      sn = Math.sin(angle),
      span = Math.hypot(w, h),
      contrast = 1 + n("ht-contrast", 50) / 45,
      texture = String(p.htTexture || "dots");
    x.save();
    x.translate(w / 2, h / 2);
    x.rotate(angle);
    for (let yy = -span / 2; yy < span / 2; yy += cell)
      for (let xx = -span / 2; xx < span / 2; xx += cell) {
        const q = at(
            w / 2 + (xx + cell / 2) * cs - (yy + cell / 2) * sn,
            h / 2 + (xx + cell / 2) * sn + (yy + cell / 2) * cs,
          ),
          v = clamp(
            (0.5 - luma(q[0], q[1], q[2])) * contrast +
              0.5 +
              n("ht-spread", 0) / 160,
            0,
            1,
          ),
          radius = cell * 0.54 * Math.sqrt(v),
          cx = xx + cell / 2,
          cy = yy + cell / 2;
        x.fillStyle = p.htColorMode === "color" ? hex(q[0], q[1], q[2]) : ink;
        x.strokeStyle = x.fillStyle;
        x.shadowColor = x.fillStyle;
        x.shadowBlur = ((100 - n("ht-sharpness", 70)) / 100) * cell * 0.18;
        if (texture === "dots")
          drawInkMark(x, String(p.htShape || "square"), cx, cy, radius);
        else {
          x.save();
          x.translate(cx, cy);
          const t = Math.max(0.15, cell * v * 0.55);
          x.lineWidth = t;
          if (texture === "checker") {
            x.fillRect(-cell / 2, -cell / 2, (cell / 2) * v, cell / 2);
            x.fillRect(0, 0, cell / 2, (cell / 2) * v);
          } else if (texture === "rings") drawInkMark(x, "ring", 0, 0, radius);
          else if (texture === "triangle")
            drawInkMark(x, "triangle", 0, 0, radius);
          else if (texture === "plus") drawInkMark(x, "plus", 0, 0, radius);
          else if (texture === "dash") drawInkMark(x, "dash", 0, 0, radius);
          else if (texture === "brick") {
            x.fillRect(-cell / 2, -cell / 2, cell * v, t);
            x.fillRect(
              ((Math.floor(yy / cell) % 2) * cell) / 2 - cell / 2,
              0,
              t,
              cell / 2,
            );
          } else {
            x.beginPath();
            if (["vertical", "grid"].includes(texture)) {
              x.moveTo(0, -cell / 2);
              x.lineTo(0, cell / 2);
            }
            if (["horizontal", "grid"].includes(texture)) {
              x.moveTo(-cell / 2, 0);
              x.lineTo(cell / 2, 0);
            }
            if (["diagonal", "crosshatch"].includes(texture)) {
              x.moveTo(-cell / 2, -cell / 2);
              x.lineTo(cell / 2, cell / 2);
            }
            if (texture === "crosshatch") {
              x.moveTo(-cell / 2, cell / 2);
              x.lineTo(cell / 2, -cell / 2);
            }
            x.stroke();
          }
          x.restore();
        }
      }
    x.restore();
  }
  if (id === "cmyk") {
    const cell = (3 + n("hcSize", 0.2) * 28) * scale * n("hcScale", 1),
      grid = n("hcGridNoise", 0.45),
      soft = n("hcSoftness", 0.4),
      grainMix = n("hcGrainMixer", 0.15),
      grainSize = n("hcGrainSize", 0.5),
      inks = ["C", "M", "Y", "K"],
      angles = [15, 75, 0, 45];
    if (cell < 2) x.drawImage(denseCmyk(input, p, cell), 0, 0);
    else {
      x.globalCompositeOperation = "multiply";
      for (let channel = 0; channel < 4; channel++) {
        const inkName = inks[channel],
          colour = String(
            p["hcInk" + inkName] ||
              ["#00b6d0", "#d62b75", "#f7d336", "#24232b"][channel],
          ),
          angle = (angles[channel] * Math.PI) / 180;
        x.fillStyle = colour;
        x.strokeStyle = colour;
        for (let yy = -cell; yy < h + cell; yy += cell)
          for (let xx = -cell; xx < w + cell; xx += cell) {
            const shift = Math.sin(yy / cell) * Math.sin(angle) * cell * 0.3,
              q = at(xx + cell / 2 + shift, yy + cell / 2),
              channels = q
                .slice(0, 3)
                .map((v) =>
                  clamp((v / 255 - 0.5) * n("hcContrast", 1.25) + 0.5, 0, 1),
                ),
              k = 1 - Math.max(...channels),
              density =
                channel === 3
                  ? k
                  : (1 - channels[channel] - k) / (1 - k + 0.0001),
              v = clamp(
                density +
                  n("hcGain" + inkName, 0) * 0.5 +
                  n("hcFlood" + inkName, 0),
                n("hcMinDot", 0) * 0.5,
                1,
              ),
              jitter = (rng() - 0.5) * grid * cell,
              r =
                cell *
                0.57 *
                Math.sqrt(v) *
                (1 +
                  (Math.sin((xx + yy) / (1 + grainSize * 20)) + 0.5 - rng()) *
                    grainMix *
                    0.3),
              cx = xx + cell / 2 + jitter + shift,
              cy = yy + cell / 2 + (rng() - 0.5) * grid * cell;
            x.shadowColor = colour;
            x.shadowBlur = soft * cell * 0.18;
            if (p.hcType === "ink") {
              x.beginPath();
              for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2,
                  rr = r * (0.75 + rng() * 0.5);
                i
                  ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
                  : x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
              }
              x.closePath();
              x.fill();
            } else
              drawInkMark(
                x,
                p.hcType === "sharp" ? "diamond" : "round",
                cx,
                cy,
                r,
              );
          }
      }
    }
    x.globalCompositeOperation = "source-over";
    x.shadowBlur = 0;
  }
  if (id === "risograph") {
    const cell = n("fontSize", 17) * scale,
      levels = n("riso-levels", 6) - 1,
      reg = (n("riso-reg", 35) * scale) / 10,
      angle = (n("riso-angle", 0) * Math.PI) / 180,
      chroma = n("riso-chroma", 200) / 100;
    x.globalCompositeOperation = "multiply";
    for (let layer = 0; layer < 2; layer++) {
      x.fillStyle = layer ? "#e46d59" : "#244f78";
      x.strokeStyle = x.fillStyle;
      for (let yy = 0; yy < h; yy += cell)
        for (let xx = 0; xx < w; xx += cell) {
          const q = at(xx + cell / 2, yy + cell / 2),
            lum = 1 - luma(q[0], q[1], q[2]),
            separation = (layer ? q[0] - q[2] : q[2] - q[0]) / 255,
            weight = clamp(lum + separation * chroma * 0.5, 0, 1),
            v = Math.round(weight * levels) / levels;
          x.save();
          x.translate(
            xx + cell / 2 + (layer ? reg : -reg),
            yy + cell / 2 + (layer ? -reg : reg),
          );
          x.rotate(angle + (layer ? Math.PI / 2 : 0));
          x.fillRect(
            -cell * 0.47,
            -cell * v * 0.32,
            cell * 0.94,
            cell * v * 0.64,
          );
          x.restore();
        }
    }
    x.globalCompositeOperation = "source-over";
  }
  if (id === "crosshatch") {
    const cell = (2 + n("hatch-scale", 3) * 0.35) * scale,
      weight = n("hatch-weight", 1) * scale,
      dark = n("hatch-dark", 50) / 100,
      angle = (n("hatch-angle", 0) * Math.PI) / 180;
    x.lineWidth = weight;
    x.lineCap = "round";
    for (let yy = 0; yy < h; yy += cell)
      for (let xx = 0; xx < w; xx += cell) {
        const q = at(xx + cell / 2, yy + cell / 2),
          v = clamp((1 - luma(q[0], q[1], q[2])) * (0.3 + dark * 1.7), 0, 1);
        for (let layer = 0; layer < 4; layer++) {
          if (v < (layer + 1) / 5) continue;
          if(p.hatchPalette==='custom'&&processing?.palette)x.strokeStyle=processing.palette.colors[1+layer%(processing.palette.colors.length-1)];
          const a = angle + (layer * Math.PI) / 4,
            dx = Math.cos(a) * cell * 0.65,
            dy = Math.sin(a) * cell * 0.65;
          x.beginPath();
          x.moveTo(xx + cell / 2 - dx, yy + cell / 2 - dy);
          x.lineTo(xx + cell / 2 + dx, yy + cell / 2 + dy);
          x.stroke();
        }
      }
  }
  if (id === "engraving") {
    const spacing = n("en-spacing", 20) * scale,
      wave = n("en-wave", 71) / 100,
      relief = n("en-relief", 32) / 100,
      contrast = 1 + n("en-contrast", 30) / 35;
    x.lineCap = "round";
    for (let yy = -spacing; yy < h + spacing; yy += spacing)
      for (let xx = 0; xx < w; xx += 2 * scale) {
        const q = at(xx, yy),
          v = clamp((0.5 - luma(q[0], q[1], q[2])) * contrast + 0.5, 0, 1);
        if (v < 0.02) continue;
        x.lineWidth = Math.max(0.2, spacing * v * 0.72);
        const y =
            yy +
            Math.sin(xx / (spacing * 1.7)) * spacing * wave * 0.7 +
            v * spacing * relief * 0.5,
          ny =
            yy +
            Math.sin((xx + 2 * scale) / (spacing * 1.7)) *
              spacing *
              wave *
              0.7 +
            v * spacing * relief * 0.5;
        x.beginPath();
        x.moveTo(xx, y);
        x.lineTo(xx + 2 * scale, ny);
        x.stroke();
      }
  }
  let out = sourceAlpha(c, input);
  if (id === "cmyk" && n("hcGrainOverlay", 0.1)) {
    const amount = n("hcGrainOverlay", 0.1) * 38;
    out = pixelMap(out, (r, g, b) => {
      const v = (rng() - 0.5) * amount;
      return [r + v, g + v, b + v];
    });
  }
  return out;
}
