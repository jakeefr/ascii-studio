import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { styleById, validateParams } from "../src/shared/catalog.js";
import { applyStyle } from "../src/engine/styles.js";
import { createProject, applyCommands } from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
function source() {
  const c = createCanvas(160, 100),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 160, 100);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.5, "#d36930");
  g.addColorStop(1, "#163243");
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 100);
  return c;
}
const params = (id: string, extra = {}) =>
  validateParams(styleById(id), { renderVersion: "reference", ...extra });
it.each(["characters", "mixed", "block", "dots", "braille"])(
  "%s exposes and renders reference glyph size and retains old recipes",
  (id) => {
    const d = styleById(id);
    expect(d.versioned).toBe(true);
    expect(validateParams(d, { cell: 12, opacity: 70 }).renderVersion).toBe(
      "legacy",
    );
    const small = applyStyle(source(), id, params(id, { fontSize: 8 })),
      large = applyStyle(source(), id, params(id, { fontSize: 24 }));
    expect(small.grid!.cols).toBeGreaterThan(large.grid!.cols);
    expect(small.grid!.fontSize).toBe(8);
  },
);
it("maps every character preset to its actual alphabet, and custom Unicode remains directly editable", async () => {
  const d = styleById("characters"),
    presets = d.controls.find((c) => c.key === "charPreset")?.options;
  expect(presets).toContain("katakana");
  for (const [preset, alphabet] of [
    ["binary", "01"],
    ["numeric", "0123456789"],
    ["bars", " ▁▂▃▄▅▆▇█"],
    ["katakana", " ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ"],
  ] as const) {
    const out = applyStyle(
      source(),
      "characters",
      params("characters", { charPreset: preset, hideShadows: 0 }),
    );
    expect(out.grid!.cells.every((c) => alphabet.includes(c.char))).toBe(true);
    expect(new Set(out.grid!.cells.map((c) => c.char)).size).toBeGreaterThan(1);
  }
  let p = createProject("actual");
  p.width = 160;
  p.height = 100;
  p = applyCommands(
    p,
    [{ type: "set-param", nodeId: "style", key: "customChars", value: "猫░█" }],
    0,
  );
  const out = await renderProject(p, async () => source());
  expect(out.grid!.cells.every((c) => " 猫░█".includes(c.char))).toBe(true);
  expect(out.grid!.cells.some((c) => c.char === "猫")).toBe(true);
});
it("preserves structured glyph output for normal blending, and invalidates it for a source-composited blend or dot overlay", () => {
  const normal = applyStyle(source(), "characters", params("characters"));
  expect(normal.grid).toBeDefined();
  const overlay = applyStyle(
    source(),
    "characters",
    params("characters", { blendMode: "overlay" }),
  );
  expect(overlay.grid).toBeUndefined();
  expect(overlay.canvas.toBuffer("image/png")).not.toEqual(
    normal.canvas.toBuffer("image/png"),
  );
  const grid = applyStyle(
    source(),
    "characters",
    params("characters", { dotGridToggle: true }),
  );
  expect(grid.grid).toBeUndefined();
  expect(grid.canvas.toBuffer("image/png")).not.toEqual(
    normal.canvas.toBuffer("image/png"),
  );
});
it("applies opacity, shadow suppression, inversion and seeded random glyphs to real cells", () => {
  const p = params("characters", { hideShadows: 0 }),
    base = applyStyle(source(), "characters", p);
  const fade = applyStyle(source(), "characters", { ...p, charOpacity: 25 });
  expect(
    fade
      .grid!.cells.filter((c) => c.char !== " ")
      .every((c) => Math.abs(c.alpha - 0.25) < 0.001),
  ).toBe(true);
  const hidden = applyStyle(source(), "characters", { ...p, hideShadows: 60 });
  expect(
    hidden.grid!.cells.filter((c) => c.char === " ").length,
  ).toBeGreaterThan(base.grid!.cells.filter((c) => c.char === " ").length);
  const inverted = applyStyle(source(), "characters", {
    ...p,
    invertToggle: true,
  });
  expect(inverted.grid!.cells.map((c) => c.char)).not.toEqual(
    base.grid!.cells.map((c) => c.char),
  );
  const random = applyStyle(source(), "characters", {
    ...p,
    randomCharsToggle: true,
  });
  expect(random.grid!.cells.map((c) => c.char)).not.toEqual(
    base.grid!.cells.map((c) => c.char),
  );
  expect(
    applyStyle(source(), "characters", { ...p, randomCharsToggle: true }).grid,
  ).toEqual(random.grid);
});
it("keeps transparent source pixels transparent in the new glyph treatment", () => {
  const c = createCanvas(100, 70),
    x = c.getContext("2d");
  x.fillStyle = "#ffffff";
  x.fillRect(40, 20, 30, 30);
  const out = applyStyle(
    c,
    "characters",
    params("characters", { backdrop: "transparent" }),
  );
  expect(out.canvas.getContext("2d").getImageData(0, 0, 1, 1).data[3]).toBe(0);
});
