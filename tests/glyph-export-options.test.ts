import { it, expect } from "vitest";
import { exportGlyphs, type GlyphGrid } from "../src/engine/glyphs.js";
const grid: GlyphGrid = {
  cols: 2,
  rows: 1,
  cellWidth: 8,
  cellHeight: 12,
  fontSize: 12,
  background: "#000000",
  cells: [
    { char: "猫", color: "#ff0000", alpha: 0.8 },
    { char: " ", color: "#00ff00", alpha: 1 },
  ],
};
it("applies monochrome ink and transparent background without mutating retained cells", () => {
  const text = exportGlyphs(
    grid,
    "html",
    {},
    { colorMode: "mono", foreground: "#123456", background: "transparent" },
  );
  expect(text).toContain("background:transparent");
  expect(text).toContain("color:#123456");
  expect(text).not.toContain("color:#ff0000");
  expect(grid.cells[0].color).toBe("#ff0000");
  expect(grid.background).toBe("#000000");
});
it("supports fixed-cell and preformatted HTML layouts and trimmed plain text", () => {
  const fixed = exportGlyphs(grid, "html", {}, { layout: "cells" }),
    lines = exportGlyphs(grid, "html", {}, { layout: "lines" });
  expect(fixed).toContain("display:inline-block");
  expect(lines).not.toContain("display:inline-block");
  expect(lines).toContain("display:inline");
  expect(exportGlyphs(grid, "txt", {}, { trimTrailingSpaces: true })).toBe(
    "猫",
  );
  expect(exportGlyphs(grid, "txt", {})).toBe("猫 ");
});
it("applies selected paper and ink to structured JSON and SVG", () => {
  const options = {
      colorMode: "mono" as const,
      foreground: "#ff9900",
      background: "solid" as const,
      backgroundColor: "#f5eedc",
    },
    json = JSON.parse(exportGlyphs(grid, "json", {}, options));
  expect(json.background).toBe("#f5eedc");
  expect(json.cells.every((c: any) => c.color === "#ff9900")).toBe(true);
  expect(exportGlyphs(grid, "svg", {}, options)).toContain('fill="#f5eedc"');
});
