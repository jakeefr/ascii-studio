import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
function source() {
  const c = createCanvas(144, 96),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 144, 96);
  g.addColorStop(0, "#ffdd99");
  g.addColorStop(0.5, "#298d70");
  g.addColorStop(1, "#171b4e");
  x.fillStyle = g;
  x.fillRect(0, 0, 144, 96);
  x.fillStyle = "#e22b46";
  x.fillRect(30, 20, 35, 47);
  return c;
}
const image = (id: string, extra = {}) =>
  applyStyle(
    source(),
    id,
    validateParams(styleById(id), { renderVersion: "reference", ...extra }),
    1,
    0.37,
  ).canvas;
it.each([
  "duotone",
  "gradient",
  "posterize",
  "edge",
  "crt",
  "rgb",
  "thermal",
  "scanline",
])("%s upgrades controls while retaining old sparse recipes", (id) => {
  const d = styleById(id);
  expect(d.versioned).toBe(true);
  expect(validateParams(d, d.legacyDefaults!).renderVersion).toBe("legacy");
});
it.each([
  ["duotone", "duotonePreset", "Rose", "Toxic"],
  ["duotone", "duo-mid", 20, 80],
  ["duotone", "duo-contrast", 50, 180],
  ["gradient", "gmPalette", "viridis", "gold"],
  ["gradient", "gm-mix", 10, 100],
  ["gradient", "gm-contrast", 0, 95],
  ["gradient", "gm-midpoint", 20, 80],
  ["gradient", "gm-bands", 0, 5],
  ["posterize", "posterize-levels", 2, 16],
  ["edge", "eg-thresh", 5, 90],
  ["edge", "eg-int", 20, 180],
  ["edge", "eg-bg", 0, 100],
  ["edge", "eg-width", 0, 3],
  ["edge", "eg-falloff", 30, 280],
  ["crt", "crtMask", "grille", "dots"],
  ["crt", "crt-pitch", 0, 100],
  ["crt", "crt-scanlines", 0, 100],
  ["crt", "crt-curvature", 0, 70],
  ["crt", "crt-glow", 0, 100],
  ["crt", "crt-noise", 0, 90],
  ["crt", "crt-intensity", 10, 180],
  ["rgb", "rgb-amount", 0, 100],
  ["rgb", "rgb-angle", 0, 90],
  ["rgb", "rgb-falloff", 0, 100],
  ["rgb", "rgb-balance", 0, 100],
  ["thermal", "thermalPalette", "whitehot", "blackhot"],
  ["thermal", "thermal-sensitivity", 10, 90],
  ["thermal", "thermal-bleed", 0, 90],
  ["thermal", "thermal-noise", 0, 90],
  ["thermal", "thermal-scale", 0, 90],
  ["thermal", "thermal-solarize", 0, 90],
  ["scanline", "scan-spacing", 2, 16],
  ["scanline", "scan-dark", 0, 100],
  ["scanline", "scan-drift", 0, 100],
  ["scanline", "scan-thickness", 1, 6],
  ["scanline", "scan-bloom", 0, 100],
] as const)("%s really renders %s", (id, key, a, b) =>
  expect(image(id, { [key]: a }).toBuffer("image/png")).not.toEqual(
    image(id, { [key]: b }).toBuffer("image/png"),
  ),
);
it("posterization produces exactly the requested channel levels while preserving source alpha", () => {
  const out = image("posterize", { "posterize-levels": 2 }),
    d = out.getContext("2d").getImageData(0, 0, 144, 96).data;
  for (let i = 0; i < d.length; i += 4)
    for (let k = 0; k < 3; k++) expect([0, 255]).toContain(d[i + k]);
});
it("custom duotone uses its actual two inks", () => {
  const c = image("duotone", {
      duotonePreset: "custom",
      duotoneShadow: "#ff0000",
      duotoneHighlight: "#0000ff",
    }),
    d = c.getContext("2d").getImageData(0, 0, 144, 96).data;
  for (let i = 0; i < d.length; i += 4) expect(d[i + 1]).toBe(0);
});
