import { it, expect } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { StudioStore } from "../src/server/store.js";
import { RenderPool } from "../src/server/render-pool.js";
it("renders the same saved source off the request thread and closes its workers", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-worker-")),
    ).init(),
    source = createCanvas(80, 60);
  source.getContext("2d").fillRect(10, 10, 30, 30);
  const asset = await store.importAsset({
      bytes: source.toBuffer("image/png"),
      name: "original.png",
    }),
    p = await store.create(asset.id),
    pool = new RenderPool(store.root, 1);
  try {
    let serviced = false;
    const timer = setTimeout(() => {
      serviced = true;
    }, 0);
    const frame = pool.render(p, { width: 80, height: 60 });
    const duplicate = pool.render(p, { width: 80, height: 60 });
    const abort = new AbortController();
    const stale = pool.render(p, { width: 90, height: 60 }, abort.signal);
    abort.abort();
    await expect(stale).rejects.toMatchObject({ name: "AbortError" });
    const result = await frame;
    expect(await duplicate).toBe(result);
    clearTimeout(timer);
    expect(serviced).toBe(true);
    expect(result.threadId).toBeGreaterThan(0);
    expect((await loadImage(result.png)).width).toBe(80);
    const again = await pool.render(p, { width: 80, height: 60 });
    expect(again).toBe(result);
    const size = { width: 600, height: 450 };
    const full = await pool.render(p, { ...size, time: 0, original: false });
    expect(await pool.render(p, size)).toBe(full);
    expect(await pool.render(p, { ...size, time: 1 })).not.toBe(full);
    expect(await pool.render(p, { ...size, targetNode: p.outputId })).not.toBe(
      full,
    );
    expect(await pool.render(p, { ...size, original: true })).not.toBe(full);
    const hover = structuredClone(p);
    hover.nodes[1].mode = "duotone";
    hover.nodes[1].params = {};
    expect(await pool.render(hover, size)).not.toBe(full);
    expect(await pool.render(p, size)).toBe(full);
  } finally {
    await pool.close();
  }
});
