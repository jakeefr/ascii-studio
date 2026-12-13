import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
function source() {
  const c = createCanvas(100, 70),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 100, 70);
  g.addColorStop(0, "#f2dfae");
  g.addColorStop(1, "#163759");
  x.fillStyle = g;
  x.fillRect(0, 0, 100, 70);
  x.fillStyle = "#de6746";
  x.fillRect(30, 20, 30, 30);
  return c;
}
it("keeps old saved cyanotype parameters on the legacy renderer while new looks expose Sun Time", () => {
  const d = styleById("cyanotype");
  expect(d.controls.some((c) => c.label === "Sun Time")).toBe(true);
  const legacy = validateParams(d, {
    amount: 100,
    grain: 0,
    exposure: 50,
    seed: 42,
  });
  expect(legacy.renderVersion).toBe("legacy");
  expect(validateParams(d, {}).renderVersion).toBe("reference");
  const c = createCanvas(1, 1);
  c.getContext("2d").fillStyle = "#808080";
  c.getContext("2d").fillRect(0, 0, 1, 1);
  const p = applyStyle(c, "cyanotype", legacy)
      .canvas.getContext("2d")
      .getImageData(0, 0, 1, 1).data,
    v = Math.pow(128 / 255, 1.4);
  expect(Math.abs(p[0] - (11 + v * 229))).toBeLessThanOrEqual(1);
});
it.each([
  ["cyanotype", "sfx-cyanotype-exposure", 0.3, 1.8],
  ["cyanotype", "sfx-cyanotype-blue", 0.1, 1],
  ["cyanotype", "sfx-cyanotype-age", 0, 1],
  ["cyanotype", "sfx-cyanotype-paper", 0, 1],
  ["cyanotype", "sfx-cyanotype-bleed", 0, 1],
  ["cyanotype", "sfx-cyanotype-brush", 0, 1],
  ["cyanotype", "sfx-cyanotype-rinse", 0, 1],
  ["cyanotype", "sfx-cyanotype-seed", 0, 125],
  ["cyanotype", "sfx-cyanotype-blendmode", "0", "2"],
  ["blueprint", "blueprintTheme", "cyanotype", "draft"],
  ["blueprint", "blueprint-sensitivity", 10, 90],
  ["blueprint", "blueprint-thickness", 0, 90],
  ["blueprint", "blueprint-speckle", 0, 90],
  ["blueprint", "blueprint-grid", 0, 90],
] as const)(
  "%s applies reference-visible %s to source pixels",
  (id, key, a, b) => {
    const d = styleById(id),
      p = validateParams(d, {});
    expect(
      applyStyle(source(), id, { ...p, [key]: a }).canvas.toBuffer("image/png"),
    ).not.toEqual(
      applyStyle(source(), id, { ...p, [key]: b }).canvas.toBuffer("image/png"),
    );
  },
);
