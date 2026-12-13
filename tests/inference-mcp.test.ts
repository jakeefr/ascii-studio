import { beforeAll, afterAll, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { buildApp } from "../src/server/app.js";
import type { InferenceJob } from "../src/shared/inference.js";
let service: Awaited<ReturnType<typeof buildApp>>,
  client: Client,
  sourceId: string,
  referenceId: string,
  sourceHash: string;
const received: { url: string; body: unknown }[] = [],
  modelRequests: any[] = [];
async function call(name: string, args: Record<string, unknown> = {}) {
  const result: any = await client.callTool({ name, arguments: args });
  expect(
    result.isError,
    result.content?.find((b: any) => b.type === "text")?.text,
  ).not.toBe(true);
  return result;
}
async function job(name: string, args: Record<string, unknown>) {
  return JSON.parse((await call(name, args)).content[0].text) as InferenceJob;
}
async function complete(id: string) {
  let current: InferenceJob;
  for (let i = 0; i < 200; i++) {
    current = await job("get_ai_job", { jobId: id });
    if (["complete", "failed", "cancelled"].includes(current.status)) {
      expect(current.status, current.error).toBe("complete");
      return current;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("Simulated inference did not finish");
}
beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), "form-inference-mcp-"));
  service = await buildApp({
    root,
    inferenceBackend: {
      installed: true,
      busy: false,
      close: async () => {},
      readiness: async () => ({
        installed: true,
        depth: true,
        generation: true,
      }),
      run: async (request, event, signal) => {
        modelRequests.push(structuredClone(request));
        event({ phase: "simulated MCP test worker", progress: 0.5 });
        if (String(request.prompt).includes("wait for cancellation"))
          await new Promise<void>((_resolve, reject) => {
            if (signal?.aborted) reject(new Error("cancelled"));
            else
              signal?.addEventListener(
                "abort",
                () => reject(new Error("cancelled")),
                { once: true },
              );
          });
        if (request.task === "prepare")
          return { depth: true, generation: true };
        const canvas = createCanvas(
          request.task === "generate" ? Number(request.width) : 80,
          request.task === "generate" ? Number(request.height) : 60,
        );
        canvas.getContext("2d").fillRect(0, 0, canvas.width, canvas.height);
        await writeFile(String(request.output), canvas.toBuffer("image/png"));
        return { path: request.output, model: "simulated-mcp-test-worker" };
      },
    },
  });
  service.app.addHook("preHandler", async (req) => {
    if (req.method === "POST" && req.url.startsWith("/api/ai/jobs"))
      received.push({ url: req.url, body: structuredClone(req.body) });
  });
  await service.app.listen({ host: "127.0.0.1", port: 0 });
  const port = (service.app.server.address() as any).port,
    entry = resolve(
      process.env.FORM_TEST_COMPILED_MCP
        ? "dist/mcp/index.js"
        : "src/mcp/index.ts",
    );
  client = new Client({ name: "inference-mcp-integration", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: entry.endsWith(".ts") ? ["--import", "tsx", entry] : [entry],
      cwd: process.cwd(),
      env: {
        ...process.env,
        FORM_ROOT: root,
        FORM_PORT: String(port),
      } as Record<string, string>,
      stderr: "pipe",
    }),
  );
  const source = await service.store.importAsset({
    bytes: createCanvas(80, 60).toBuffer("image/png"),
    name: "actual-attachment.png",
  });
  const reference = await service.store.importAsset({
    bytes: createCanvas(40, 40).toBuffer("image/png"),
    name: "creative-reference.png",
    role: "reference",
  });
  sourceId = source.id;
  sourceHash = source.sha256;
  referenceId = reference.id;
});
afterAll(async () => {
  await client?.close();
  await service?.app.close();
});
it("starts preparation through actual stdio MCP and sends a plain task object", async () => {
  const started = await job("prepare_local_ai", { kind: "depth" });
  expect(started.task).toBe("prepare");
  expect((await complete(started.id)).result?.readiness?.depth).toBe(true);
  expect(received.at(-1)?.body).toEqual({ task: "prepare", kind: "depth" });
});
it("estimates depth through actual stdio MCP with exact source provenance", async () => {
  const started = await job("estimate_depth", { assetId: sourceId }),
    done = await complete(started.id);
  expect(done.sourceHash).toBe(sourceHash);
  expect(done.result?.assetId).toBeTruthy();
  expect(received.at(-1)?.body).toEqual({ task: "depth", assetId: sourceId });
  expect(modelRequests.at(-1).sources).toEqual([
    (await service.store.getAsset(sourceId)).path,
  ]);
});
it("generates, polls and returns actual inline PNG bytes through MCP using a simulated worker", async () => {
  const options = {
    assetId: sourceId,
    referenceIds: [referenceId],
    presetId: "1bit-dither",
    seed: 47,
    size: "1k",
    aspectRatio: "9:16",
    prompt: "Keep the attached scene. Hard black-and-white marks.",
  };
  const started = await job("generate_image", options),
    done = await complete(started.id);
  expect(received.at(-1)?.body).toEqual({ task: "generate", ...options });
  expect(done.sourceHash).toBe(sourceHash);
  expect(done.result?.postTreatment).toBe("one-bit-dither");
  expect(modelRequests.at(-1).sources).toEqual([
    (await service.store.getAsset(sourceId)).path,
    (await service.store.getAsset(referenceId)).path,
  ]);
  const preview = await call("render_ai_result", { jobId: done.id }),
    block = preview.content.find((b: any) => b.type === "image");
  const image = await loadImage(Buffer.from(block.data, "base64"));
  expect([image.width, image.height]).toEqual([576, 1024]);
  expect(
    (await service.store.getAsset(done.result!.assetId!)).derivations?.at(-1)
      ?.sourceHash,
  ).toBe(sourceHash);
  expect((await service.store.getAsset(sourceId)).sha256).toBe(sourceHash);
});
it("cancels an actual MCP-started job with an empty JSON body", async () => {
  const started = await job("generate_image", {
    assetId: sourceId,
    prompt: "wait for cancellation",
  });
  const cancelled = await job("cancel_ai_job", { jobId: started.id });
  expect(cancelled.status).toBe("cancelled");
  expect(received.at(-1)).toEqual({
    url: "/api/ai/jobs/" + started.id + "/cancel",
    body: {},
  });
  expect(
    (await job("get_ai_job", { jobId: started.id })).result,
  ).toBeUndefined();
});
