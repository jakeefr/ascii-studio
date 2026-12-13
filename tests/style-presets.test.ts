import { it, expect } from "vitest";
import { styleById, validateParams } from "../src/shared/catalog.js";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
import { createCanvas } from "@napi-rs/canvas";
it.each(["crt", "thermal", "frosted", "fluted"])(
  "%s exposes actual presets as validated parameter batches",
  (id) => {
    const d = styleById(id);
    expect(d.presets?.length).toBeGreaterThan(5);
    for (const preset of d.presets!)
      expect(() =>
        validateParams(d, { renderVersion: "reference", ...preset.params }),
      ).not.toThrow();
  },
);
it("custom Gradient Map stops persist through recipes and actually map source luminance", async () => {
  let p = createProject("actual");
  p.width = 40;
  p.height = 20;
  p = applyCommands(
    p,
    [
      { type: "set-style", mode: "gradient" },
      { type: "set-param", nodeId: "style", key: "gmPalette", value: "custom" },
      { type: "set-param", nodeId: "style", key: "gm-contrast", value: 0 },
      {
        type: "set-processing",
        nodeId: "style",
        settings: {
          color: {
            stops: [
              { at: 0, color: "#ff0000" },
              { at: 1, color: "#0000ff" },
            ],
          },
        },
      },
    ],
    0,
  );
  const c = createCanvas(40, 20),
    x = c.getContext("2d");
  x.fillStyle = "#000000";
  x.fillRect(0, 0, 20, 20);
  x.fillStyle = "#ffffff";
  x.fillRect(20, 0, 20, 20);
  const result = await renderProject(p, async () => c),
    q = result.canvas.getContext("2d");
  expect(Array.from(q.getImageData(5, 10, 1, 1).data)).toEqual([
    255, 0, 0, 255,
  ]);
  expect(Array.from(q.getImageData(30, 10, 1, 1).data)).toEqual([
    0, 0, 255, 255,
  ]);
  expect(
    decodeRecipe(encodeRecipe(p)).nodes.find((n) => n.id === "style")
      ?.processing?.color?.stops,
  ).toEqual(p.nodes[1].processing?.color?.stops);
});
