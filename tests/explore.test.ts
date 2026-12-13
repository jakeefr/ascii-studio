import { it, expect } from "vitest";
import { createProject, applyCommands } from "../src/shared/project.js";
import { STYLES } from "../src/shared/catalog.js";
import { hasPreviewInput } from "../src/shared/source.js";
import type { Project, PublicAsset } from "../src/shared/model.js";
import { exploreCommands, type ExploreAction } from "../src/shared/explore.js";

const assets = [
  { id: "original" },
  { id: "next" },
  { id: "reference", role: "reference" },
  { id: "clip", kind: "video" },
  { id: "render", renderedSource: true },
  { id: "generated", derivations: [{ task: "generate" }] },
].map((a) => ({ kind: "image", role: "source", ...a })) as PublicAsset[];
function change(p: Project, action: ExploreAction) {
  return applyCommands(
    p,
    exploreCommands(p, action, assets, STYLES),
    p.revision,
  );
}
it("cycles looks and keeps shuffle and inspire limited to original photos", () => {
  const p = applyCommands(
    createProject("original"),
    [
      {
        type: "set-processing-field",
        nodeId: "style",
        group: "color",
        key: "preset",
        value: "warm",
      },
      {
        type: "set-processing-field",
        nodeId: "style",
        group: "color",
        key: "tintOpacity",
        value: 10,
      },
    ],
    0,
  );
  const shuffled = change(p, "Shuffle");
  expect(shuffled.nodes[0].assetId).toBe("next");
  expect(shuffled.nodes.slice(1)).toEqual(p.nodes.slice(1));
  const styled = change(p, "Restyle");
  expect(styled.nodes[0]).toEqual(p.nodes[0]);
  expect(styled.nodes[1].mode).toBe(STYLES[1].id);
  const inspired = change(p, "Inspire");
  expect(inspired.nodes[0].assetId).toBe("next");
  expect(inspired.nodes[1].mode).not.toBe(p.nodes[1].mode);
  expect(inspired.nodes[1].processing!.color!.preset).not.toBe("warm");
  expect(inspired.nodes[1].processing!.color!.tintOpacity).toBe(10);
  expect(inspired.revision).toBe(p.revision + 1);
  expect(() =>
    exploreCommands(
      p,
      "Shuffle",
      assets.filter((a) => a.id !== "next"),
      STYLES,
    ),
  ).toThrow(/another photo/);
});
it("creates a connected result from an empty output without changing other nodes", () => {
  const blank = applyCommands(
    createProject("original"),
    [
      { type: "remove-node", nodeId: "style" },
      { type: "remove-node", nodeId: "source" },
    ],
    0,
  );
  for (const action of ["Shuffle", "Inspire"] as const) {
    const result = change(blank, action);
    expect(hasPreviewInput(result)).toBe(true);
    expect(result.nodes.length).toBe(action === "Shuffle" ? 2 : 3);
    expect(result.revision).toBe(2);
    expect(blank.nodes).toHaveLength(1);
  }
  expect(() => change(blank, "Restyle")).toThrow(/missing inputs/);
});
