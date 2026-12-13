import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { renderProject } from "../src/engine/render.js";
const source = () => {
  const c = createCanvas(180, 110);
  c.getContext("2d").fillStyle = "#294b65";
  c.getContext("2d").fillRect(0, 0, 180, 110);
  return c;
};
async function render(text = {}) {
  let p = createProject("actual");
  p.width = 180;
  p.height = 110;
  p = applyCommands(
    p,
    [
      { type: "set-enabled", nodeId: "style", enabled: false },
      {
        type: "set-text",
        text: {
          enabled: true,
          content: "Type is form",
          size: 18,
          x: 50,
          y: 50,
          ...text,
        },
      },
    ],
    0,
  );
  return { p, out: await renderProject(p, async () => source()) };
}
it.each([
  { font: "Georgia" },
  { italic: true },
  { tracking: 25 },
  { opacity: 25 },
  { lineHeight: 2, content: "First\nSecond" },
  { shadow: { enabled: false } },
  { shadow: { color: "#ff0000", opacity: 100, blur: 1, x: 3, y: 3 } },
])("renders actual rich text settings %j", async (text) => {
  const base = await render(
      text.lineHeight ? { content: "First\nSecond" } : {},
    ),
    changed = await render(text);
  expect(changed.out.canvas.toBuffer("image/png")).not.toEqual(
    base.out.canvas.toBuffer("image/png"),
  );
  expect(decodeRecipe(encodeRecipe(changed.p)).text).toMatchObject(text);
});
it("opacity zero leaves the actual source unchanged and rejects invalid font/tracking settings", async () => {
  const { out, p } = await render({ opacity: 0 });
  expect(out.canvas.toBuffer("image/png")).toEqual(
    source().toBuffer("image/png"),
  );
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-text", text: { tracking: 500 } }],
      p.revision,
    ),
  ).toThrow();
  expect(() =>
    applyCommands(
      p,
      [{ type: "set-text", text: { font: "unregistered arbitrary font" } }],
      p.revision,
    ),
  ).toThrow();
});
