import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
function source() {
  const c = createCanvas(120, 90),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 120, 90);
  g.addColorStop(0, "#edc392");
  g.addColorStop(1, "#17495c");
  x.fillStyle = g;
  x.fillRect(12, 12, 96, 66);
  return c;
}
const image = (id: string, extra = {}) =>
  applyStyle(
    source(),
    id,
    validateParams(styleById(id), { renderVersion: "reference", ...extra }),
  ).canvas;
it.each(["pixel", "mosaic", "studs", "voxel"])(
  "%s keeps legacy parameters and exposes a real reference treatment layer",
  (id) => {
    const d = styleById(id);
    expect(d.versioned).toBe(true);
    expect(validateParams(d, { cell: 12 }).renderVersion).toBe("legacy");
    const c = image(id);
    expect(c.getContext("2d").getImageData(0, 0, 1, 1).data[3]).toBe(0);
    expect(c.toBuffer("image/png").length).toBeGreaterThan(200);
  },
);
it.each([
  ["pixel", "fontSize", 4, 24],
  ["pixel", "invertToggle", false, true],
  ["pixel", "dotGridToggle", false, true],
  ["pixel", "charOpacity", 30, 100],
  ["pixel", "blendMode", "source-over", "screen"],
  ["mosaic", "mosaicShape", "wide", "tall"],
  ["mosaic", "fontSize", 5, 25],
  ["studs", "fontSize", 5, 30],
  ["studs", "dotGridToggle", false, true],
  ["voxel", "shape3dCellSize", 5, 24],
  ["voxel", "shape3dHSpacing", 60, 200],
  ["voxel", "shape3dVSpacing", 60, 200],
  ["voxel", "shape3dTopShade", 50, 180],
  ["voxel", "shape3dLightShade", 50, 140],
  ["voxel", "shape3dDarkShade", 50, 140],
  ["voxel", "shape3dOutline", 0, 5],
] as const)("%s applies %s to actual source-driven pixels", (id, key, a, b) =>
  expect(image(id, { [key]: a }).toBuffer("image/png")).not.toEqual(
    image(id, { [key]: b }).toBuffer("image/png"),
  ),
);
