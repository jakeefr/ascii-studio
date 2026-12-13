import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { applyStyle } from "../src/engine/styles.js";
import {
  styleById,
  validateParams,
  STYLES,
  controlIsVisible,
} from "../src/shared/catalog.js";
function render(id: string, p: Record<string, any>, scale = 0.5) {
  const c = createCanvas(96, 64),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 96, 64);
  g.addColorStop(0, "#f7d3a0");
  g.addColorStop(1, "#173473");
  x.fillStyle = g;
  x.fillRect(0, 0, 96, 64);
  x.fillStyle = "#ed2b4c";
  x.fillRect(21, 18, 29, 31);
  return applyStyle(
    c,
    id,
    validateParams(styleById(id), p),
    scale,
    0.37,
  ).canvas.toBuffer("image/png");
}
it.each([
  ["mixed", "randomCharsToggle", false, true],
  ["disco", "dotGridToggle", false, true],
  ["tiltshift", "invertToggle", false, true],
  ["beacon", "beacon-scale", 0, 100],
] as const)("%s binds applicable %s to actual pixels", (id, key, a, b) => {
  expect(render(id, { [key]: a })).not.toEqual(render(id, { [key]: b }));
});
it("gives every displayed control a usable semantic command key", () => {
  expect(
    STYLES.flatMap((d) => d.controls.filter((c) => !c.key).map(() => d.id)),
  ).toEqual([]);
});
it("keeps coordinate label sizing source-relative in small previews", () => {
  expect(render("specimen", { "specimen-labelSize": 40 }, 0.192)).not.toEqual(
    render("specimen", { "specimen-labelSize": 250 }, 0.192),
  );
});
it("exposes custom metal ink and optical noise children only with their applicable parent settings", () => {
  const metal = styleById("molten"),
    ink = metal.controls.find((c) => c.key === "moltenTint")!;
  expect(controlIsVisible(ink, metal.defaults)).toBe(false);
  expect(
    controlIsVisible(ink, { ...metal.defaults, moltenPalette: "custom" }),
  ).toBe(true);
  const lens = styleById("lens"),
    frequency = lens.controls.find((c) => c.key === "lensdNoiseFreq")!;
  expect(controlIsVisible(frequency, lens.defaults)).toBe(false);
  expect(
    controlIsVisible(frequency, { ...lens.defaults, lensdNoise: 0.5 }),
  ).toBe(true);
});
