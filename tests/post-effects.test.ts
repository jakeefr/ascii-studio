import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { effectById, validateParams } from "../src/shared/catalog.js";
import { applyEffect } from "../src/engine/effects.js";
it.each([
  "crt",
  "characterBloom",
  "characterChromatic",
  "glitch",
  "halftone",
  "ascii",
  "diffuse",
  "reduceNoise",
  "pinch",
  "spherize",
  "twirl",
  "zigzag",
  "ripple",
  "polar",
  "shear",
  "fragment",
  "filmDust",
  "noise",
])("%s performs its post-render operation", (id) => {
  const c = createCanvas(100, 70),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 100, 70);
  g.addColorStop(0, "#13213f");
  g.addColorStop(1, "#f6d679");
  x.fillStyle = g;
  x.fillRect(0, 0, 100, 70);
  x.fillStyle = "#f9fcff";
  x.fillRect(30, 20, 16, 22);
  const d = effectById(id),
    p = validateParams(d, {}),
    a = applyEffect(c, id, p);
  expect(a.width).toBe(100);
  expect(a.toBuffer("image/png")).not.toEqual(c.toBuffer("image/png"));
  expect(a.toBuffer("image/png")).toEqual(
    applyEffect(c, id, p).toBuffer("image/png"),
  );
});
it("keeps fragment displacement neutral at zero distance", () => {
  const c = createCanvas(30, 20);
  c.getContext("2d").fillRect(1, 1, 10, 10);
  expect(
    applyEffect(c, "fragment", { distance: 0, amount: 100 }).toBuffer(
      "image/png",
    ),
  ).toEqual(c.toBuffer("image/png"));
});
