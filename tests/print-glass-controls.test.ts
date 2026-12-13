import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { OBSERVED_CONTROLS } from "../src/shared/observed-controls.js";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
const families = {
  stippling: "stippling",
  halftone: "halftone",
  cmyk: "halftonecmyk",
  risograph: "risograph",
  crosshatch: "crosshatch",
  engraving: "engraving",
  led: "ledmatrix",
  frosted: "frostedglass",
  fluted: "flutedglass",
  radial: "radialblur",
  tiltshift: "tiltshift",
};
function source() {
  const c = createCanvas(144, 96),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 144, 96);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.25, "#f1b742");
  g.addColorStop(0.6, "#397775");
  g.addColorStop(1, "#0c182e");
  x.fillStyle = g;
  x.fillRect(0, 0, 144, 96);
  x.fillStyle = "#ed1a69";
  x.fillRect(35, 16, 39, 53);
  return c;
}
function render(id: string, extra = {}) {
  return applyStyle(
    source(),
    id,
    validateParams(styleById(id), { renderVersion: "reference", ...extra }),
    1,
    0.43,
  ).canvas.toBuffer("image/png");
}
for (const [id, reference] of Object.entries(families)) {
  it(`${id} exposes its observed treatment without migrating old parameters`, () => {
    const d = styleById(id);
    expect(d.versioned).toBe(true);
    expect(validateParams(d, d.legacyDefaults!).renderVersion).toBe("legacy");
  });
  for (const c of OBSERVED_CONTROLS[reference].controls.filter((c) => c.key)) {
    if (c.type === "range")
      it(`${id} renders applicable ${c.key}`, () =>
        expect(
          render(id, { [c.key]: c.key === "hatch-angle" ? -30 : c.min! }),
        ).not.toEqual(
          render(id, { [c.key]: c.key === "hatch-angle" ? 60 : c.max! }),
        ));
    if (c.type === "select" && c.options!.length > 1)
      it(`${id} renders distinct ${c.key} choices`, () =>
        expect(render(id, { [c.key]: c.options![0] })).not.toEqual(
          render(id, { [c.key]: c.options!.at(-1)! }),
        ));
  }
}
it("offers all twelve halftone textures and fourteen real dot shapes", () => {
  const d = styleById("halftone"),
    textures = d.controls.find((c) => c.key === "htTexture")!.options!,
    shapes = d.controls.find((c) => c.key === "htShape")!.options!;
  expect(textures.length).toBe(12);
  expect(shapes.length).toBe(14);
  expect(
    new Set(
      textures.map((htTexture) =>
        render("halftone", { htTexture }).toString("base64"),
      ),
    ).size,
  ).toBe(12);
  expect(
    new Set(
      shapes.map((htShape) =>
        render("halftone", { htTexture: "dots", htShape }).toString("base64"),
      ),
    ).size,
  ).toBe(14);
});
it("uses editable CMYK inks and LED solid/source colours", () => {
  expect(render("cmyk", { hcInkC: "#ff0000" })).not.toEqual(
    render("cmyk", { hcInkC: "#00ff00" }),
  );
  expect(
    render("led", { ledColorMode: "solid", ledInk: "#ff0000" }),
  ).not.toEqual(render("led", { ledColorMode: "solid", ledInk: "#00ff00" }));
});
it("radial spin and zoom retain a source-relative centre and differ geometrically", () => {
  expect(
    render("radial", { rbMode: "spin", centerX: 20, centerY: 70 }),
  ).not.toEqual(render("radial", { rbMode: "zoom", centerX: 20, centerY: 70 }));
  expect(render("radial", { centerX: 20, centerY: 70 })).not.toEqual(
    render("radial", { centerX: 80, centerY: 20 }),
  );
});
