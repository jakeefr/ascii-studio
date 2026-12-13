import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
const manual = {
  regions: [{ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }],
  strokes: [
    {
      points: [
        { x: 0.35, y: 0.5 },
        { x: 0.7, y: 0.5 },
      ],
      radius: 0.15,
      strength: 1,
    },
  ],
};
it("validates and preserves source-relative manual geometry through commands and recipes", () => {
  const p = applyCommands(
    createProject("original"),
    [{ type: "set-manual", nodeId: "style", manual }] as any,
    0,
  );
  expect((p.nodes[1] as any).manual).toEqual(manual);
  expect((decodeRecipe(encodeRecipe(p)).nodes[1] as any).manual).toEqual(
    manual,
  );
  expect(p.nodes[0].assetId).toBe("original");
  expect(() =>
    applyCommands(
      p,
      [
        {
          type: "set-manual",
          nodeId: "style",
          manual: { ...manual, regions: [{ x: 0.8, y: 0, w: 0.5, h: 0.2 }] },
        },
      ] as any,
      1,
    ),
  ).toThrow();
});
it.each(["specimen", "forensics", "smudge"])(
  "%s consumes actual manual marks and leaves remote source pixels intact",
  async (mode) => {
    const c = createCanvas(100, 100),
      x = c.getContext("2d"),
      g = x.createLinearGradient(0, 0, 100, 100);
    g.addColorStop(0, "#134563");
    g.addColorStop(1, "#ebc889");
    x.fillStyle = g;
    x.fillRect(0, 0, 100, 100);
    let p = applyCommands(
      createProject("original"),
      [
        { type: "set-style", mode },
        { type: "set-output", width: 100, height: 100 },
      ] as any,
      0,
    );
    if (mode === "specimen" || mode === "forensics")
      p = applyCommands(
        p,
        [
          {
            type: "set-param",
            nodeId: "style",
            key:
              mode === "specimen"
                ? "specimenManualToggle"
                : "forensicsManualToggle",
            value: true,
          },
        ],
        1,
      );
    const plain = await renderProject(p, async () => c);
    p = applyCommands(
      p,
      [{ type: "set-manual", nodeId: "style", manual }] as any,
      p.revision,
    );
    const edited = await renderProject(p, async () => c);
    expect(edited.canvas.toBuffer("image/png")).not.toEqual(
      plain.canvas.toBuffer("image/png"),
    );
    if (mode === "smudge")
      expect(
        Array.from(
          edited.canvas.getContext("2d").getImageData(0, 0, 1, 1).data,
        ),
      ).toEqual(Array.from(c.getContext("2d").getImageData(0, 0, 1, 1).data));
  },
);
