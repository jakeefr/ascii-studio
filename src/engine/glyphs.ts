import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { edgeGlyphs } from "./edge-glyphs.js";
import { glyphMotion } from "./glyph-motion.js";
import type { Project } from "../shared/model.js";
import { canvas, clamp, luma, hex, paletteAt, random } from "./utils.js";
import { GLYPH_PRESETS } from "../shared/glyph-presets.js";
import type { GlyphExportOptions } from "../shared/glyph-export.js";
export type GlyphCell = { char: string; color: string; alpha: number };
export type GlyphGrid = {
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  fontSize: number;
  background: string;
  cells: GlyphCell[];
};
export const glyphFont = (size: number) =>
  size + 'px "Geist Mono", "Segoe UI Symbol", monospace';
export function glyphParams(mode: string, p: Params) {
  const reference = p.renderVersion === "reference";
  if (reference)
    p = {
      ...p,
      cell: p.fontSize,
      chars:
        mode === "characters"
          ? p.charPreset === "custom"
            ? p.customChars
            : GLYPH_PRESETS[String(p.charPreset)] || GLYPH_PRESETS.standard
          : p.chars,
      opacity: p.charOpacity,
      shadow: p.hideShadows,
      invert: p.invertToggle,
    };
  return p;
}
export function drawGlyphs(
  input: Canvas,
  mode: string,
  p: Params,
  scale: number,
  time = 0,
  loop?: Project["animation"],
): { canvas: Canvas; grid?: GlyphGrid } {
  const reference = p.renderVersion === "reference";
  p = glyphParams(mode, p);
  const w = input.width,
    h = input.height,
    cellH = Math.max(3, Number(p.cell ?? 9) * scale),
    cellW = cellH * 0.62,
    cols = Math.ceil(w / cellW),
    rows = Math.ceil(h / cellH);
  if (cols * rows > 2e6)
    throw new Error("The glyph grid is too large. Increase the cell size.");
  const c = canvas(w, h),
    x = c.getContext("2d"),
    data = input.getContext("2d").getImageData(0, 0, w, h).data;
  if (p.backdrop === "original") x.drawImage(input, 0, 0);
  else if (p.backdrop !== "transparent") {
    x.fillStyle = String(p.background || "#080b0b");
    x.fillRect(0, 0, w, h);
  }
  const grid: GlyphGrid = {
    cols,
    rows,
    cellWidth: cellW,
    cellHeight: cellH,
    fontSize: cellH,
    background:
      p.backdrop === "transparent"
        ? "transparent"
        : String(p.background || "#080b0b"),
    cells: [],
  };
  const chars = [...String(p.chars || " .:-=+*#%@")];
  const edge =
    mode === "characters" && p.edgeToggle
      ? edgeGlyphs(data, w, h, cellH, p)
      : undefined;
  const motion = loop && glyphMotion(loop, time, w / h);
  const rng = random(
    Number(p.seed ?? 42) + (motion ? 0 : Math.floor(time * 12)),
  );
  x.font = glyphFont(cellH);
  x.textBaseline = "top";
  const at = (sx: number, sy: number) => {
    const i =
      (clamp(Math.floor(sy), 0, h - 1) * w + Math.min(w - 1, Math.floor(sx))) *
      4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const cx = (col + 0.5) * cellW,
        cy = (row + 0.5) * cellH;
      const sample = motion?.(cx / w, cy / h, col);
      const shift = (sample?.offset ?? 0) * h;
      const [r, g, b, a] = at(cx, cy + shift);
      let v = luma(r, g, b);
      if (p.invert) v = 1 - v;
      if (sample) v = clamp(v + sample.tone, 0, 1);
      let char =
        chars[
          Math.min(chars.length - 1, Math.floor(v * (chars.length - 0.001)))
        ];
      if (
        ((!reference && mode === "mixed") ||
          (reference && p.randomCharsToggle)) &&
        v > 0.1
      )
        char = chars[Math.floor(rng() * chars.length)];
      if (mode === "braille") {
        let bits = 0;
        const dots = [
          [0, 0, 1],
          [0, 1, 2],
          [0, 2, 4],
          [1, 0, 8],
          [1, 1, 16],
          [1, 2, 32],
          [0, 3, 64],
          [1, 3, 128],
        ];
        for (const [dx, dy, bit] of dots) {
          const q = at(
            col * cellW + ((dx + 0.5) * cellW) / 2,
            row * cellH + ((dy + 0.5) * cellH) / 4 + shift,
          );
          if (
            (p.invert ? 1 - luma(q[0], q[1], q[2]) : luma(q[0], q[1], q[2])) >
            0.4 - (sample?.tone ?? 0)
          )
            bits |= bit;
        }
        char = String.fromCodePoint(0x2800 + bits);
      }
      const contour = edge?.(cx, cy + shift);
      if (contour) char = contour;
      if (
        (!contour && v < Number(p.shadow ?? 0) / 100) ||
        a < 16 ||
        rng() > Number(p.coverage ?? 100) / 100
      )
        char = " ";
      const color =
        p.colorMode === "mono"
          ? String(p.foreground)
          : p.colorMode === "palette"
            ? paletteAt("mint", v)
            : hex(r, g, b);
      const alpha =
        ((Number(p.opacity ?? 100) / 100) * a * (sample?.opacity ?? 1)) / 255;
      grid.cells.push({ char, color, alpha });
      if (char === " " || !alpha) continue;
      x.globalAlpha = alpha;
      x.fillStyle = color;
      x.fillText(char, col * cellW, row * cellH);
    }
  x.globalAlpha = 1;
  if (reference && p.dotGridToggle) {
    x.fillStyle = String(p.foreground || "#b6f5d2");
    x.globalAlpha = 0.28;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        if (at(col * cellW, row * cellH)[3] < 16) continue;
        x.beginPath();
        x.arc(
          col * cellW,
          row * cellH,
          Math.max(0.4, scale * 0.6),
          0,
          Math.PI * 2,
        );
        x.fill();
      }
    x.globalAlpha = 1;
  }
  if (reference && p.blendMode !== "source-over") {
    const composite = canvas(w, h),
      ctx = composite.getContext("2d");
    ctx.drawImage(input, 0, 0);
    ctx.globalCompositeOperation = p.blendMode as any;
    ctx.drawImage(c, 0, 0);
    return { canvas: composite };
  }
  if (reference && p.dotGridToggle) return { canvas: c };
  return { canvas: c, grid };
}
const escape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
export function exportGlyphs(
  grid: GlyphGrid,
  format: string,
  meta: Record<string, unknown>,
  options: GlyphExportOptions = {},
): string {
  grid = {
    ...grid,
    background:
      options.background === "transparent"
        ? "transparent"
        : options.background === "solid"
          ? options.backgroundColor || "#ffffff"
          : grid.background,
    cells: grid.cells.map((c) => ({
      ...c,
      color:
        options.colorMode === "mono"
          ? options.foreground || "#ffffff"
          : c.color,
    })),
  };
  const lines = Array.from({ length: grid.rows }, (_, row) =>
    grid.cells
      .slice(row * grid.cols, (row + 1) * grid.cols)
      .map((c) => c.char)
      .join(""),
  );
  if (options.trimTrailingSpaces)
    for (let i = 0; i < lines.length; i++)
      lines[i] = lines[i].replace(/ +$/g, "");
  if (format === "txt") return lines.join("\n");
  if (format === "md") return "```text\n" + lines.join("\n") + "\n```\n";
  if (format === "json")
    return JSON.stringify(
      { format: "ascii-studio/glyph-grid", version: 1, ...meta, ...grid },
      null,
      2,
    );
  if (format === "html")
    return (
      '<!doctype html><html lang="en"><meta charset="utf-8"><title>ASCII Studio character export</title><style>body{margin:0;background:' +
      grid.background +
      "}pre{margin:0;font:" +
      grid.fontSize +
      "px/" +
      grid.cellHeight +
      `px monospace;letter-spacing:0;white-space:pre}pre span{${options.layout === "lines" ? "display:inline" : `display:inline-block;vertical-align:top;width:${grid.cellWidth}px;height:${grid.cellHeight}px;line-height:${grid.cellHeight}px;overflow:hidden`}}</style><pre>` +
      Array.from({ length: grid.rows }, (_, row) =>
        grid.cells
          .slice(row * grid.cols, (row + 1) * grid.cols)
          .map(
            (c) =>
              `<span style="color:${c.color};opacity:${c.alpha}">${escape(c.char)}</span>`,
          )
          .join(""),
      ).join("\n") +
      "</pre></html>"
    );
  if (format === "svg")
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${grid.cols * grid.cellWidth}" height="${grid.rows * grid.cellHeight}" viewBox="0 0 ${grid.cols * grid.cellWidth} ${grid.rows * grid.cellHeight}"><rect width="100%" height="100%" fill="${grid.background === "transparent" ? "none" : grid.background}"/><g font-family="monospace" font-size="${grid.fontSize}" dominant-baseline="text-before-edge">` +
      grid.cells
        .map(
          (c, i) =>
            `<text x="${(i % grid.cols) * grid.cellWidth}" y="${Math.floor(i / grid.cols) * grid.cellHeight}" fill="${c.color}" opacity="${c.alpha}">${escape(c.char)}</text>`,
        )
        .join("") +
      "</g></svg>"
    );
  throw new Error("Unsupported character format");
}
