import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ExportQueue } from "../dist/server/jobs.js";
import { StudioStore } from "../dist/server/store.js";
import { execFileAsync, probeVideo } from "../dist/server/media.js";

// Compare complete exports on identical inputs, including device startup,
// decode, GPU readback, encoding and publication. No personal library access.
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
      "testsrc2=size=1280x720:rate=24:duration=2",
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
  const results = [];
  for (const project of [background, video]) {
    let reference;
    for (const acceleration of ["cpu", "gpu"]) {
      const start = performance.now();
      const job = await jobs.wait(
        (
          await jobs.start(project, {
            format: "mp4",
            duration: 2,
            fps: 24,
            acceleration,
          })
        ).id,
      );
      const elapsed = performance.now() - start;
      if (job.status !== "complete") throw Error(job.error);
      const meta = await probeVideo(job.result.path);
      if (
        meta.width !== 1280 ||
        meta.height !== 720 ||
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
        ...job.acceleration,
        ms: Math.round(elapsed),
        fps: +(48000 / elapsed).toFixed(1),
      };
      console.log(record);
      results.push(record);
    }
    console.log(
      project.name,
      "CPU time / preferred GPU time",
      (results.at(-2).ms / results.at(-1).ms).toFixed(2),
    );
  }
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
