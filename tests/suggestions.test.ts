import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { suggestStyles } from "../src/engine/suggestions.js";
it("ranks looks from actual image colour and detail rather than a fixed carousel", () => {
  const mono = createCanvas(80, 60),
    color = createCanvas(80, 60),
    m = mono.getContext("2d"),
    c = color.getContext("2d");
  m.fillStyle = "#555";
  m.fillRect(0, 0, 80, 60);
  for (let y = 0; y < 60; y += 5)
    for (let x = 0; x < 80; x += 5) {
      c.fillStyle = (x + y) % 2 ? "#dd3344" : "#16b7bd";
      c.fillRect(x, y, 5, 5);
    }
  const a = suggestStyles(mono),
    b = suggestStyles(color);
  expect(a.map((s) => s.id).slice(0, 3)).not.toEqual(
    b.map((s) => s.id).slice(0, 3),
  );
  expect(b).toHaveLength(3);
  expect(new Set(b.map((s) => s.id)).size).toBe(3);
});
