import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { loadRaster } from "../engine/raster.js";
import { canvas, resize } from "../engine/utils.js";
import { finishGeneration } from "../engine/generative-treatment.js";
import { generationPrompt } from "../shared/generative-presets.js";
import type { StudioStore } from "./store.js";
import { idSchema, type Asset } from "../shared/model.js";
import {
  inferenceOptionsSchema,
  generationDimensions,
  type InferenceJob,
  type Derivation,
} from "../shared/inference.js";
import {
  PythonBackend,
  type InferenceRequest,
  type InferenceProgress,
} from "./python-backend.js";
export type LocalBackend = {
  installed: boolean;
  busy: boolean;
  run: (
    request: InferenceRequest,
    progress: (event: InferenceProgress) => void,
    signal?: AbortSignal,
  ) => Promise<Record<string, unknown>>;
  close: () => Promise<void>;
  readiness?: () => Promise<{
    installed: boolean;
    depth: boolean;
    generation: boolean;
  }>;
  prepareRuntime?: (
    progress: (event: InferenceProgress) => void,
    signal?: AbortSignal,
  ) => Promise<void>;
};
export class InferenceQueue {
  private jobs = new Map<string, InferenceJob>();
  // Readers see the same durable state as subscribers while a write is pending.
  private published = new Map<string, InferenceJob>();
  private controls = new Map<string, AbortController>();
  private tail = Promise.resolve();
  private locks = new Map<string, Promise<unknown>>();
  private directory: string;
  private temporary: string;
  private closed = false;
  constructor(
    private store: StudioStore,
    private backend: LocalBackend = new PythonBackend(store.root),
    private onUpdate?: (job: InferenceJob) => void,
  ) {
    this.directory = join(store.data, "inference", "jobs");
    this.temporary = join(store.data, "inference", "temp");
  }
  async init() {
    await Promise.all([
      mkdir(this.directory, { recursive: true }),
      mkdir(this.temporary, { recursive: true }),
    ]);
    for (const name of await readdir(this.directory)) {
      if (!name.endsWith(".json")) continue;
      try {
        const id = idSchema.parse(name.slice(0, -5)),
          job = JSON.parse(
            await readFile(join(this.directory, name), "utf8"),
          ) as InferenceJob;
        if (job.id !== id) continue;
        job.options = inferenceOptionsSchema.parse(job.options);
        if (job.status === "queued" || job.status === "running") {
          job.status = "failed";
          job.phase = "interrupted";
          job.error =
            "The app restarted during local inference. Retry to start a fresh job.";
          await this.persist(job);
        }
        this.jobs.set(id, job);
        this.published.set(id, structuredClone(job));
      } catch {
        /* Damaged records stay on disk and cannot become fabricated results. */
      }
    }
    return this;
  }
  private async persist(job: InferenceJob) {
    job.updatedAt = new Date().toISOString();
    const snapshot = structuredClone(job);
    await this.store.atomic(
      join(this.directory, idSchema.parse(job.id) + ".json"),
      snapshot,
    );
    this.published.set(job.id, snapshot);
    try {
      this.onUpdate?.(structuredClone(snapshot));
    } catch {
      // A closed viewer cannot change or fail a persisted inference job.
    }
  }
  private async lock<T>(id: string, action: () => Promise<T>) {
    const previous = this.locks.get(id) || Promise.resolve(),
      next = previous.catch(() => {}).then(action);
    this.locks.set(id, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(id) === next) this.locks.delete(id);
    }
  }
  async get(id: string) {
    const job = this.published.get(idSchema.parse(id));
    if (!job) throw new Error("Inference job does not exist");
    return structuredClone(job);
  }
  list() {
    return [...this.published.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100)
      .map((j) => structuredClone(j));
  }
  async status() {
    const modelRoot = join(this.store.data, "models", "huggingface", "hub");
    const cached = async (repo: string, files: string[]) => {
      try {
        const directory = join(modelRoot, "models--" + repo.replace("/", "--")),
          revision = (
            await readFile(join(directory, "refs", "main"), "utf8")
          ).trim();
        if (!/^[a-f\d]{40,64}$/.test(revision)) return false;
        for (const file of files)
          if (!(await stat(join(directory, "snapshots", revision, file))).size)
            return false;
        return true;
      } catch {
        return false;
      }
    };
    return {
      installed: this.backend.installed,
      busy: this.backend.busy,
      depth: await cached("depth-anything/Depth-Anything-V2-Small-hf", [
        "model.safetensors",
        "preprocessor_config.json",
      ]),
      generation: await cached("black-forest-labs/FLUX.2-klein-4B", [
        "model_index.json",
        "transformer/diffusion_pytorch_model.safetensors",
        "text_encoder/model-00001-of-00002.safetensors",
        "text_encoder/model-00002-of-00002.safetensors",
      ]),
      generationNativeMaxEdge: 1024,
      largeOutputs: "2K and 4K are explicit local resizing of native AI output",
      cost: "Local inference; no model API or credits",
      ...(this.backend.readiness ? await this.backend.readiness() : {}),
    };
  }
  async start(raw: unknown) {
    if (this.closed) throw new Error("Inference queue is closed");
    const options = inferenceOptionsSchema.parse(raw);
    if (options.task === "generate")
      generationPrompt(options.presetId, options.prompt);
    let source: Asset | undefined,
      references: Asset[] = [];
    if (options.task !== "prepare") {
      source = await this.store.getAsset(options.assetId);
      if (source.role !== "source" || source.kind !== "image")
        throw new Error(
          "Choose an actual imported source image for local inference",
        );
      if (options.task === "generate") {
        for (const id of options.referenceIds) {
          const ref = await this.store.getAsset(id);
          if (ref.kind !== "image")
            throw new Error("Generation references must be images");
          references.push(ref);
        }
      }
    }
    const job: InferenceJob = {
      id: crypto.randomUUID(),
      task: options.task,
      status: "queued",
      phase: "queued",
      progress: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      options,
      sourceHash: source?.sha256,
      references: references.map((a) => ({ assetId: a.id, sha256: a.sha256 })),
    };
    this.jobs.set(job.id, job);
    const controller = new AbortController();
    this.controls.set(job.id, controller);
    await this.persist(job);
    this.tail = this.tail
      .catch(() => {})
      .then(() => this.run(job, source, references, controller));
    return structuredClone(job);
  }
  async cancel(id: string) {
    return this.lock(id, async () => {
      const job = this.jobs.get(idSchema.parse(id));
      if (!job) throw new Error("Inference job does not exist");
      if (job.status === "queued" || job.status === "running") {
        job.status = "cancelled";
        job.phase = "cancelled";
        this.controls.get(id)?.abort();
        await this.persist(job);
      }
      return structuredClone(job);
    });
  }
  private async run(
    job: InferenceJob,
    source: Asset | undefined,
    references: Asset[],
    controller: AbortController,
  ) {
    if (job.status === "cancelled" || this.closed) return;
    const output = join(this.temporary, job.id + ".png");
    try {
      const started = await this.lock(job.id, async () => {
        if (
          job.status === "cancelled" ||
          controller.signal.aborted ||
          this.closed
        )
          return false;
        job.status = "running";
        job.phase = "starting";
        await this.persist(job);
        return true;
      });
      if (!started) return;
      const options = job.options;
      const onProgress = (event: InferenceProgress) => {
        void this.lock(job.id, async () => {
          if (job.status !== "running") return;
          job.phase = event.phase;
          job.progress = Math.max(job.progress, Math.min(0.95, event.progress));
          await this.persist(job);
        }).catch(() => controller.abort());
      };
      if (options.task === "prepare" && this.backend.prepareRuntime)
        await this.backend.prepareRuntime(onProgress, controller.signal);
      let width = 0,
        height = 0;
      if (source) {
        [width, height] = generationDimensions(
          source.width,
          source.height,
          options.task === "generate" ? options.aspectRatio : undefined,
          options.task === "generate" && options.preview ? 320 : 1024,
        );
      }
      const request: InferenceRequest =
        options.task === "prepare"
          ? { id: job.id, task: "prepare", kind: options.kind }
          : {
              id: job.id,
              task: options.task,
              sources: [source!.path, ...references.map((r) => r.path)],
              output,
              ...(options.task === "generate"
                ? {
                    width,
                    height,
                    prompt: generationPrompt(options.presetId, options.prompt),
                    seed: options.seed,
                  }
                : {}),
            };
      const result = await this.backend.run(
        request,
        onProgress,
        controller.signal,
      );
      await this.lock(job.id, async () => {
        if (job.status === "cancelled" || controller.signal.aborted) return;
        if (options.task === "prepare") {
          job.result = { readiness: result };
        } else {
          if (
            typeof result.path !== "string" ||
            resolve(result.path) !== resolve(output)
          )
            throw new Error(
              "Inference worker returned an unexpected output path",
            );
          const bytes = await readFile(output),
            image = await loadRaster(bytes),
            nativeWidth = image.width,
            nativeHeight = image.height;
          if (
            options.task === "generate" &&
            (nativeWidth !== width || nativeHeight !== height)
          )
            throw new Error(
              "Native model dimensions do not match the requested render",
            );
          let published: Buffer = bytes;
          const original = canvas(nativeWidth, nativeHeight);
          original.getContext("2d").drawImage(image, 0, 0);
          const finished =
            options.task === "generate"
              ? finishGeneration(original, options.presetId)
              : { canvas: original, treatment: undefined };
          if (finished.treatment)
            published = await finished.canvas.encode("png");
          let finalWidth = nativeWidth,
            finalHeight = nativeHeight;
          if (options.task === "generate" && options.size !== "1k") {
            const multiplier = options.size === "2k" ? 2 : 4;
            finalWidth = nativeWidth * multiplier;
            finalHeight = nativeHeight * multiplier;
            published = await resize(
              finished.canvas,
              finalWidth,
              finalHeight,
              !finished.treatment,
            ).encode("png");
          }
          job.phase = "publishing";
          const asset = await this.store.importAsset({
            bytes: published,
            name:
              (options.task === "depth" ? "Depth" : "Generated") +
              "-" +
              job.id +
              ".png",
            role: options.task === "depth" ? "reference" : "source",
          });
          const derivation: Derivation = {
            jobId: job.id,
            task: options.task,
            model: String(result.model || "unknown"),
            ...(finished.treatment
              ? { postTreatment: finished.treatment }
              : {}),
            sourceAssetId: source!.id,
            sourceHash: source!.sha256,
            references: references.map((r) => ({
              assetId: r.id,
              sha256: r.sha256,
            })),
            ...(options.task === "generate"
              ? {
                  prompt: generationPrompt(options.presetId, options.prompt),
                  seed: options.seed,
                  ...(options.preview ? { preview: true } : {}),
                }
              : {}),
            nativeWidth,
            ...(options.task === "generate" && options.aspectRatio
              ? { aspectRatio: options.aspectRatio }
              : {}),
            nativeHeight,
            width: finalWidth,
            height: finalHeight,
            upscaled:
              finalWidth !== nativeWidth || finalHeight !== nativeHeight,
            createdAt: new Date().toISOString(),
          };
          await this.store.recordDerivation(asset.id, derivation);
          job.result = {
            assetId: asset.id,
            url: "/assets/" + asset.id,
            model: derivation.model,
            postTreatment: derivation.postTreatment,
            width: finalWidth,
            height: finalHeight,
            nativeWidth,
            nativeHeight,
            upscaled: derivation.upscaled,
            seconds:
              typeof result.seconds === "number" ? result.seconds : undefined,
            ...(options.task === "generate" && options.preview
              ? { preview: true }
              : {}),
          };
        }
        job.status = "complete";
        job.phase = "complete";
        job.progress = 1;
        await this.persist(job);
      });
    } catch (error) {
      await this.lock(job.id, async () => {
        if (job.status === "cancelled") return;
        job.status = "failed";
        job.phase = "failed";
        job.error = (error as Error).message;
        delete job.result;
        await this.persist(job);
      });
    } finally {
      this.controls.delete(job.id);
      const resolved = resolve(output);
      if (resolved.startsWith(resolve(this.temporary) + sep))
        await rm(resolved, { force: true });
    }
  }
  async close() {
    this.closed = true;
    for (const [id, control] of this.controls) {
      control.abort();
      const job = this.jobs.get(id);
      if (job && (job.status === "queued" || job.status === "running")) {
        job.status = "cancelled";
        job.phase = "cancelled";
        await this.persist(job);
      }
    }
    await this.backend.close();
    await this.tail.catch(() => {});
  }
}
