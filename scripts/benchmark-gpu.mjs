import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ExportQueue } from "../dist/server/jobs.js";
import { StudioStore } from "../dist/server/store.js";
import { execFileAsync, probeVideo } from "../dist/server/media.js";

// Compare complete exports on identical inputs, including device startup,
// decode, GPU readback, encoding and publication. No personal library access.
const fullHd = process.argv.includes("--1080p");
const runs = Number(
  process.argv.find((arg) => arg.startsWith("--runs="))?.slice(7) ?? 1,
);
if (!Number.isInteger(runs) || runs < 1 || runs > 10)
  throw Error("Use --runs=1 through --runs=10");
const [width, height] = fullHd ? [1920, 1080] : [1280, 720];
const median = (values) => {
  const ordered = [...values].sort((a, b) => a - b);
  return (
    (ordered[Math.floor((runs - 1) / 2)] + ordered[Math.floor(runs / 2)]) / 2
  );
};
const root = await mkdtemp(join(tmpdir(), "ascii-gpu-"));
try {
  const store = await new StudioStore(root).init();
  const jobs = new ExportQueue(store);
  const background = await store.create(undefined, "Aurora", "aurora");
  const source = join(root, "test.mp4");
  await execFileAsync(
    process.env.FORM_FFMPEG || "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=${width}x${height}:rate=24:duration=2`,
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      source,
    ],
    { windowsHide: true },
  );
  const asset = await store.importAsset({ path: source });
  const video = await store.create(asset.id, "Video");
  console.log(
    `${width} x ${height}, 48 frames at 24 fps, ${runs} run(s) per mode`,
  );
  for (const project of [background, video]) {
    const results = { cpu: [], gpu: [] };
    let reference;
    for (let run = 0; run < runs; run++) {
      for (const acceleration of run % 2 ? ["gpu", "cpu"] : ["cpu", "gpu"]) {
        const start = performance.now();
        const job = await jobs.wait(
          (
            await jobs.start(project, {
              format: "mp4",
              duration: 2,
              fps: 24,
              acceleration,
              ...(fullHd ? { resolution: "1080p" } : {}),
            })
          ).id,
        );
        const elapsed = performance.now() - start;
        if (job.status !== "complete") throw Error(job.error);
        const meta = await probeVideo(job.result.path);
        if (
          meta.width !== width ||
          meta.height !== height ||
          meta.timestamps.length !== 48 ||
          meta.timestamps.some((time, i) => Math.abs(time - i / 24) > 0.0001) ||
          Math.abs(meta.duration - 2) > 0.05 ||
          meta.hasAudio !== (project === video)
        )
          throw Error("Unexpected dimensions, timeline or audio");
        // Verify moving content after compression and compare downsampled
        // frames without requiring identical H.264 bitstreams or hinting.
        const { stdout: frames } = await execFileAsync(
          process.env.FORM_FFMPEG || "ffmpeg",
          [
            "-v",
            "error",
            "-i",
            job.result.path,
            "-vf",
            "fps=2,scale=160:90:flags=area",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
          ],
          { windowsHide: true, encoding: "buffer" },
        );
        const stride = 160 * 90 * 3;
        if (
          frames.length !== stride * 4 ||
          frames.subarray(0, stride).equals(frames.subarray(stride, 2 * stride))
        )
          throw Error("Missing motion in the exported frames");
        if (!reference) reference = frames;
        const meanError =
          frames.reduce((sum, v, i) => sum + Math.abs(v - reference[i]), 0) /
          frames.length;
        if (meanError > 10)
          throw Error(
            "Export differs from the CPU reference by " +
              meanError.toFixed(2) +
              " levels per channel",
          );
        const record = {
          meanError: +meanError.toFixed(2),
          project: project.name,
          mode: acceleration,
          renderer: job.acceleration.renderer,
          encoder: job.acceleration.encoder,
          note: job.acceleration.note,
          ms: Math.round(elapsed),
          fps: +(48000 / elapsed).toFixed(1),
        };
        console.log(record);
        results[acceleration].push(record);
      }
    }
    const cpu = median(results.cpu.map((r) => r.ms));
    const gpu = median(results.gpu.map((r) => r.ms));
    const paths = new Set(
      results.gpu.map((r) => r.renderer + " + " + r.encoder),
    );
    console.log(project.name, "median ms", { cpu, preferGpu: gpu });
    if (paths.size !== 1 || paths.has("CPU + libx264"))
      console.log(
        "Hardware path changed or unavailable. Skipping speed comparison.",
      );
    else
      console.log(
        [...paths][0],
        "CPU time / preferred GPU time",
        (cpu / gpu).toFixed(2),
      );
  }
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
