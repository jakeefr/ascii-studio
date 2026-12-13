import { it, expect } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import {
  createProject,
  applyCommands,
  decodeRecipe,
  encodeRecipe,
} from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
function source() {
  const c = createCanvas(80, 60),
    x = c.getContext("2d");
  x.fillStyle = "#ff0000";
  x.fillRect(0, 0, 40, 60);
  x.fillStyle = "#00ff00";
  x.fillRect(40, 0, 40, 60);
  return c;
}
function base() {
  const p = createProject("actual-source");
  p.width = 80;
  p.height = 60;
  return p;
}
const node = (id: string, type: string, extra = {}) => ({
  id,
  type,
  params: {},
  enabled: true,
  position: { x: 300, y: 150 },
  ...extra,
});
const pixel = (c: Canvas, x: number, y: number) =>
  Array.from(c.getContext("2d").getImageData(x, y, 1, 1).data);
it("connects dedicated Color and Blur processors, applies their settings and bypasses them independently", async () => {
  let p = applyCommands(
    base(),
    [
      {
        type: "add-node",
        node: node("colour", "color", {
          processing: { color: { saturation: 0 } },
        }),
      },
      {
        type: "add-node",
        node: node("soften", "blur", {
          processing: { blur: { type: "gaussian", radius: 5 } },
        }),
      },
      { type: "connect", source: "source", target: "colour" },
      { type: "connect", source: "colour", target: "soften" },
      { type: "connect", source: "soften", target: "output" },
    ],
    0,
  );
  const out = await renderProject(p, async () => source());
  const mid = pixel(out.canvas, 39, 30),
    red = pixel(out.canvas, 10, 30);
  expect(red[0]).toBe(red[1]);
  expect(red[1]).toBe(red[2]);
  p = applyCommands(
    p,
    [{ type: "set-enabled", nodeId: "soften", enabled: false }],
    p.revision,
  );
  const hard = await renderProject(p, async () => source());
  expect(pixel(hard.canvas, 39, 30)).not.toEqual(mid);
  p = applyCommands(
    p,
    [{ type: "set-enabled", nodeId: "colour", enabled: false }],
    p.revision,
  );
  expect(
    pixel((await renderProject(p, async () => source())).canvas, 10, 30),
  ).toEqual([255, 0, 0, 255]);
});
it("renders a real shape generator without requiring source input and retains typed geometry in recipes", async () => {
  const p = applyCommands(
    base(),
    [
      { type: "add-node", node: node("form", "shape") },
      {
        type: "set-shape",
        nodeId: "form",
        shape: {
          kind: "rectangle",
          x: 0.5,
          y: 0.5,
          width: 0.4,
          height: 0.4,
          fill: "#ff00cc",
          strokeWidth: 0,
        },
      },
      { type: "connect", source: "form", target: "output" },
    ],
    0,
  );
  const out = await renderProject(p, async () => {
    throw new Error("Unconnected media should not be read");
  });
  expect(pixel(out.canvas, 40, 30)).toEqual([255, 0, 204, 255]);
  expect(pixel(out.canvas, 0, 0)[3]).toBe(0);
  expect(
    decodeRecipe(encodeRecipe(p)).nodes.find((n) => n.id === "form")?.shape,
  ).toMatchObject({ kind: "rectangle", fill: "#ff00cc", width: 0.4 });
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-shape", nodeId: "source", shape: { fill: "#ffffff" } }],
      p.revision,
    ),
  ).toThrow(/shape node/i);
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-shape", nodeId: "form", shape: { width: 3 } }],
      p.revision,
    ),
  ).toThrow();
});
it("overlays six different editable shape kinds on an optional image input without replacing its pixels", async () => {
  const hashes = [];
  for (const kind of [
    "rectangle",
    "ellipse",
    "triangle",
    "star",
    "polygon",
    "line",
  ]) {
    const p = applyCommands(
      base(),
      [
        { type: "add-node", node: node("form", "shape") },
        {
          type: "set-shape",
          nodeId: "form",
          shape: { kind, fill: "#ff00cc", stroke: "#ffffff", strokeWidth: 2 },
        },
        { type: "connect", source: "source", target: "form" },
        { type: "connect", source: "form", target: "output" },
      ],
      0,
    );
    const out = await renderProject(p, async () => source());
    expect(pixel(out.canvas, 0, 0)).toEqual([255, 0, 0, 255]);
    hashes.push(out.canvas.toBuffer("image/png").toString("base64"));
  }
  expect(new Set(hashes).size).toBe(6);
});
it.each([
  ["lighten", [200, 160, 220]],
  ["darken", [80, 60, 140]],
  ["overlay", [125, 110, 223]],
] as const)(
  "composites two actual inputs with the observed %s blend mode",
  async (mode, expected) => {
    const p = applyCommands(
      base(),
      [
        {
          type: "add-node",
          node: node("second", "source", { assetId: "second-image" }),
        },
        {
          type: "add-node",
          node: node("mix", "blend", { mode, params: { opacity: 100 } }),
        },
        { type: "connect", source: "source", target: "mix", port: "a" },
        { type: "connect", source: "second", target: "mix", port: "b" },
        { type: "connect", source: "mix", target: "output" },
      ],
      0,
    );
    const out = await renderProject(p, async (id) => {
      const c = createCanvas(80, 60),
        x = c.getContext("2d");
      x.fillStyle = id === "actual-source" ? "#50a0dc" : "#c83c8c";
      x.fillRect(0, 0, 80, 60);
      return c;
    });
    pixel(out.canvas, 40, 30)
      .slice(0, 3)
      .forEach((value, i) =>
        expect(Math.abs(value - expected[i])).toBeLessThanOrEqual(1),
      );
  },
);
