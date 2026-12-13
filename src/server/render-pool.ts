import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { existsSync } from "node:fs";
import type { Project } from "../shared/model.js";
import type { renderProject } from "../engine/render.js";
type Options = NonNullable<Parameters<typeof renderProject>[2]>;
type Result = { png: Buffer; revision: number; threadId: number };
type Task = {
  id: number;
  project: Project;
  options: Options;
  key: string;
  subscribers: number;
  promise: Promise<Result>;
  resolve: (v: Result) => void;
  reject: (e: Error) => void;
};
type Slot = { worker?: Worker; task?: Task };
export class RenderPool {
  private slots: Slot[];
  private queue: Task[] = [];
  private pending = new Map<string, Task>();
  private cache = new Map<string, Result>();
  private cacheBytes = 0;
  private next = 0;
  private closed = false;
  constructor(
    private root: string,
    count = 2,
  ) {
    this.slots = Array.from({ length: count }, () => ({}));
  }
  render(
    project: Project,
    options: Options = {},
    signal?: AbortSignal,
  ): Promise<Result> {
    if (this.closed) return Promise.reject(new Error("Renderer is closed"));
    if (signal?.aborted) return Promise.reject(signal.reason);
    // Hash the entire snapshot. A hover preview can share the saved revision
    // while having different parameters. Explicit targets also bypass crop/text.
    const key = createHash("sha256")
        .update(
          JSON.stringify([
            project,
            options.width,
            options.height,
            options.time ?? 0,
            options.targetNode,
            options.original ?? false,
            options.layoutId,
            options.layoutWidth,
            options.layoutScale,
          ]),
        )
        .digest("hex"),
      cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return Promise.resolve(cached);
    }
    // Reuse identical requests from the rail, canvas, or another tab.
    let task = this.pending.get(key);
    if (!task) {
      const { promise, resolve, reject } = Promise.withResolvers<Result>();
      task = {
        id: ++this.next,
        key,
        project: structuredClone(project),
        options,
        promise,
        resolve,
        reject,
        subscribers: 0,
      };
      this.pending.set(key, task);
      this.queue.push(task);
      const done = () => {
        if (this.pending.get(key) === task) this.pending.delete(key);
      };
      promise.then(done, done);
      this.pump();
    }
    const current = task;
    current.subscribers++;
    if (!signal) return current.promise;
    const cancel = () => {
      if (--current.subscribers) return;
      // Discard stale queued frames. An active worker can still serve a new subscriber.
      const index = this.queue.indexOf(current);
      if (index < 0) return;
      this.queue.splice(index, 1);
      this.pending.delete(key);
      current.reject(signal.reason);
    };
    signal.addEventListener("abort", cancel, { once: true });
    return current.promise.finally(() =>
      signal.removeEventListener("abort", cancel),
    );
  }
  private pump() {
    if (this.closed) return;
    this.queue.sort(
      (a, b) =>
        Number((b.options.width || 1000) > 400) -
          Number((a.options.width || 1000) > 400) || a.id - b.id,
    );
    for (const slot of this.slots) {
      if (slot.task || !this.queue.length) continue;
      slot.task = this.queue.shift()!;
      if (!slot.worker) {
        const production = new URL("./render-worker.js", import.meta.url),
          source = new URL("./render-worker.ts", import.meta.url);
        const worker = (slot.worker = new Worker(
          existsSync(production) ? production : source,
          {
            workerData: { root: this.root },
            execArgv: existsSync(production) ? [] : ["--import", "tsx"],
          },
        ));
        worker.on("message", (message) => {
          const task = slot.task;
          if (!task || message.id !== task.id) return;
          slot.task = undefined;
          if (message.error) task.reject(new Error(message.error));
          else if (!ArrayBuffer.isView(message.png))
            task.reject(
              new Error(
                "The render worker returned no image. Restart the studio and retry.",
              ),
            );
          else {
            const result = {
              png: Buffer.from(
                message.png.buffer,
                message.png.byteOffset,
                message.png.byteLength,
              ),
              revision: message.revision,
              threadId: message.threadId,
            };
            if (result.png.length <= 16e6) {
              this.cache.set(task.key, result);
              this.cacheBytes += result.png.length;
              while (this.cache.size > 96 || this.cacheBytes > 48e6) {
                const oldest = this.cache.keys().next().value!;
                this.cacheBytes -= this.cache.get(oldest)!.png.length;
                this.cache.delete(oldest);
              }
            }
            task.resolve(result);
          }
          this.pump();
        });
        worker.on("error", (error) => {
          slot.task?.reject(error);
          slot.task = undefined;
          if (slot.worker === worker) slot.worker = undefined;
          this.pump();
        });
        worker.on("exit", (code) => {
          if (slot.worker !== worker) return;
          slot.worker = undefined;
          if (slot.task) {
            slot.task.reject(new Error(`Preview worker exited (${code})`));
            slot.task = undefined;
          }
          this.pump();
        });
      }
      slot.worker.postMessage({
        id: slot.task.id,
        project: slot.task.project,
        options: slot.task.options,
      });
    }
  }
  async close() {
    this.closed = true;
    for (const task of this.queue) task.reject(new Error("Renderer closed"));
    this.queue = [];
    await Promise.all(
      this.slots.map(async (slot) => {
        slot.task?.reject(new Error("Renderer closed"));
        slot.task = undefined;
        if (slot.worker) await slot.worker.terminate();
      }),
    );
    this.cache.clear();
    this.cacheBytes = 0;
  }
}
