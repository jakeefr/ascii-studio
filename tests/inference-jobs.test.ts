import { it, expect } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { StudioStore } from "../src/server/store.js";
import { InferenceQueue } from "../src/server/inference-jobs.js";
import type { InferenceJob } from "../src/shared/inference.js";
it("keeps an immediately cancelled job cancelled when its queue turn begins", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-ai-cancel-")),
    ).init(),
    source = await store.importAsset({
      bytes: createCanvas(30, 30).toBuffer("image/png"),
      name: "source.png",
    });
  const queue = await new InferenceQueue(store, {
    installed: true,
    busy: false,
    run: async (_r, _p, signal) =>
      new Promise((_resolve, reject) => {
        if (signal?.aborted) reject(new Error("cancelled"));
        else
          signal?.addEventListener(
            "abort",
            () => reject(new Error("cancelled")),
            { once: true },
          );
      }),
    close: async () => {},
  }).init();
  try {
    const job = await queue.start({ task: "depth", assetId: source.id });
    await queue.cancel(job.id);
    await new Promise((r) => setTimeout(r, 50));
    expect((await queue.get(job.id)).status).toBe("cancelled");
    expect((await queue.get(job.id)).result).toBeUndefined();
  } finally {
    await queue.close();
  }
});
async function done(queue: InferenceQueue, id: string) {
  for (let i = 0; i < 200; i++) {
    const job = await queue.get(id);
    if (["complete", "failed", "cancelled"].includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("Job did not finish");
}
it("retains real output bytes with exact source hashes and explicit native/upscaled dimensions", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-ai-job-")),
    ).init(),
    c = createCanvas(120, 80);
  c.getContext("2d").fillRect(0, 0, 60, 80);
  const source = await store.importAsset({
    bytes: c.toBuffer("image/png"),
    name: "actual.png",
  });
  let request: any;
  const queue = await new InferenceQueue(store, {
    installed: true,
    busy: false,
    run: async (r: any, event: any) => {
      request = r;
      event({ phase: "generating", progress: 0.7 });
      const result = createCanvas(r.width, r.height);
      result.getContext("2d").fillRect(4, 4, 20, 20);
      await writeFile(r.output, result.toBuffer("image/png"));
      return {
        path: r.output,
        model: "test-model",
        width: r.width,
        height: r.height,
        seconds: 0.1,
      };
    },
    close: async () => {},
  }).init();
  try {
    const started = await queue.start({
        task: "generate",
        assetId: source.id,
        prompt: "Keep this source, quiet ink",
        size: "2k",
        seed: 42,
      }),
      job = await done(queue, started.id);
    expect(job.status).toBe("complete");
    expect(request.sources).toEqual([source.path]);
    expect(job.sourceHash).toBe(source.sha256);
    expect(job.result).toMatchObject({ upscaled: true, width: 2048 });
    expect(job.result!.nativeWidth).toBeLessThanOrEqual(1024);
    const result = await store.getAsset(job.result!.assetId!);
    expect(result.derivations?.[0]).toMatchObject({
      sourceHash: source.sha256,
      nativeWidth: request.width,
      upscaled: true,
    });
    expect((await store.getAsset(source.id)).sha256).toBe(source.sha256);
    const previewStarted = await queue.start({
      task: "generate",
      assetId: source.id,
      prompt: "Keep the source in a quick model preview",
      preview: true,
    });
    const preview = await done(queue, previewStarted.id);
    expect(preview.status).toBe("complete");
    expect(request.width).toBe(320);
    expect(preview.result).toMatchObject({
      preview: true,
      width: 320,
      upscaled: false,
    });
    expect(
      (await store.getAsset(preview.result!.assetId!)).derivations?.[0].preview,
    ).toBe(true);
  } finally {
    await queue.close();
  }
});
it("fails model errors without publishing a result", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-ai-error-")),
    ).init(),
    source = await store.importAsset({
      bytes: createCanvas(30, 30).toBuffer("image/png"),
      name: "source.png",
    });
  const queue = await new InferenceQueue(store, {
    installed: true,
    busy: false,
    run: async () => {
      throw new Error("Model unavailable");
    },
    close: async () => {},
  }).init();
  try {
    const job = await done(
      queue,
      (await queue.start({ task: "depth", assetId: source.id })).id,
    );
    expect(job.status).toBe("failed");
    expect(job.result).toBeUndefined();
    expect(job.error).toContain("Model unavailable");
  } finally {
    await queue.close();
  }
});
it("announces persisted job changes as isolated snapshots without letting a disconnected viewer fail inference", async () => {
  const store = await new StudioStore(
    await mkdtemp(join(tmpdir(), "form-ai-events-")),
  ).init();
  const updates: InferenceJob[] = [];
  const queue = await new InferenceQueue(
    store,
    {
      installed: true,
      busy: false,
      run: async () => ({ depth: true }),
      close: async () => {},
    },
    (job: InferenceJob) => {
      updates.push(structuredClone(job));
      job.phase = "viewer mutation";
      throw new Error("Viewer disconnected");
    },
  ).init();
  try {
    const job = await done(
      queue,
      (await queue.start({ task: "prepare", kind: "depth" })).id,
    );
    expect(job.status).toBe("complete");
    expect(updates.some((j) => j.status === "queued")).toBe(true);
    expect(updates.at(-1)?.status).toBe("complete");
    expect(job.phase).not.toBe("viewer mutation");
  } finally {
    await queue.close();
  }
});
