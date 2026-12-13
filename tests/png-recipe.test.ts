import { it, expect } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { attachPngRecipe, readPngRecipe } from "../src/server/png-recipe.js";
import {
  createProject,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StudioStore } from "../src/server/store.js";
import { ExportQueue } from "../src/server/jobs.js";
it("embeds a Unicode look without changing pixels or inventing original image bytes", async () => {
  const p = createProject("actual-original");
  p.text.content = "猫 • Café";
  const c = createCanvas(18, 12);
  c.getContext("2d").fillRect(2, 3, 7, 4);
  const png = c.toBuffer("image/png"),
    out = attachPngRecipe(png, encodeRecipe(p));
  const recipe = readPngRecipe(out)!;
  expect(decodeRecipe(recipe).text.content).toBe("猫 • Café");
  expect(decodeRecipe(recipe).nodes.some((n) => n.assetId)).toBe(false);
  expect((await loadImage(out)).width).toBe(18);
  const r = createCanvas(18, 12);
  r.getContext("2d").drawImage(await loadImage(out), 0, 0);
  expect(r.getContext("2d").getImageData(0, 0, 18, 12).data).toEqual(
    c.getContext("2d").getImageData(0, 0, 18, 12).data,
  );
  expect(readPngRecipe(png)).toBeUndefined();
  expect(readPngRecipe(attachPngRecipe(out, recipe))).toBe(recipe);
});
it("rejects corrupted or oversized recipe chunks", () => {
  const png = createCanvas(2, 2).toBuffer("image/png"),
    out = attachPngRecipe(png, encodeRecipe(createProject()));
  const broken = Buffer.from(out),
    at = broken.indexOf(Buffer.from("ascii:v1:"));
  broken[at + 10] ^= 1;
  expect(() => readPngRecipe(broken)).toThrow(
    /recipe.*checksum|checksum.*recipe/i,
  );
  expect(() => attachPngRecipe(png, "x".repeat(100001))).toThrow();
  expect(() => readPngRecipe(out.subarray(0, out.length - 9))).toThrow();
});
it("exports real PNG recipe metadata and identifies imported PNGs as flattened renders", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-png-")),
    ).init(),
    image = createCanvas(80, 60);
  image.getContext("2d").fillRect(0, 0, 80, 60);
  const source = await store.importAsset({
    bytes: image.toBuffer("image/png"),
    name: "original.png",
  });
  let p = await store.create(source.id);
  p = await store.update(p.id, [{ type: "set-style", mode: "duotone" }], 0);
  const q = new ExportQueue(store),
    job = await q.wait(
      (await q.start(p, { format: "png", includeRecipe: true })).id,
    );
  expect(job.status).toBe("complete");
  const png = await readFile(job.result!.path),
    code = readPngRecipe(png)!;
  expect(decodeRecipe(code).nodes.find((n) => n.type === "style")?.mode).toBe(
    "duotone",
  );
  const imported = await store.importAsset({
    bytes: png,
    name: "rendered.png",
  });
  expect(imported.embeddedRecipe).toBe(code);
  expect(imported.renderedSource).toBe(true);
  expect(imported.sha256).not.toBe(source.sha256);
});

it("reads recipes from the previous studio format", () => {
  const code = encodeRecipe(createProject());
  const data = JSON.parse(
    Buffer.from(code.slice("ascii:v1:".length), "base64url").toString(),
  );
  data.schema = "form-studio/recipe-v1";
  const legacy =
    "form:v1:" + Buffer.from(JSON.stringify(data)).toString("base64url");
  expect(decodeRecipe(legacy)).toEqual(decodeRecipe(code));
});
