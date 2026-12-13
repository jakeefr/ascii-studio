import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { createProject, applyCommands } from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
it('allows an empty or gradient source to become an image without touching absent depth settings',()=>{const p=createProject();p.nodes[0].mode='gradient';p.nodes[0].params={color1:'#000000',color2:'#ffffff',angle:45};expect(()=>applyCommands(p,[{type:'set-source',nodeId:'source',assetId:'image'}],0)).not.toThrow();});
it("fits an estimated depth map into the same letterbox as its source", async () => {
  const source = createCanvas(80, 40),
    depth = createCanvas(80, 40),
    x = source.getContext("2d"),
    d = depth.getContext("2d"),
    g = d.createLinearGradient(0, 0, 0, 40);
  x.fillRect(0, 0, 80, 40);
  g.addColorStop(0, "#fff");
  g.addColorStop(1, "#000");
  d.fillStyle = g;
  d.fillRect(0, 0, 80, 40);
  const p = applyCommands(
    createProject("image"),
    [
      { type: "set-output", width: 80, height: 80 },
      { type: "set-style", mode: "posterize" },
      {
        type: "set-processing",
        nodeId: "style",
        settings: {
          depth: {
            enabled: true,
            assetId: "depth",
            parallax: 0,
            fog: 100,
            falloff: 0,
          },
        },
      },
    ],
    0,
  );
  const out = await renderProject(p, async (id) =>
    id === "depth" ? depth : source,
  );
  expect(
    out.canvas.getContext("2d").getImageData(40, 21, 1, 1).data[0],
  ).toBeLessThan(30);
});
it("invalidates bound depth only on the branch whose source changed", () => {
  const p = applyCommands(
    createProject("old"),
    [
      {
        type: "set-processing",
        nodeId: "style",
        settings: {
          depth: { enabled: true, assetId: "map", sourceAssetId: "old" },
        },
      },
      {
        type: "add-node",
        node: {
          id: "sourceB",
          type: "source",
          assetId: "old",
          params: {},
          enabled: true,
          position: { x: 0, y: 0 },
        },
      },
      {
        type: "add-node",
        node: {
          id: "styleB",
          type: "style",
          mode: "characters",
          params: {},
          enabled: true,
          position: { x: 100, y: 0 },
          processing: {
            depth: { enabled: true, assetId: "map", sourceAssetId: "old" },
          },
        },
      },
      { type: "connect", source: "sourceB", target: "styleB", port: "a" },
      { type: "set-source", nodeId: "source", assetId: "new" },
    ] as any,
    0,
  );
  expect(
    p.nodes.find((n) => n.id === "style")!.processing!.depth!.enabled,
  ).toBe(false);
  expect(
    p.nodes.find((n) => n.id === "styleB")!.processing!.depth!.enabled,
  ).toBe(true);
});
