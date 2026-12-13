import { expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { renderProject } from "../src/engine/render.js";
import { StudioStore } from "../src/server/store.js";
import { loopPatternSchema } from "../src/shared/model.js";
import {
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";

it.each(loopPatternSchema.options)(
  "loops %s on the glyph grid, including after a reverse seek",
  async (pattern) => {
    const root = await mkdtemp(join(tmpdir(), "ascii-loop-"));
    try {
      const store = await new StudioStore(root).init();
      const p = await store.create(undefined, undefined, pattern);
      const frame = async (time: number, reverse = false) => {
        const doc = applyCommands(
          p,
          [{ type: "set-animation", animation: { reverse, cycles: 2 } }],
          p.revision,
        );
        const result = await renderProject(
          doc,
          async () => {
            throw Error("unexpected media");
          },
          { width: 480, time },
        );
        return {
          image: result.canvas.toBuffer("image/png"),
          text: result.grid!.cells.map((c) => c.char).join(""),
        };
      };
      const start = await frame(0),
        mid = await frame(0.75);
      expect(start.text === mid.text).toBe(false);
      expect(
        start.image.equals((await frame(p.animation.duration)).image),
      ).toBe(true);
      expect(mid.image.equals((await frame(2.25, true)).image)).toBe(true);
      expect(decodeRecipe(encodeRecipe(p)).animation).toEqual(p.animation);
      expect(() =>
        applyCommands(
          p,
          [{ type: "set-animation", animation: { cycles: 1.5 } }],
          0,
        ),
      ).toThrow();
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);

it.each(["asciiStudio", "keycap"])(
  "applies motion to the %s material",
  async (mode) => {
    const root = await mkdtemp(join(tmpdir(), "ascii-material-"));
    try {
      const store = await new StudioStore(root).init();
      const p = applyCommands(
        await store.create(undefined, undefined, "wave"),
        [{ type: "set-style", mode }],
        0,
      );
      const frame = async (time: number) =>
        (
          await renderProject(
            p,
            async () => {
              throw Error("unexpected media");
            },
            { width: 320, time },
          )
        ).canvas.toBuffer("image/png");
      const start = await frame(0);
      expect(start.equals(await frame(1))).toBe(false);
      expect(start.equals(await frame(p.animation.duration))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
