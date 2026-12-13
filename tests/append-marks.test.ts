import { it, expect } from "vitest";
import { createProject, applyCommands } from "../src/shared/project.js";
it("appends rapid successive brush marks atomically without replacing earlier marks", () => {
  const stroke = {
    points: [
      { x: 0.1, y: 0.2 },
      { x: 0.3, y: 0.4 },
    ],
    radius: 0.03,
    strength: 1,
  };
  const p = applyCommands(
    createProject("source"),
    [
      { type: "append-stroke", nodeId: "style", target: "mask", stroke },
      {
        type: "append-stroke",
        nodeId: "style",
        target: "mask",
        stroke: {
          ...stroke,
          points: [
            { x: 0.5, y: 0.6 },
            { x: 0.7, y: 0.8 },
          ],
        },
      },
    ] as any,
    0,
  );
  expect(p.nodes[1].processing?.mask?.strokes).toHaveLength(2);
  expect(p.nodes[1].processing?.mask?.strokes[0]).toEqual(stroke);
});
it("adds lights and edits individual fields without losing earlier light edits", () => {
  const p = applyCommands(
    createProject("source"),
    [
      { type: "add-light", nodeId: "style", point: { x: 0.3, y: 0.4 } },
      { type: "add-light", nodeId: "style", point: { x: 0.7, y: 0.5 } },
      { type: "edit-light", nodeId: "style", index: 0, patch: { radius: 0.5 } },
      {
        type: "edit-light",
        nodeId: "style",
        index: 0,
        patch: { color: "#ffcc88" },
      },
    ] as any,
    0,
  );
  expect(p.nodes[1].processing?.lights?.items).toHaveLength(2);
  expect(p.nodes[1].processing?.lights?.items[0]).toMatchObject({
    radius: 0.5,
    color: "#ffcc88",
  });
});
