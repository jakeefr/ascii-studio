import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { applyStyle } from "../src/engine/styles.js";
import { exportGlyphs } from "../src/engine/glyphs.js";
import {
  controlIsVisible,
  styleById,
  validateParams,
  type Params,
} from "../src/shared/catalog.js";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";

for (const style of ["characters", "asciiStudio"]) {
  describe(style + " edge characters", () => {
    const definition = styleById(style);
    const fontSize = 18,
      cw = fontSize * (style === "characters" ? 0.62 : 0.65);
    const render = (
      contrast: (x: number, y: number) => number,
      options: Params = {},
    ) => {
      const canvas = createCanvas(120, 90);
      const ctx = canvas.getContext("2d");
      const data = ctx.createImageData(canvas.width, canvas.height);
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          const n = contrast(x + 0.5 - cw * 4.5, y + 0.5 - 45);
          data.data.set([n, n, n, 255], (y * canvas.width + x) * 4);
        }
      ctx.putImageData(data, 0, 0);
      const params = validateParams(definition, {
        fontSize,
        edgeToggle: true,
        ...(style === "characters"
          ? { charPreset: "binary" }
          : { asciiStudioCharPreset: "binary" }),
        ...options,
      });
      const grid = applyStyle(canvas, style, params).grid!;
      return { grid, center: grid.cells[2 * grid.cols + 4].char };
    };
    it.each([
      ["|", 1, 0, 0],
      ["-", 0, 1, 0],
      ["/", 1, 1, 0],
      ["\\", 1, -1, 0],
      ["_", 0, 1, 6],
    ] as const)(
      "tracks %s for both contrast polarities and exports the contour",
      (expected, dx, dy, offset) => {
        for (const polarity of [1, -1]) {
          const { grid, center } = render((x, y) =>
            (dx * x + dy * y - offset) * polarity > 0 ? 255 : 0,
          );
          expect(center).toBe(expected);
          const json = JSON.parse(exportGlyphs(grid, "json", {}));
          expect(json.cells[2 * grid.cols + 4].char).toBe(expected);
        }
      },
    );
    it("keeps the original ramp on flat and low-contrast pixels and supports a custom set", () => {
      const faint = (x: number) => (x > 0 ? 140 : 110);
      expect(render(faint).grid).toEqual(
        render(faint, { edgeToggle: false }).grid,
      );
      expect(render(faint, { edgeThreshold: 5, edgeSet: "ABCD" }).center).toBe(
        "A",
      );
      expect(render(() => 211, { edgeThreshold: 0 }).grid).toEqual(
        render(() => 211, { edgeToggle: false }).grid,
      );
      expect(
        render((_, y) => (y > 6 ? 240 : 12), { edgeSet: "ABCD" }).center,
      ).toBe("C");
      expect(
        render((_, y) => (y > 6 ? 240 : 12), { edgeSet: "ABCDE" }).center,
      ).toBe("E");
      expect(render((x) => (x > 8 ? 255 : 0), { edgeWidth: 2 }).center).toBe(
        "|",
      );
      expect(
        render((x) => (x > 8 ? 255 : 0), { edgeWidth: 1 }).center,
      ).not.toBe("|");
    });
    it("validates the controls, hides them for shapes, and round trips settings in recipes", () => {
      expect(definition.defaults.edgeToggle).toBe(false);
      const control = definition.controls.find((c) => c.key === "edgeSet")!;
      expect(controlIsVisible(control, definition.defaults)).toBe(false);
      expect(
        controlIsVisible(control, { ...definition.defaults, edgeToggle: true }),
      ).toBe(true);
      expect(
        controlIsVisible(control, {
          ...definition.defaults,
          edgeToggle: true,
          asciiGlyphKind: "shapes",
        }),
      ).toBe(false);
      expect(() => validateParams(definition, { edgeSet: "abc" })).toThrow();
      expect(() =>
        validateParams(definition, { edgeThreshold: 101 }),
      ).toThrow();
      const p = applyCommands(
        createProject("input"),
        [
          { type: "set-style", mode: style },
          {
            type: "set-param",
            nodeId: "style",
            key: "edgeToggle",
            value: true,
          },
          {
            type: "set-param",
            nodeId: "style",
            key: "edgeSet",
            value: "ABCDE",
          },
        ],
        0,
      );
      expect(decodeRecipe(encodeRecipe(p)).nodes[1].params).toMatchObject({
        edgeToggle: true,
        edgeSet: "ABCDE",
      });
    });
  });
}
