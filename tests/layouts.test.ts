import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { LAYOUTS, layoutById } from "../src/shared/layouts.js";
import { renderLayout } from "../src/engine/layouts.js";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
import { exportSchema } from "../src/shared/model.js";
function source() {
  const c = createCanvas(120, 80),
    x = c.getContext("2d");
  x.fillStyle = "#fb00b7";
  x.fillRect(0, 0, 120, 80);
  x.fillStyle = "#01ff4c";
  x.fillRect(30, 20, 25, 40);
  return c;
}
it("provides all 47 fixed-size layouts in the observed six groups", () => {
  expect(LAYOUTS).toHaveLength(47);
  expect(new Set(LAYOUTS.map((l) => l.id)).size).toBe(47);
  expect([...new Set(LAYOUTS.map((l) => l.group))]).toEqual([
    "web",
    "product",
    "mobile",
    "social",
    "print",
    "objects",
  ]);
  expect(layoutById("story")).toMatchObject({ width: 1080, height: 1920 });
  expect(() => layoutById("invented")).toThrow();
});
it("renders each layout with its own geometry and actual source pixels", () => {
  const hashes: string[] = [];
  for (const layout of LAYOUTS) {
    const out = renderLayout(source(), layout.id, {
      width: 360,
      title: "Quiet country",
    });
    expect(out.width).toBe(360);
    expect(out.height).toBe(Math.round((360 * layout.height) / layout.width));
    const data = out
      .getContext("2d")
      .getImageData(0, 0, out.width, out.height).data;
    let magenta = 0,
      green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 120 && data[i + 1] < 45 && data[i + 2] > 80) magenta++;
      if (data[i] < 50 && data[i + 1] > 120 && data[i + 2] < 120) green++;
    }
    expect(
      magenta,
      layout.id + " must display the source artwork",
    ).toBeGreaterThan(5);
    expect(green, layout.id + " must retain source detail").toBeGreaterThan(0);
    hashes.push(
      createHash("sha256").update(out.toBuffer("image/png")).digest("hex"),
    );
  }
  expect(new Set(hashes).size).toBe(47);
});
it("persists selection without changing the editor artwork and previews the chosen layout explicitly", async () => {
  const p = createProject("actual-source"),
    q = applyCommands(
      p,
      [{ type: "set-visualization", layoutId: "story" }],
      p.revision,
    );
  expect(q.width).toBe(p.width);
  expect(q.height).toBe(p.height);
  expect(q.nodes).toEqual(p.nodes);
  expect(decodeRecipe(encodeRecipe(q)).visualization).toEqual({
    layoutId: "story",
  });
  const original = await renderProject(p, async () => source(), {
    width: 160,
    height: 120,
  });
  const same = await renderProject(q, async () => source(), {
    width: 160,
    height: 120,
  });
  expect(same.canvas.toBuffer("image/png")).toEqual(
    original.canvas.toBuffer("image/png"),
  );
  const wrapped = await renderProject(q, async () => source(), {
    width: 160,
    height: 120,
    layoutId: "story",
    layoutWidth: 270,
  });
  expect([wrapped.canvas.width, wrapped.canvas.height]).toEqual([270, 480]);
  expect(wrapped.grid).toBeUndefined();
});
it("limits layout exports to still formats and integral one/two-times scale", () => {
  expect(
    exportSchema.parse({ format: "png", layoutId: "story", scale: 2 }).layoutId,
  ).toBe("story");
  expect(() =>
    exportSchema.parse({ format: "mp4", layoutId: "story" }),
  ).toThrow();
  expect(() =>
    exportSchema.parse({ format: "png", layoutId: "story", scale: 1.5 }),
  ).toThrow();
  expect(() =>
    exportSchema.parse({ format: "png", layoutId: "unknown" }),
  ).toThrow();
});
