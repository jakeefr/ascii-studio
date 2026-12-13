import { describe, it, expect } from "vitest";
import {
  createProject,
  applyCommands,
  validateGraph,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
describe("project transactions", () => {
  it("changes blend modes and clears a replaced primary video", () => {
    const p = createProject("old-video");
    p.primaryVideoId = "old-video";
    const next = applyCommands(
      p,
      [
        { type: "set-source", assetId: "new-image" },
        {
          type: "add-node",
          node: {
            id: "blend",
            type: "blend",
            mode: "over",
            params: {},
            enabled: true,
            position: { x: 0, y: 0 },
          },
        },
        { type: "set-blend", nodeId: "blend", mode: "screen" },
      ],
      0,
    );
    expect(next.primaryVideoId).toBeUndefined();
    expect(next.nodes.find((n) => n.id === "blend")!.mode).toBe("screen");
  });
  it("creates a source-style-output chain and preserves the source through style changes", () => {
    const p = createProject("asset-original");
    const next = applyCommands(
      p,
      [{ type: "set-style", mode: "cyanotype" }],
      0,
    );
    expect(next.revision).toBe(1);
    expect(next.nodes.find((n: any) => n.type === "source")!.assetId).toBe(
      "asset-original",
    );
    expect(p.revision).toBe(0);
    expect(next.nodes.find((n: any) => n.type === "style")!.mode).toBe(
      "cyanotype",
    );
  });
  it("rejects stale edits and rolls back invalid batches", () => {
    const p = createProject("a");
    expect(() =>
      applyCommands(p, [{ type: "rename", name: "changed" }], 4),
    ).toThrow(/revision/i);
    expect(() =>
      applyCommands(
        p,
        [
          { type: "rename", name: "changed" },
          { type: "set-param", nodeId: "style", key: "cell", value: -5 },
        ],
        0,
      ),
    ).toThrow();
    expect(p.name).not.toBe("changed");
    expect(p.revision).toBe(0);
  });
  it("rejects cycles and rejects rendering a disconnected output", () => {
    const p = createProject("a");
    expect(() =>
      applyCommands(
        p,
        [{ type: "connect", source: "output", target: "style" }],
        0,
      ),
    ).toThrow();
    const disconnected = applyCommands(
      p,
      [{ type: "disconnect", edgeId: "style-output" }],
      0,
    );
    expect(() => validateGraph(disconnected, true)).toThrow(/input|connect/i);
  });
  it("round trips Unicode recipes without carrying original asset IDs", () => {
    const p = applyCommands(
      createProject("private-original"),
      [{ type: "set-param", nodeId: "style", key: "chars", value: "猫░▓█" }],
      0,
    );
    const decoded = decodeRecipe(encodeRecipe(p));
    expect(JSON.stringify(decoded)).toContain("猫░▓█");
    expect(JSON.stringify(decoded)).not.toContain("private-original");
  });
});
