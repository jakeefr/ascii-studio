import { describe, it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { STYLES } from "../src/shared/catalog.js";
import { createProject, applyCommands } from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
function fixture() {
  const c = createCanvas(160, 100),
    x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 160, 100);
  g.addColorStop(0, "#effff0");
  g.addColorStop(0.4, "#009690");
  g.addColorStop(1, "#23112a");
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 100);
  x.fillStyle = "#e68032";
  x.beginPath();
  x.arc(60, 45, 25, 0, Math.PI * 2);
  x.fill();
  return c;
}
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
describe("real source-driven renderer", () => {
  it("evaluates actual blend inputs and preserves transparent sources", async () => {
    let p = createProject("a");
    p.width = 160;
    p.height = 100;
    p = applyCommands(
      p,
      [
        {
          type: "add-node",
          node: {
            id: "other",
            type: "source",
            assetId: "b",
            params: {},
            enabled: true,
            position: { x: 0, y: 0 },
          },
        },
        {
          type: "add-node",
          node: {
            id: "blend",
            type: "blend",
            mode: "difference",
            params: { opacity: 100 },
            enabled: true,
            position: { x: 0, y: 0 },
          },
        },
        { type: "connect", source: "source", target: "blend", port: "a" },
        { type: "connect", source: "other", target: "blend", port: "b" },
        { type: "connect", source: "blend", target: "output" },
      ],
      0,
    );
    const out = await renderProject(p, async (id) => {
      const c = createCanvas(160, 100);
      if (id === "a") {
        c.getContext("2d").fillStyle = "#ff0000";
        c.getContext("2d").fillRect(0, 0, 80, 100);
      }
      return c;
    });
    const rgba = out.canvas.getContext("2d").getImageData(0, 0, 160, 100).data;
    expect(Array.from(rgba.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(rgba[159 * 4 + 3]).toBe(0);
    expect(out.grid).toBeUndefined();
  });
  it("exports the explicit glyph node before global crop and text", async () => {
    const p = applyCommands(
      createProject("a"),
      [
        {
          type: "set-crop",
          crop: { x: 0.1, y: 0, w: 0.9, h: 1, rotation: 90 },
        },
        { type: "set-text", text: { enabled: true } },
      ],
      0,
    );
    p.width = 160;
    p.height = 100;
    expect(
      (await renderProject(p, async () => fixture(), { targetNode: "style" }))
        .grid,
    ).toBeDefined();
    expect(
      (await renderProject(p, async () => fixture())).grid,
    ).toBeUndefined();
  });
  it("renders all registered modes as distinct nonblank images deterministically", async () => {
    const input = fixture();
    const p = createProject("source-fixture");
    p.width = 160;
    p.height = 100;
    const seen = new Set();
    expect(STYLES.length).toBeGreaterThanOrEqual(32);
    for (const mode of STYLES) {
      const doc = applyCommands(p, [{ type: "set-style", mode: mode.id }], 0);
      const out = await renderProject(doc, async () => input);
      const b = out.canvas.toBuffer("image/png");
      expect(b.length).toBeGreaterThan(150);
      seen.add(hash(b));
      const again = await renderProject(doc, async () => input);
      expect(hash(again.canvas.toBuffer("image/png"))).toBe(hash(b));
    }
    expect(seen.size).toBe(STYLES.length);
  });
  it("returns actual Unicode glyph cells and rejects raster-only final data exports", async () => {
    let p = createProject("original");
    p.width = 160;
    p.height = 100;
    p = applyCommands(
      p,
      [{ type: "set-param", nodeId: "style", key: "chars", value: " ░▒▓猫" }],
      0,
    );
    const out = await renderProject(p, async () => fixture());
    expect(out.grid!.cells.length).toBe(out.grid!.cols * out.grid!.rows);
    expect(out.grid!.cells.some((c: any) => c.char === "猫")).toBe(true);
    const next = applyCommands(
      p,
      [
        {
          type: "add-node",
          node: {
            id: "blur",
            type: "effect",
            mode: "blur",
            params: { amount: 2 },
            enabled: true,
            position: { x: 400, y: 0 },
          },
        },
        { type: "connect", source: "style", target: "blur" },
        { type: "connect", source: "blur", target: "output" },
      ],
      p.revision,
    );
    expect(
      (await renderProject(next, async () => fixture())).grid,
    ).toBeUndefined();
  });
  it("does not render a disconnected output from cached pixels", async () => {
    const p = createProject("a");
    const broken = applyCommands(
      p,
      [{ type: "disconnect", edgeId: "style-output" }],
      0,
    );
    await expect(renderProject(broken, async () => fixture())).rejects.toThrow(
      /input|connect/i,
    );
  });
});
