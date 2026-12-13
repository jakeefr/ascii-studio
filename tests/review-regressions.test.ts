import { it, expect } from "vitest";
import { createCanvas, type Canvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { STYLES } from "../src/shared/catalog.js";
import { createProject, applyCommands } from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
import { applyStyle } from "../src/engine/styles.js";
function fixture() {
  const c = createCanvas(180, 120),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 180, 120);
  g.addColorStop(0, "#ffcc66");
  g.addColorStop(1, "#002341");
  x.fillStyle = g;
  x.fillRect(0, 0, 180, 120);
  x.fillStyle = "#a83964";
  x.fillRect(35, 25, 65, 65);
  return c;
}
const hash = (c: Canvas) =>
  createHash("sha256").update(c.toBuffer("image/png")).digest("hex");
it("every reviewed style control changes actual pixels", () => {
  const cases: [string, string, any, any][] = [
    ["studs", "depth", 0, 100],
    ["shapes", "amount", 0, 100],
    ["shapes", "foreground", "#ff0000", "#00ff00"],
    ["dither", "foreground", "#ff0000", "#00ff00"],
    ["dither", "background", "#110000", "#001100"],
    ["cyanotype", "amount", 0, 100],
    ["blueprint", "grain", 0, 100],
    ["crosshatch", "angle", 0, 70],
    ["edge", "amount", 0, 100],
    ["rgb", "amount", 0, 100],
    ["rgb", "angle", 20, 80],
    ["thermal", "amount", 0, 100],
    ["fluted", "amount", 0, 100],
    ["fluted", "angle", 20, 70],
  ];
  const input = fixture();
  for (const [id, key, a, b] of cases) {
    const definition = STYLES.find((s) => s.id === id)!;
    const control = definition.controls.find((c) => c.key === key);
    const p = {
      ...definition.defaults,
      ...(control?.version ? { renderVersion: control.version } : {}),
    };
    expect(
      hash(applyStyle(input, id, { ...p, [key]: a }).canvas),
      `${id}.${key}`,
    ).not.toBe(hash(applyStyle(input, id, { ...p, [key]: b }).canvas));
  }
});
it("disconnected text cannot remove the global overlay or make glyph export eligible", async () => {
  const p = createProject("image");
  p.width = 180;
  p.height = 120;
  p.text = { ...p.text, enabled: true, content: "TEST" };
  const expected = await renderProject(p, async () => fixture());
  const changed = applyCommands(
    p,
    [
      {
        type: "add-node",
        node: {
          id: "orphan",
          type: "text",
          params: {},
          enabled: true,
          position: { x: 0, y: 0 },
        },
      },
    ],
    0,
  );
  const actual = await renderProject(changed, async () => fixture());
  expect(hash(actual.canvas)).toBe(hash(expected.canvas));
  expect(actual.grid).toBeUndefined();
  const wired = applyCommands(
    changed,
    [
      { type: "connect", source: "style", target: "orphan" },
      { type: "connect", source: "orphan", target: "output" },
      { type: "set-text", text: { enabled: false } },
    ],
    changed.revision,
  );
  const off = await renderProject(wired, async () => fixture());
  expect(off.grid).toBeDefined();
});
it("radial blur preserves opaque inputs and zero intensity is exact", () => {
  const c = createCanvas(80, 60),
    x = c.getContext("2d");
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 80, 60);
  const params = STYLES.find((s) => s.id === "radial")!.defaults;
  expect(hash(applyStyle(c, "radial", { ...params, amount: 0 }).canvas)).toBe(
    hash(c),
  );
  const out = applyStyle(c, "radial", params).canvas;
  expect(out.getContext("2d").getImageData(30, 20, 1, 1).data[3]).toBe(255);
});
it("uses custom glyph alphabets, omits meaningless braille alphabets, and respects gradient angle", async () => {
  for (const mode of ["block", "dots", "mixed"]) {
    const d = STYLES.find((d) => d.id === mode)!;
    const out = applyStyle(fixture(), mode, {
      ...d.defaults,
      chars: "ABC",
      shadow: 0,
    });
    expect(out.grid!.cells.every((c) => " ABC".includes(c.char))).toBe(true);
    expect(hash(out.canvas)).not.toBe(
      hash(
        applyStyle(fixture(), mode, { ...d.defaults, chars: "XYZ", shadow: 0 })
          .canvas,
      ),
    );
  }
  expect(
    STYLES.find((s) => s.id === "braille")!.controls.some(
      (c) => c.key === "chars",
    ),
  ).toBe(false);
  const p = createProject();
  p.width = 180;
  p.height = 120;
  p.nodes[0].mode = "gradient";
  p.nodes[0].params = { color1: "#ff0000", color2: "#0000ff", angle: 0 };
  const a = await renderProject(p, async () => fixture(), { original: true });
  const changed = applyCommands(
    p,
    [{ type: "set-param", nodeId: "source", key: "angle", value: 90 }],
    0,
  );
  expect(hash(a.canvas)).not.toBe(
    hash(
      (await renderProject(changed, async () => fixture(), { original: true }))
        .canvas,
    ),
  );
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-param", nodeId: "source", key: "angle", value: "wrong" }],
      0,
    ),
  ).toThrow();
});
