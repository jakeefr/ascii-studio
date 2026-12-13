import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { buildApp } from "../dist/server/app.js";

const root = await mkdtemp(join(tmpdir(), "ascii-benchmark-"));
const { app, token, store, jobs } = await buildApp({
  root,
  bootstrapDemo: true,
});
try {
  const [project] = await store.list();
  const samples = new Map();
  const measure = async (label, work) => {
    const start = performance.now();
    const result = await work();
    if (!samples.has(label)) samples.set(label, []);
    samples.get(label).push(Math.round(performance.now() - start));
    return result;
  };
  const preview = async (time = 0) => {
    const response = await app.inject({
      url: "/api/projects/" + project.id + "/preview?width=1440&time=" + time,
      headers: { authorization: "Bearer " + token },
    });
    if (response.statusCode !== 200) throw Error(response.body);
    return response.rawPayload;
  };
  const render = async (options = {}) => {
    let job = await jobs.start(project, {
      format: "png",
      includeRecipe: options.format ? undefined : false,
      ...options,
    });
    while (["queued", "running"].includes(job.status)) {
      await delay(2);
      job = await jobs.get(job.id);
    }
    if (job.status !== "complete") throw Error(job.error);
    return job.result;
  };
  console.log(
    project.name,
    project.nodes.map((n) => n.mode),
    project.animation.enabled,
  );
  await preview(1); // Warm up the worker and font library on a different frame.
  for (let i = 2; i <= 4; i++)
    await measure("New PNG", () => render({ time: i }));
  const png = await measure("New preview", () => preview());
  console.log("PNG SHA256", createHash("sha256").update(png).digest("hex"));
  for (let i = 0; i < 5; i++) {
    const result = await measure("PNG after preview", () => render());
    if (!png.equals(await readFile(result.path)))
      throw Error("Preview and export differ");
    await measure("Repeat preview", () => preview());
  }
  if (process.argv.includes("--video")) {
    await measure("Still MP4 24 frames", () =>
      render({ format: "mp4", duration: 1, fps: 24 }),
    );
    project.animation.enabled = true;
    await measure("Animated MP4 24 frames", () =>
      render({ format: "mp4", duration: 1, fps: 24 }),
    );
  }
  for (const [name, times] of samples)
    console.log(
      name,
      times,
      "median ms:",
      [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)],
    );
} finally {
  await app.close();
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
