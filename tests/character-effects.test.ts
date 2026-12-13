import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { applyEffect } from "../src/engine/effects.js";
import type { GlyphGrid } from "../src/engine/glyphs.js";
const grid = (char: string): GlyphGrid => ({
  cols: 1,
  rows: 1,
  cellWidth: 40,
  cellHeight: 48,
  fontSize: 42,
  background: "transparent",
  cells: [{ char, color: "#ffffff", alpha: 1 }],
});
it.each(["characterBloom", "characterChromatic"])(
  "%s uses actual retained Unicode glyphs, rather than raster block positions",
  (id) => {
    const c = createCanvas(100, 80);
    const render = (char: string) =>
      (applyEffect as any)(
        c,
        id,
        { amount: 80, radius: 3, threshold: 10, cell: 11, seed: 42 },
        0,
        1,
        grid(char),
      ).toBuffer("image/png");
    expect(render("A")).not.toEqual(render("B"));
    expect(render("A")).not.toEqual(render(" "));
  },
);
it("character bloom selects bright actual glyphs and respects their alpha", () => {
  const c = createCanvas(100, 80),
    g = grid("A");
  g.cells[0].alpha = 0;
  const out = (applyEffect as any)(
    c,
    "characterBloom",
    { amount: 100, radius: 3, threshold: 10 },
    0,
    1,
    g,
  );
  expect(out.toBuffer("image/png")).toEqual(c.toBuffer("image/png"));
});
