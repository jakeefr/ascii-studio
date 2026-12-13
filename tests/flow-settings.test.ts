import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { baseText } from "../src/shared/model.js";
import { renderProject } from "../src/engine/render.js";
function source() {
  const c = createCanvas(80, 60),
    x = c.getContext("2d");
  x.fillStyle = "#304d49";
  x.fillRect(0, 0, 80, 60);
  return c;
}
function branched() {
  const p = createProject("attached");
  return applyCommands(
    p,
    [
      {
        type: "add-node",
        node: {
          id: "text-a",
          type: "text",
          enabled: true,
          params: {},
          position: { x: 300, y: 0 },
        },
      },
      {
        type: "add-node",
        node: {
          id: "text-b",
          type: "text",
          enabled: true,
          params: {},
          position: { x: 300, y: 600 },
        },
      },
      {
        type: "add-node",
        node: {
          id: "out-b",
          type: "output",
          enabled: true,
          params: {},
          position: { x: 700, y: 600 },
        },
      },
      { type: "connect", source: "source", target: "text-a" },
      { type: "connect", source: "source", target: "text-b" },
      { type: "connect", source: "text-a", target: "output" },
      { type: "connect", source: "text-b", target: "out-b" },
      {
        type: "set-node-text",
        nodeId: "text-a",
        text: {
          ...baseText,
          enabled: true,
          content: "Branch A",
          size: 14,
          x: 50,
          y: 50,
        },
      },
      {
        type: "set-node-text",
        nodeId: "text-b",
        text: {
          ...baseText,
          enabled: true,
          content: "Branch B",
          size: 14,
          x: 50,
          y: 50,
        },
      },
      {
        type: "set-output-settings",
        nodeId: "output",
        settings: { width: 240, height: 320 },
      },
      {
        type: "set-output-settings",
        nodeId: "out-b",
        settings: { width: 400, height: 200 },
      },
    ],
    0,
  );
}
it("keeps text and dimensions independent on two Flow branches", async () => {
  const p = branched(),
    resolve = async () => source(),
    a = await renderProject(p, resolve),
    b = await renderProject(p, resolve, { targetNode: "out-b" });
  expect([a.canvas.width, a.canvas.height]).toEqual([240, 320]);
  expect([b.canvas.width, b.canvas.height]).toEqual([400, 200]);
  const q = applyCommands(
    p,
    [
      {
        type: "set-node-text",
        nodeId: "text-a",
        text: { content: "Only A changes" },
      },
    ],
    p.revision,
  );
  expect(
    (await renderProject(q, resolve)).canvas.toBuffer("image/png"),
  ).not.toEqual(a.canvas.toBuffer("image/png"));
  expect(
    (await renderProject(q, resolve, { targetNode: "out-b" })).canvas.toBuffer(
      "image/png",
    ),
  ).toEqual(b.canvas.toBuffer("image/png"));
  const preview = await renderProject(q, resolve, { width: 120 });
  expect([preview.canvas.width, preview.canvas.height]).toEqual([120, 160]);
  const recipe = decodeRecipe(encodeRecipe(q));
  expect(recipe.nodes.find((n) => n.id === "out-b")?.output).toEqual({
    width: 400,
    height: 200,
  });
  expect(recipe.nodes.find((n) => n.id === "text-b")?.text?.content).toBe(
    "Branch B",
  );
});
it("rejects wrong-node commands and overflowing output settings transactionally", () => {
  const p = branched();
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-node-text", nodeId: "source", text: { content: "No" } }],
      p.revision,
    ),
  ).toThrow(/text node/i);
  expect(() =>
    applyCommands(
      p,
      [
        {
          type: "set-output-settings",
          nodeId: "text-a",
          settings: { width: 100, height: 100 },
        },
      ],
      p.revision,
    ),
  ).toThrow(/output node/i);
  expect(() =>
    applyCommands(
      p,
      [
        {
          type: "set-output-settings",
          nodeId: "output",
          settings: { width: 16385, height: 300 },
        },
      ],
      p.revision,
    ),
  ).toThrow();
  expect(p.nodes.find((n) => n.id === "output")?.output).toEqual({
    width: 240,
    height: 320,
  });
});
it("stretches the actual source across the complete output rectangle", async () => {
  let p = branched();
  p = applyCommands(
    p,
    [
      { type: "set-enabled", nodeId: "text-a", enabled: false },
      {
        type: "set-output-settings",
        nodeId: "output",
        settings: { fit: "stretch" },
      },
    ],
    p.revision,
  );
  const out = await renderProject(p, async () => source());
  expect(
    Array.from(out.canvas.getContext("2d").getImageData(0, 0, 1, 1).data),
  ).toEqual([48, 77, 73, 255]);
  expect(
    Array.from(out.canvas.getContext("2d").getImageData(239, 319, 1, 1).data),
  ).toEqual([48, 77, 73, 255]);
});
it("switches a source to a real gradient and clears stale media/depth bindings", () => {
  const p = branched();
  p.nodes.find((n) => n.id === "text-a")!.processing = {
    depth: {
      enabled: true,
      assetId: "map",
      sourceAssetId: "attached",
      sourceHash: "a".repeat(64),
      parallax: 20,
      speed: 1,
      fog: 0,
      falloff: 1,
    },
  };
  const q = applyCommands(
    p,
    [{ type: "set-source-gradient", nodeId: "source" }],
    p.revision,
  );
  expect(q.nodes.find((n) => n.id === "source")?.assetId).toBeUndefined();
  expect(q.nodes.find((n) => n.id === "source")?.mode).toBe("gradient");
  expect(
    q.nodes.find((n) => n.id === "text-a")?.processing?.depth?.enabled,
  ).toBe(false);
});
it("compares the source connected to the active output rather than the first media node", async () => {
  const p = createProject("old-source");
  const q = applyCommands(
    p,
    [
      {
        type: "add-node",
        node: {
          id: "second-source",
          type: "source",
          assetId: "new-source",
          enabled: true,
          params: {},
          position: { x: 0, y: 400 },
        },
      },
      { type: "connect", source: "second-source", target: "output" },
    ],
    0,
  );
  const resolver = async (id: string) => {
    const c = createCanvas(80, 60),
      x = c.getContext("2d");
    x.fillStyle = id === "new-source" ? "#f83e20" : "#00ff00";
    x.fillRect(0, 0, 80, 60);
    return c;
  };
  const result = await renderProject(q, resolver, {
    width: 80,
    height: 60,
    original: true,
  });
  expect(
    Array.from(result.canvas.getContext("2d").getImageData(40, 30, 1, 1).data),
  ).toEqual([248, 62, 32, 255]);
});
