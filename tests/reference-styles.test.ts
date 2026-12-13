import { describe, it, expect } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
function source() {
  const c = createCanvas(180, 120),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 180, 120);
  g.addColorStop(0, "#f7e9b3");
  g.addColorStop(0.4, "#3eaea1");
  g.addColorStop(1, "#181c3a");
  x.fillStyle = g;
  x.fillRect(0, 0, 180, 120);
  x.fillStyle = "#e9994c";
  x.beginPath();
  x.arc(65, 55, 30, 0, Math.PI * 2);
  x.fill();
  return c;
}
const hash = (c: Canvas) =>
  createHash("sha256").update(c.toBuffer("image/png")).digest("hex");
describe("reference-visible style additions", () => {
  it.each([
    "disco",
    "waves",
    "glitch",
    "datamosh",
    "ukiyoe",
    "molten",
    "vitrine",
    "lightwind",
    "starburst",
    "warpbloom",
    "lofi",
    "beacon",
    "emboss",
    "lens",
    "glassorb",
    "liquidglass",
  ])("%s has a deterministic source-driven renderer", (id) => {
    const d = styleById(id),
      a = applyStyle(source(), id, d.defaults).canvas;
    expect(hash(a)).toBe(hash(applyStyle(source(), id, d.defaults).canvas));
    expect(hash(a)).not.toBe(hash(source()));
  });
  it("keeps a glass orb localized around its centre", () => {
    const d = styleById("glassorb"),
      a = applyStyle(source(), "glassorb", {
        ...d.defaults,
        "orb-size": 30,
      }).canvas;
    const pixel = (c: Canvas, x: number, y: number) =>
      Array.from(c.getContext("2d").getImageData(x, y, 1, 1).data);
    expect(pixel(a, 0, 0)).toEqual(pixel(source(), 0, 0));
    expect(pixel(a, 100, 65)).not.toEqual(pixel(source(), 100, 65));
  });
  it("renders ten genuinely different glass structures", () => {
    const d = styleById("liquidglass");
    const variants = [
      "crossReeded",
      "hammered",
      "diamond",
      "hexagon",
      "ripple",
      "iceCrackle",
      "chevron",
      "seedy",
      "pixel",
      "jello",
    ];
    expect(
      new Set(
        variants.map((glassVariant) =>
          hash(
            applyStyle(source(), "liquidglass", { ...d.defaults, glassVariant })
              .canvas,
          ),
        ),
      ).size,
    ).toBe(10);
  });
  it.each([
    "truchet",
    "isoextrude",
    "flowfield",
    "warhol",
    "shatter",
    "lattice",
    "topography",
    "prism",
    "marble",
    "dreamdust",
    "forms",
    "schematic",
    "crystallize",
    "mezzotint",
    "pointillize",
  ])("%s has a deterministic geometric or screened renderer", (id) => {
    const d = styleById(id),
      a = applyStyle(source(), id, d.defaults).canvas;
    expect(hash(a)).toBe(hash(applyStyle(source(), id, d.defaults).canvas));
    expect(hash(a)).not.toBe(hash(source()));
  });
  it.each([
    "pixelsort",
    "oilpaint",
    "lowpoly",
    "comic",
    "sketch",
    "watercolor",
    "chrome",
    "hexmosaic",
    "stainedglass",
    "anaglyph",
    "thinfilm",
  ])("%s implements its named image operation", (id) => {
    const d = styleById(id),
      out = applyStyle(source(), id, d.defaults).canvas;
    expect(out.width).toBe(180);
    expect(hash(out)).not.toBe(hash(source()));
  });
  it("sorts only source pixel segments inside the threshold window", () => {
    const c = createCanvas(4, 1),
      x = c.getContext("2d");
    for (const [i, v] of [200, 30, 150, 80].entries()) {
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(i, 0, 1, 1);
    }
    const p = styleById("pixelsort").defaults;
    const out = applyStyle(c, "pixelsort", {
      ...p,
      "psort-low": 0,
      "psort-high": 100,
      psortOrder: "asc",
    }).canvas;
    const d = out.getContext("2d").getImageData(0, 0, 4, 1).data;
    expect([d[0], d[4], d[8], d[12]]).toEqual([30, 80, 150, 200]);
  });
  it.each([
    "cross",
    "diamond",
    "lines",
    "diagonal",
    "motionblur",
    "gaussianblur",
    "pinch",
    "spherize",
    "twirl",
    "ripple",
    "zigzag",
    "polar",
    "shear",
    "droste",
  ])("%s renders its own operation", (id) => {
    const d = styleById(id),
      out = applyStyle(source(), id, d.defaults).canvas;
    expect(out.width).toBe(180);
    expect(hash(out)).not.toBe(hash(source()));
  });
  it.each(["pinch", "spherize", "twirl", "ripple", "zigzag", "shear"])(
    "%s is identity at zero displacement",
    (id) => {
      const d = styleById(id);
      expect(
        hash(
          applyStyle(source(), id, { ...d.defaults, "distort-amount": 0 })
            .canvas,
        ),
      ).toBe(hash(source()));
    },
  );
  it.each([
    "asciiStudio",
    "keycap",
    "neongrid",
    "hexhalftone",
    "paperstock",
    "oilpool",
    "anodized",
  ])("%s has a real source-driven implementation", (id) => {
    const d = styleById(id),
      p = validateParams(d, {}),
      a = applyStyle(source(), id, p).canvas,
      b = applyStyle(source(), id, p).canvas;
    expect(a.width).toBe(180);
    expect(a.height).toBe(120);
    expect(hash(a)).toBe(hash(b));
    expect(hash(a)).not.toBe(hash(source()));
  });
  it.each([
    ["asciiStudio", "asciiSeed", 0, 90],
    ["keycap", "kc-size", 15, 70],
    ["neongrid", "grid-warp", 0, 90],
    ["hexhalftone", "sfx-hexhalftone-shape", 0, 1],
    ["paperstock", "sfx-paperstock-crumple", 0, 1.8],
    ["oilpool", "sfx-oilpool-bands", 0.1, 0.95],
    ["anodized", "sfx-anodized-torch", 0, 1],
  ] as const)("%s uses %s in the pixels", (id, key, a, b) => {
    const p = styleById(id).defaults;
    expect(hash(applyStyle(source(), id, { ...p, [key]: a }).canvas)).not.toBe(
      hash(applyStyle(source(), id, { ...p, [key]: b }).canvas),
    );
  });
});
