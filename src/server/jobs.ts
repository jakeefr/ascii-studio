import { createGpuFrames } from "./gpu-process.js";
import { glyphPlan, type GpuFrames } from "../engine/gpu-glyphs.js";
import {
  hardwareEncoder,
  software,
  shouldAccelerate,
  videoCodec,
} from "./video-hardware.js";
import {
  mkdir,
  writeFile,
  rename,
  readFile,
  rm,
  readdir,
} from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { type Canvas, ImageData } from "@napi-rs/canvas";
import {
  exportSchema,
  idSchema,
  type Project,
  type ExportOptions,
  type Job,
  type Asset,
} from "../shared/model.js";
import { renderProject, type AssetResolver } from "../engine/render.js";
import { exportGlyphs } from "../engine/glyphs.js";
import { canvas } from "../engine/utils.js";
import type { RenderPool } from "./render-pool.js";
import type { StudioStore } from "./store.js";
import { assetResolver } from "./resolver.js";
import { fullHdFrame, outputSettings } from "../shared/output.js";
import { connectedNodes } from "../shared/source.js";
import { loadLocalFonts } from "../engine/fonts.js";
import { attachPngRecipe } from "./png-recipe.js";
import { encodeRecipe } from "../shared/project.js";
import {
  STILL_MAX_EDGE,
  STILL_MAX_PIXELS,
  VIDEO_MAX_EDGE,
  GIF_MAX_EDGE,
  GIF_MAX_PIXELS,
} from "../shared/limits.js";
const mime: Record<string, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  mp4: "video/mp4",
  gif: "image/gif",
  txt: "text/plain",
  html: "text/html",
  svg: "image/svg+xml",
  json: "application/json",
  md: "text/markdown",
  project: "application/json",
};
export class ExportQueue {
  private jobs = new Map<string, Job>();
  private controls = new Map<
    string,
    { cancelled: boolean; children: Set<ChildProcess> }
  >();
  private tail: Promise<void> = Promise.resolve();
  constructor(
    private store: StudioStore,
    private io: {
      renderer?: Pick<RenderPool, "render">;
      publish?: (from: string, to: string) => Promise<void>;
    } = {},
  ) {}
  async start(project: Project, raw: unknown): Promise<Job> {
    const options = exportSchema.parse(raw),
      job: Job = {
        id: crypto.randomUUID(),
        projectId: project.id,
        revision: project.revision,
        status: "queued",
        progress: 0,
        format: options.format,
        createdAt: new Date().toISOString(),
      };
    this.jobs.set(job.id, job);
    this.controls.set(job.id, { cancelled: false, children: new Set() });
    await this.persist(job);
    const p = structuredClone(project);
    this.tail = this.tail.catch(() => {}).then(() => this.run(job, p, options));
    return structuredClone(job);
  }
  private async persist(j: Job) {
    await this.store.atomic(join(this.store.data, "jobs", j.id + ".json"), j);
  }
  async get(id: string): Promise<Job> {
    idSchema.parse(id);
    if (this.jobs.has(id)) return structuredClone(this.jobs.get(id)!);
    const j: Job = JSON.parse(
      await readFile(join(this.store.data, "jobs", id + ".json"), "utf8"),
    );
    if (["running", "queued"].includes(j.status)) {
      j.status = "failed";
      j.error = "Export interrupted when the service stopped. Run it again.";
    }
    return j;
  }
  cancel(id: string) {
    const job = this.jobs.get(id),
      control = this.controls.get(id);
    if (!job) throw new Error("Unknown or inactive job");
    if (job.status === "complete" || job.status === "failed")
      return structuredClone(job);
    if (control) {
      control.cancelled = true;
      for (const child of control.children) child.kill();
    }
    job.status = "cancelled";
    delete job.result;
    void this.persist(job).catch(() => {});
    return structuredClone(job);
  }
  async list(): Promise<Job[]> {
    const files = await readdir(join(this.store.data, "jobs"));
    return (
      await Promise.all(
        files
          .filter((f) => f.endsWith(".json"))
          .map((f) => this.get(f.slice(0, -5))),
      )
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async wait(id: string): Promise<Job> {
    for (let i = 0; i < 2400; i++) {
      const j = await this.get(id);
      if (["complete", "failed", "cancelled"].includes(j.status)) return j;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("Export is still running");
  }
  private async run(job: Job, p: Project, o: ExportOptions) {
    let publishedPath: string | undefined;
    const control = this.controls.get(job.id)!;
    const temp = resolve(this.store.data, "temp", job.id),
      tempRoot = resolve(this.store.data, "temp");
    if (!temp.startsWith(tempRoot + sep))
      throw new Error("Invalid temporary export path");
    const check = () => {
      if (control.cancelled) throw new Error("Export cancelled");
    };
    try {
      check();
      await loadLocalFonts(this.store.root);
      job.status = "running";
      await this.persist(job);
      await mkdir(temp, { recursive: true });
      const native = outputSettings(p, o.targetNode);
      const sourceScale = o.layoutId
        ? Math.min(o.scale, 4096 / Math.max(native.width, native.height))
        : o.scale;
      const hd = o.resolution === "1080p" ? fullHdFrame(native) : undefined;
      const width = hd?.contentWidth ?? Math.round(native.width * sourceScale),
        height = hd?.contentHeight ?? Math.round(native.height * sourceScale);
      const edge = ["mp4", "gif"].includes(o.format)
        ? VIDEO_MAX_EDGE
        : STILL_MAX_EDGE;
      if (
        width < 16 ||
        height < 16 ||
        width > edge ||
        height > edge ||
        (o.format !== "project" && width * height > STILL_MAX_PIXELS)
      )
        throw new Error(
          `Export dimensions must be 16–${edge} pixels and fit the local 64 megapixel memory budget. Choose a smaller scale.`,
        );
      const ext =
        o.format === "project"
          ? "ascii.json"
          : o.format === "jpeg"
            ? "jpg"
            : o.format;
      const name = `${p.name.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 50) || "study"}-r${p.revision}-${job.id.slice(0, 6)}.${ext}`;
      const working = join(temp, "render." + ext);
      let resultWidth = hd?.width ?? width,
        resultHeight = hd?.height ?? height;
      const renderPng = async (time: number) => {
        const options = { width, height, time, targetNode: o.targetNode };
        if (this.io.renderer && width * height <= 16_000_000)
          return (await this.io.renderer.render(p, options)).png;
        const frame = await renderProject(
          p,
          assetResolver(this.store),
          options,
        );
        return frame.canvas.toBuffer("image/png");
      };
      const savePng = async (png: Buffer) => {
        check();
        await writeFile(
          working,
          o.includeRecipe === false
            ? png
            : attachPngRecipe(png, encodeRecipe(p)),
        );
      };
      if (o.format === "png" && !o.layoutId && !hd?.padded) {
        await savePng(await renderPng(o.time));
      } else if (o.format === "project") {
        await writeFile(working, JSON.stringify(await this.store.portable(p)));
      } else if (["mp4", "gif"].includes(o.format)) {
        if (
          o.format === "gif" &&
          (width > GIF_MAX_EDGE ||
            height > GIF_MAX_EDGE ||
            width * height > GIF_MAX_PIXELS)
        )
          throw new Error(
            "GIF exports are limited to 2048px and 4 megapixels. Choose a smaller scale.",
          );
        const ids = [
            ...new Set(
              connectedNodes(p, o.targetNode || p.outputId)
                .filter((n) => n.type === "source" && n.assetId)
                .map((n) => n.assetId!),
            ),
          ],
          sources = await Promise.all(ids.map((id) => this.store.getAsset(id)));
        const primary =
          sources.find((a) => a.id === p.primaryVideoId) ||
          sources.find((a) => a.kind === "video");
        const duration =
          o.duration || primary?.duration || p.animation.duration;
        if (duration > 300 || (o.format === "gif" && duration > 15))
          throw new Error(
            o.format === "gif"
              ? "GIF loops must be at most 15 seconds."
              : "Video export is limited to five minutes.",
          );
        const fps = o.fps || primary?.fps || p.animation.fps;
        let times: number[];
        if (primary?.timestamps?.length && !o.fps) {
          const start = primary.timestamps[0];
          times = primary.timestamps
            .map((t) => t - start)
            .filter((t) => t < duration - 0.00001);
        } else
          times = Array.from(
            { length: Math.ceil(duration * fps) },
            (_, i) => i / fps,
          );
        if (
          !times.length ||
          times.length > 18000 ||
          resultWidth * resultHeight * times.length > 12e9
        )
          throw new Error(
            "This export exceeds the local frame budget. Reduce resolution or duration.",
          );
        // Any effect may use the clock, even with global animation off.
        const staticFrame =
          !primary &&
          !p.animation.enabled &&
          !connectedNodes(p, o.targetNode || p.outputId).some(
            (n) =>
              n.enabled &&
              (n.type === "effect" ||
                n.processing?.depth?.enabled ||
                n.processing?.motion?.enabled),
          );
        // Fit whole glyph cycles to an explicit still export length. Never
        // retime connected videos or mutate the saved project.
        const animation = p.animation;
        const clip =
          !primary &&
          animation.enabled &&
          animation.pattern &&
          animation.pattern !== "pulse" &&
          duration !== animation.duration
            ? { ...p, animation: { ...animation, duration } }
            : p;

        const regular = times.every((t, i) => Math.abs(t - i / fps) < 0.000001);
        const accelerated = shouldAccelerate(
          o.acceleration,
          width,
          height,
          times.length,
        );
        const plan =
          accelerated && !staticFrame && regular
            ? glyphPlan(clip, width, height, o.targetNode)
            : undefined;
        // Each attempt owns its decoder streams. A device failure must replay
        // from frame zero, with the same audio mapping and timing.
        const encode = async (hardware: boolean, retry = false) => {
          check();
          // Probe video hardware while the separate renderer initializes.
          const encoderReady =
            hardware && o.format === "mp4" && width >= 160 && height >= 120
              ? hardwareEncoder()
              : software;
          let gpu: GpuFrames | undefined;
          let note = retry ? "Hardware failed. Retried on CPU." : undefined;
          if (hardware && plan) {
            try {
              gpu = await createGpuFrames(plan, control.children);
            } catch {
              note = "WebGPU unavailable. Using CPU rendering.";
            }
          } else if (hardware && !plan) {
            note = staticFrame
              ? "Static artwork renders once."
              : !regular
                ? "Using CPU to preserve variable timing."
                : "Using CPU for this effect stack.";
          } else if (!hardware && !retry && o.acceleration !== "cpu")
            note = "Small export. Using CPU.";
          const encoder = await encoderReady;
          job.acceleration = {
            renderer: gpu ? "WebGPU" : "CPU",
            adapter: gpu?.adapter,
            encoder: o.format === "gif" ? "gif" : encoder.name,
            note,
          };
          job.progress = 0;
          // Same-size video can go straight from the decoder to WebGPU.
          const direct =
            gpu &&
            primary &&
            primary.width === width &&
            primary.height === height &&
            !native.background &&
            sources.length === 1;
          const streams = new Map<string, ReturnType<typeof frameStream>>();
          for (const a of sources)
            if (a.kind === "video")
              streams.set(
                a.id,
                frameStream(a, width, height, control.children, !!direct),
              );
          const still = assetResolver(this.store);
          type Frame = Canvas | Uint8ClampedArray;
          const state = new Map<
            string,
            { index: number; current?: Frame; next: IteratorResult<Frame> }
          >();
          const frameAt = async (id: string, time: number) => {
            const stream = streams.get(id);
            if (!stream) return still(id, time);
            const a = sources.find((a) => a.id === id)!;
            let s = state.get(id);
            if (!s) {
              s = { index: -1, next: await stream.next() };
              state.set(id, s);
            }
            const stamps = a.timestamps || [];
            const at = (index: number) =>
              (stamps[index] ?? index / (a.fps || 24)) - (stamps[0] || 0);
            while (
              s.next &&
              !s.next.done &&
              (s.index < 0 || at(s.index + 1) <= time + 0.000001)
            ) {
              s.current = s.next.value;
              s.index++;
              s.next = await stream.next();
            }
            if (!s.current) throw new Error("Video decoder returned no frames");
            return s.current;
          };
          const resolver: AssetResolver = async (id, time) => {
            const frame = await frameAt(id, time);
            if (frame instanceof Uint8ClampedArray)
              throw Error("Expected a canvas frame");
            return frame;
          };
          const report = async (i: number) => {
            job.progress = Math.round(((i + 1) / times.length) * 88);
            if (i % 10 === 0) await this.persist(job);
          };
          async function* frames() {
            for (const [i, time] of times.entries()) {
              check();
              const out = await renderProject(clip, resolver, {
                width,
                height,
                time,
                targetNode: o.targetNode,
              });
              check();
              yield out.canvas;
              await report(i);
            }
          }
          async function* rgba() {
            if (gpu && plan) {
              let uploaded = false;
              for (const [i, time] of times.entries()) {
                check();
                let data: Uint8ClampedArray | undefined;
                if (direct && primary) {
                  const raw = await frameAt(primary.id, time);
                  if (!(raw instanceof Uint8ClampedArray))
                    throw Error("Expected a raw video frame");
                  data = raw;
                } else if (primary || !uploaded) {
                  const frame = await renderProject(clip, resolver, {
                    width,
                    height,
                    time,
                    targetNode: plan.source,
                  });
                  data = frame.canvas
                    .getContext("2d")
                    .getImageData(0, 0, width, height).data;
                  uploaded = true;
                }
                const pixels = await gpu.render(data, time);
                check();
                yield pixels;
                await report(i);
              }
              return;
            }
            for await (const frame of frames()) {
              const pixels = frame
                .getContext("2d")
                .getImageData(0, 0, width, height).data;
              yield Buffer.from(
                pixels.buffer,
                pixels.byteOffset,
                pixels.byteLength,
              );
            }
          }
          try {
            check();
            const args = ["-v", "error", "-y", ...(encoder.input ?? [])];
            let input: AsyncIterable<Buffer> | undefined;
            if (staticFrame) {
              await writeFile(join(temp, "still.png"), await renderPng(0));
              args.push(
                "-framerate",
                String(fps),
                "-i",
                join(temp, "still.png"),
              );
            } else if (regular) {
              // Pipe regular frames with backpressure, bypassing PNG and temp files.
              args.push(
                "-f",
                "rawvideo",
                "-pixel_format",
                "rgba",
                "-video_size",
                width + "x" + height,
                "-framerate",
                String(fps),
                "-i",
                "pipe:0",
              );
              input = rgba();
            } else {
              // Preserve irregular source timestamps using the concat demuxer.
              const manifest: string[] = [];
              let i = 0;
              for await (const frame of frames()) {
                const file = "frame-" + String(i).padStart(6, "0") + ".png";
                await writeFile(join(temp, file), frame.toBuffer("image/png"));
                const d =
                  i < times.length - 1
                    ? times[i + 1] - times[i]
                    : Math.max(0.001, duration - times[i]);
                manifest.push(
                  "file '" + file + "'",
                  "option framerate 1000000",
                  "duration " + d.toFixed(9),
                );
                i++;
              }
              await writeFile(
                join(temp, "frames.txt"),
                manifest.join("\n") + "\n",
              );
              args.push(
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                join(temp, "frames.txt"),
              );
            }
            check();
            const repeat =
              staticFrame && times.length > 1
                ? "loop=loop=" + (times.length - 1) + ":size=1:start=0,"
                : "";
            const padding = hd?.padded
              ? `pad=${hd.width}:${hd.height}:${hd.x}:${hd.y}:color=black`
              : "";
            if (o.format === "mp4") {
              if (primary?.hasAudio && !o.mute) args.push("-i", primary.path);
              args.push("-map", "0:v:0");
              if (primary?.hasAudio && !o.mute)
                args.push("-map", "1:a:0", "-c:a", "aac");
              else args.push("-an");
              const finalFrameDuration = Math.max(
                0.001,
                duration - times.at(-1)!,
              );
              args.push(
                "-vf",
                repeat +
                  (padding || "pad=ceil(iw/2)*2:ceil(ih/2)*2:color=black") +
                  (encoder.upload ?? ""),
                ...videoCodec(encoder),
                "-enc_time_base",
                "1:1000000",
                "-fps_mode",
                "passthrough",
                "-bsf:v",
                `setts=duration=${finalFrameDuration.toFixed(9)}/TB`,
                "-video_track_timescale",
                "90000",
                "-t",
                String(duration),
                "-movflags",
                "+faststart",
                working,
              );
              resultWidth = Math.ceil(resultWidth / 2) * 2;
              resultHeight = Math.ceil(resultHeight / 2) * 2;
            } else
              args.push(
                "-filter_complex",
                repeat +
                  (padding ? padding + "," : "") +
                  "split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer",
                "-loop",
                "0",
                working,
              );
            await runEncoder(args, control.children, check, input);
          } finally {
            gpu?.close();
            for (const stream of streams.values())
              await stream.return(undefined);
          }
        };
        try {
          await encode(accelerated);
        } catch (error) {
          check();
          if (
            !job.acceleration ||
            (job.acceleration.renderer === "CPU" &&
              !job.acceleration.encoder.startsWith("h264_"))
          )
            throw error;
          await encode(false, true);
        }
        check();
      } else {
        const out = await renderProject(p, assetResolver(this.store), {
          width,
          height,
          time: o.time,
          targetNode: o.targetNode,
          layoutId: o.layoutId,
          layoutScale: o.scale,
        });
        resultWidth = hd?.width ?? out.canvas.width;
        resultHeight = hd?.height ?? out.canvas.height;
        check();
        if (o.format === "png") {
          const frame = hd?.padded
            ? canvas(resultWidth, resultHeight)
            : out.canvas;
          if (hd?.padded)
            frame.getContext("2d").drawImage(out.canvas, hd.x, hd.y);
          await savePng(frame.toBuffer("image/png"));
        } else if (o.format === "jpeg") {
          const matte = canvas(resultWidth, resultHeight),
            x = matte.getContext("2d");
          x.fillStyle = o.matte || "#080808";
          x.fillRect(0, 0, resultWidth, resultHeight);
          x.drawImage(out.canvas, hd?.x ?? 0, hd?.y ?? 0);
          await writeFile(
            working,
            matte.toBuffer("image/jpeg", o.jpegQuality ?? 92),
          );
        } else {
          if (!out.grid)
            throw new Error(
              "Character export requires an eligible glyph output: remove raster effects, text, crop and compositions, or explicitly export the glyph node.",
            );
          await writeFile(
            working,
            exportGlyphs(
              out.grid,
              o.format,
              {
                projectId: p.id,
                revision: p.revision,
                nodeId: o.targetNode || p.outputId,
                time: o.time,
              },
              o.glyphs,
            ),
          );
        }
      }
      check();
      const folder = join(this.store.outputs, p.id);
      await mkdir(folder, { recursive: true });
      const final = join(folder, name);
      await (this.io.publish || rename)(working, final);
      publishedPath = final;
      check();
      job.result = {
        path: final,
        url: `/outputs/${p.id}/${encodeURIComponent(name)}`,
        mime: mime[o.format],
        width: resultWidth,
        height: resultHeight,
      };
      job.status = "complete";
      job.progress = 100;
      await this.persist(job);
    } catch (e) {
      job.status = control.cancelled ? "cancelled" : "failed";
      job.error = control.cancelled ? undefined : (e as Error).message;
      delete job.result;
      await this.persist(job);
    } finally {
      if (job.status !== "complete" && publishedPath)
        await rm(publishedPath, { force: true }).catch(() => {});
      for (const child of control.children) child.kill();
      await rm(temp, { recursive: true, force: true }).catch(() => {});
      this.controls.delete(job.id);
    }
  }
}
async function* frameStream(
  a: Asset,
  maxW: number,
  maxH: number,
  children: Set<ChildProcess>,
  raw: boolean,
) {
  const ratio = Math.min(1, maxW / a.width, maxH / a.height),
    w = Math.max(1, Math.round(a.width * ratio)),
    h = Math.max(1, Math.round(a.height * ratio));
  const child = spawn(
    process.env.FORM_FFMPEG || "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      a.path,
      "-an",
      "-vf",
      `scale=${w}:${h}`,
      "-fps_mode",
      "passthrough",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "pipe:1",
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  children.add(child);
  let error = "";
  child.stderr!.on(
    "data",
    (d) => (error = (error + d.toString()).slice(-4000)),
  );
  let spawnError: Error | undefined;
  child.on("error", (e) => {
    spawnError = e;
  });
  const exit = new Promise<number | null>((r) => child.on("close", r));
  const frameBytes = w * h * 4;
  // Pipe chunks can split a frame anywhere. Copy every byte exactly once.
  let pixels = new Uint8ClampedArray(frameBytes);
  let filled = 0;
  try {
    for await (const chunk of child.stdout!) {
      let offset = 0;
      while (offset < chunk.length) {
        const count = Math.min(chunk.length - offset, frameBytes - filled);
        pixels.set(chunk.subarray(offset, offset + count), filled);
        offset += count;
        filled += count;
        if (filled !== frameBytes) continue;
        filled = 0;
        if (raw) {
          // The timestamp resolver retains the current and next frames.
          const complete = pixels;
          pixels = new Uint8ClampedArray(frameBytes);
          yield complete;
          continue;
        }
        const frame = canvas(w, h);
        frame.getContext("2d").putImageData(new ImageData(pixels, w, h), 0, 0);
        yield frame;
      }
    }
    const code = await exit;
    if (spawnError) throw spawnError;
    if (code !== 0) throw new Error("Video decode failed: " + error);
  } finally {
    child.kill();
    children.delete(child);
  }
}
async function runEncoder(
  args: string[],
  children: Set<ChildProcess>,
  check: () => void,
  input?: AsyncIterable<Buffer>,
) {
  check();
  const child = spawn(process.env.FORM_FFMPEG || "ffmpeg", args, {
    windowsHide: true,
    stdio: [input ? "pipe" : "ignore", "ignore", "pipe"],
  });
  children.add(child);
  let error = "";
  child.stderr!.on(
    "data",
    (d) => (error = (error + d.toString()).slice(-4000)),
  );
  const finished = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      children.delete(child);
      if (code === 0) resolve();
      else reject(new Error("Encoding failed: " + error));
    });
  });
  if (!input) return finished;
  // Wait for the pipe and encoder to close before reusing the output path.
  const send = pipeline(input, child.stdin!).catch((error) => {
    child.kill();
    throw error;
  });
  const [encoded, streamed] = await Promise.allSettled([finished, send]);
  if (streamed.status === "rejected" && streamed.reason?.code !== "EPIPE")
    throw streamed.reason;
  if (encoded.status === "rejected") throw encoded.reason;
  if (streamed.status === "rejected") throw streamed.reason;
}
