import { it, expect } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { buildApp } from "../src/server/app.js";
it("publishes a decoded inference result through the authenticated API and retains source provenance", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-ai-api-")),
    backend = {
      installed: true,
      busy: false,
      readiness: async () => ({
        installed: true,
        depth: true,
        generation: true,
      }),
      run: async (r: any) => {
        const c = createCanvas(32, 24),
          x = c.getContext("2d");
        x.fillStyle = "#999";
        x.fillRect(0, 0, 32, 24);
        await writeFile(r.output, c.toBuffer("image/png"));
        return {
          path: r.output,
          model: "simulated-api-test-depth",
          width: 32,
          height: 24,
        };
      },
      close: async () => {},
    };
  const { app, store, token } = await buildApp({
      root,
      inferenceBackend: backend,
    }),
    headers = { authorization: "Bearer " + token };
  try {
    const source = await store.importAsset({
      bytes: createCanvas(32, 24).toBuffer("image/png"),
      name: "attached.png",
    });
    expect(
      (await app.inject({ url: "/api/ai/status", headers })).json(),
    ).toMatchObject({ depth: true, generation: true });
    const response = await app.inject({
      method: "POST",
      url: "/api/ai/jobs",
      headers,
      payload: { task: "depth", assetId: source.id },
    });
    expect(response.statusCode).toBe(200);
    const id = response.json().id;
    let job: any;
    for (let i = 0; i < 100; i++) {
      job = (await app.inject({ url: "/api/ai/jobs/" + id, headers })).json();
      if (job.status === "complete" || job.status === "failed") break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(job.status).toBe("complete");
    expect(job.sourceHash).toBe(source.sha256);
    const preview = await app.inject({
      url: "/api/ai/results/" + id + "/preview",
      headers,
    });
    expect(preview.statusCode).toBe(200);
    expect((await loadImage(preview.rawPayload)).width).toBe(32);
    expect((await store.getAsset(job.result.assetId)).role).toBe("reference");
    const ref = await store.importAsset({
      bytes: createCanvas(10, 10).toBuffer("image/png"),
      name: "reference.png",
      role: "reference",
    });
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/ai/jobs",
          headers,
          payload: { task: "depth", assetId: ref.id },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await app.inject({ url: "/api/ai/presets", headers })).json().presets,
    ).toHaveLength(171);
  } finally {
    await app.close();
  }
});
