import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { applyStyle } from "../src/engine/styles.js";
import { styleById, validateParams } from "../src/shared/catalog.js";
function source() {
  const c = createCanvas(93, 67),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 93, 67);
  g.addColorStop(0, "#e2a65a");
  g.addColorStop(0.51, "#428d85");
  g.addColorStop(1, "#101e42");
  x.fillStyle = g;
  x.fillRect(0, 0, 93, 67);
  return c;
}
function render(params: Record<string, string | number | boolean> = {}) {
  return applyStyle(
    source(),
    "dither",
    validateParams(styleById("dither"), {
      renderVersion: "reference",
      ...params,
    }),
  ).canvas;
}
it("exposes all observed dither choices while retaining the old saved treatment", () => {
  const d = styleById("dither");
  expect(d.controls.find((c) => c.key === "ditherAlgo")?.options).toHaveLength(
    15,
  );
  expect(
    d.controls.find((c) => c.key === "ditherPalette")?.options,
  ).toHaveLength(16);
  expect(validateParams(d, { cell: 3, algorithm: "bayer" }).renderVersion).toBe(
    "legacy",
  );
});
it("produces strict two-colour pixels for Mono 1-bit at full strength", () => {
  const c = render({ ditherScale: 1, ditherPalette: "mono" }),
    data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const colors = new Set<string>();
  for (let i = 0; i < data.length; i += 4)
    colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  expect([...colors].sort()).toEqual(["0,0,0", "255,255,255"]);
});
it("makes each algorithm deterministic and materially distinct", () => {
  const algorithms = styleById("dither").controls.find(
    (c) => c.key === "ditherAlgo",
  )!.options!;
  const hash = (c: ReturnType<typeof render>) =>
    createHash("sha256").update(c.toBuffer("image/png")).digest("hex");
  const results = algorithms.map((ditherAlgo) => {
    const p = { ditherAlgo, ditherScale: 1 };
    expect(hash(render(p))).toBe(hash(render(p)));
    return hash(render(p));
  });
  expect(new Set(results).size).toBe(15);
});
it("keeps the exact input at zero strength and applies contrast/threshold/chroma/pixel-size controls", () => {
  expect(render({ ditherStrength: 0 }).toBuffer("image/png")).toEqual(
    source().toBuffer("image/png"),
  );
  for (const [key, a, b] of [
    ["ditherContrast", 40, 170],
    ["ditherThreshold", 20, 80],
    ["ditherScale", 1, 8],
    ["ditherChromaMode", "standard", "perChannel"],
  ] as const)
    expect(
      render({ ditherPalette: "cga1", [key]: a }).toBuffer("image/png"),
    ).not.toEqual(
      render({ ditherPalette: "cga1", [key]: b }).toBuffer("image/png"),
    );
});
it("uses only the supplied custom inks and rejects malformed palettes", () => {
  const c = render({
      ditherScale: 1,
      ditherPalette: "custom",
      ditherCustom: "#152838,#e7b974",
    }),
    data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  for (let i = 0; i < data.length; i += 4)
    expect(["21,40,56", "231,185,116"]).toContain(
      `${data[i]},${data[i + 1]},${data[i + 2]}`,
    );
  expect(() => render({ ditherCustom: "not a palette" })).toThrow(/palette/i);
});
