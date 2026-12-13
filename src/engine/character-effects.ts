import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { drawGlyphs, type GlyphGrid } from "./glyphs.js";
import { canvas, copy, luma, rgb, random } from "./utils.js";
// Character finishing uses real retained cell identities. A raster input is
// explicitly sampled into a character grid first; it is never treated as text.
export function characterEffect(
  input: Canvas,
  id: string,
  p: Params,
  time: number,
  scale: number,
  retained?: GlyphGrid,
): Canvas {
  const grid =
    retained ||
    drawGlyphs(
      input,
      "characters",
      {
        cell: Number(p.cell ?? 11),
        chars: " .:-=+*#%@",
        colorMode: "source",
        backdrop: "transparent",
        coverage: 100,
        opacity: 100,
      },
      scale,
      time,
    ).grid!;
  const c = copy(input),
    x = c.getContext("2d"),
    amount = Number(p.amount ?? 60) / (id === "characterBloom" ? 100 : 1),
    radius = Number(p.radius ?? 3) * scale;
  if (!amount) return c;
  const mask = canvas(input.width, input.height),
    m = mask.getContext("2d");
  m.font = `${grid.fontSize}px "Geist Mono", "Segoe UI Symbol", monospace`;
  m.textBaseline = "top";
  if (id === "characterBloom") {
    grid.cells.forEach((cell, i) => {
      const color = rgb(cell.color);
      if (
        !cell.char.trim() ||
        cell.alpha <= 0 ||
        luma(...(color as [number, number, number])) <
          Number(p.threshold ?? 30) / 100
      )
        return;
      m.globalAlpha = cell.alpha;
      m.fillStyle = cell.color;
      m.fillText(
        cell.char,
        (i % grid.cols) * grid.cellWidth,
        Math.floor(i / grid.cols) * grid.cellHeight,
      );
    });
    x.globalCompositeOperation = "screen";
    x.globalAlpha = amount;
    x.filter = `blur(${radius}px)`;
    x.drawImage(mask, 0, 0);
  } else {
    m.globalCompositeOperation = "screen";
    grid.cells.forEach((cell, i) => {
      if (!cell.char.trim() || cell.alpha <= 0) return;
      const col = i % grid.cols,
        row = Math.floor(i / grid.cols),
        group = Math.max(1, Number(p.cell ?? 11) * scale),
        rng = random(
          Number(p.seed ?? 42) +
            Math.floor((col * grid.cellWidth) / group) * 7919 +
            Math.floor((row * grid.cellHeight) / group) * 104729,
        ),
        angle = rng() * Math.PI * 2,
        dx = Math.cos(angle) * amount * scale,
        dy = Math.sin(angle) * amount * scale,
        color = rgb(cell.color);
      m.globalAlpha = cell.alpha;
      for (let channel = 0; channel < 3; channel++) {
        const values = [0, 0, 0];
        values[channel] = color[channel];
        m.fillStyle = `rgb(${values.join(",")})`;
        m.fillText(
          cell.char,
          col * grid.cellWidth + dx * (channel - 1),
          row * grid.cellHeight + dy * (channel - 1),
        );
      }
    });
    x.globalCompositeOperation = "screen";
    x.drawImage(mask, 0, 0);
  }
  return c;
}
