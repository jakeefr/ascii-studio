import { describe, it, expect } from "vitest";
import { mkdtemp, readFile, stat, rename, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { StudioStore } from "../src/server/store.js";
import { ExportQueue } from "../src/server/jobs.js";
import { execFileAsync, probeVideo } from "../src/server/media.js";
import { exportSchema } from "../src/shared/model.js";
import { fullHdFrame } from "../src/shared/output.js";
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "form-export-"));
  const store = await new StudioStore(root).init();
  const c = createCanvas(96, 64),
    x = c.getContext("2d");
  x.fillStyle = "#99cba9";
  x.fillRect(0, 0, 96, 64);
  const a = await store.importAsset({
    bytes: c.toBuffer("image/png"),
    name: "source.png",
  });
  const p = await store.create(a.id);
  return { root, store, p };
}
describe("verified exports", () => {
  it("fits Full HD to the project orientation and rejects conflicting export options", () => {
    expect(fullHdFrame({ width: 1280, height: 720 })).toMatchObject({
      width: 1920,
      height: 1080,
      padded: false,
    });
    expect(fullHdFrame({ width: 720, height: 1280 })).toMatchObject({
      width: 1080,
      height: 1920,
      padded: false,
    });
    expect(fullHdFrame({ width: 1200, height: 1200 })).toMatchObject({
      contentWidth: 1080,
      contentHeight: 1080,
      x: 420,
      y: 0,
    });
    for (const options of [
      { format: "mp4", scale: 2 },
      { format: "txt" },
      { format: "project" },
    ])
      expect(
        exportSchema.safeParse({ ...options, resolution: "1080p" }).success,
      ).toBe(false);
  });

  it("writes centered Full HD files without changing the project", async () => {
    const { store, p } = await setup();
    const queue = new ExportQueue(store);
    p.nodes[1].enabled = false;
    for (const format of ["png", "jpeg", "mp4", "gif"]) {
      const movie = format === "mp4" || format === "gif";
      const job = await queue.wait(
        (
          await queue.start(p, {
            format,
            resolution: "1080p",
            ...(movie ? { acceleration: "cpu", duration: 1, fps: 2 } : {}),
          })
        ).id,
      );
      expect(job.status, job.error).toBe("complete");
      expect(job.result).toMatchObject({ width: 1920, height: 1080 });
      if (movie) {
        expect(await probeVideo(job.result!.path)).toMatchObject({
          width: 1920,
          height: 1080,
        });
      } else {
        const file = await loadImage(job.result!.path);
        expect([file.width, file.height]).toEqual([1920, 1080]);
        const ctx = createCanvas(1920, 1080).getContext("2d");
        ctx.drawImage(file, 0, 0);
        const pixel = (x: number) => ctx.getImageData(x, 540, 1, 1).data;
        expect(pixel(50)[0]).toBeLessThan(20);
        expect(pixel(1870)[0]).toBeLessThan(20);
        expect(pixel(960)[0]).toBeGreaterThan(100);
        if (format === "png") expect(pixel(50)[3]).toBe(0);
      }
    }
    expect([p.width, p.height]).toEqual([96, 64]);
    const portrait = await store.create(undefined, "Portrait", "wave");
    portrait.width = 720;
    portrait.height = 1280;
    const job = await queue.wait(
      (
        await queue.start(portrait, {
          format: "mp4",
          resolution: "1080p",
          acceleration: "cpu",
          duration: 1,
          fps: 2,
        })
      ).id,
    );
    expect(job.status, job.error).toBe("complete");
    expect(await probeVideo(job.result!.path)).toMatchObject({
      width: 1080,
      height: 1920,
    });
  }, 90000);

  it("takes cadence and audio only from videos connected to the chosen output", async () => {
    const { root, store } = await setup(),
      a = join(root, "inactive.mp4"),
      b = join(root, "active.mp4");
    await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=96x64:rate=6:duration=1",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=1",
        "-shortest",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-y",
        a,
      ],
      { windowsHide: true },
    );
    await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=96x64:rate=10:duration=1.5",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-an",
        "-y",
        b,
      ],
      { windowsHide: true },
    );
    const first = await store.importAsset({ path: a }),
      second = await store.importAsset({ path: b });
    let p = await store.create(first.id);
    p = await store.update(
      p.id,
      [
        {
          type: "add-node",
          node: {
            id: "active-video",
            type: "source",
            assetId: second.id,
            params: {},
            enabled: true,
            position: { x: 0, y: 400 },
          },
        },
        { type: "connect", source: "active-video", target: "output" },
      ],
      0,
    );
    const q = new ExportQueue(store),
      job = await q.wait((await q.start(p, { format: "mp4" })).id);
    expect(job.status, job.error).toBe("complete");
    const meta = await probeVideo(job.result!.path);
    expect(meta.hasAudio).toBe(false);
    expect(meta.timestamps!.length).toBe(second.timestamps!.length);
    expect(Math.abs(meta.duration! - second.duration!)).toBeLessThan(0.15);
  });
  it("exports a genuine 4× 1080p still at 7680×4320 rather than silently capping it at 4096", async () => {
    const { store, p } = await setup();
    const doc = await store.update(
        p.id,
        [
          { type: "set-enabled", nodeId: "style", enabled: false },
          { type: "set-output", width: 1920, height: 1080 },
        ],
        0,
      ),
      q = new ExportQueue(store),
      job = await q.wait(
        (await q.start(doc, { format: "png", scale: 4, includeRecipe: false }))
          .id,
      );
    expect(job.status).toBe("complete");
    expect([job.result?.width, job.result?.height]).toEqual([7680, 4320]);
    const image = await loadImage(await readFile(job.result!.path));
    expect([image.width, image.height]).toEqual([7680, 4320]);
  });
  it("uses the requested JPEG matte and quality and can omit PNG recipe metadata", async () => {
    const { store, p } = await setup();
    const doc = await store.update(
      p.id,
      [{ type: "set-enabled", nodeId: "style", enabled: false }],
      p.revision,
    );
    // A transparent Shape gives a real alpha-bearing frame to flatten.
    const shape = await store.update(
        doc.id,
        [
          {
            type: "add-node",
            node: {
              id: "form",
              type: "shape",
              params: {},
              enabled: true,
              position: { x: 0, y: 0 },
            },
          },
          { type: "connect", source: "form", target: "output" },
        ],
        doc.revision,
      ),
      q = new ExportQueue(store);
    const job = await q.wait(
      (
        await q.start(shape, {
          format: "jpeg",
          matte: "#ff0000",
          jpegQuality: 100,
        })
      ).id,
    );
    expect(job.status).toBe("complete");
    const image = await loadImage(await readFile(job.result!.path)),
      c = createCanvas(image.width, image.height);
    c.getContext("2d").drawImage(image, 0, 0);
    const corner = c.getContext("2d").getImageData(0, 0, 1, 1).data;
    expect(corner[0]).toBeGreaterThan(240);
    expect(corner[1]).toBeLessThan(15);
    const plain = await q.wait(
      (await q.start(shape, { format: "png", includeRecipe: false })).id,
    );
    const { readPngRecipe } = await import("../src/server/png-recipe.js");
    expect(readPngRecipe(await readFile(plain.result!.path))).toBeUndefined();
  });
  it("uses each Flow output's own dimensions for native exports", async () => {
    const { store, p } = await setup();
    const doc = await store.update(
        p.id,
        [
          {
            type: "add-node",
            node: {
              id: "wide",
              type: "output",
              enabled: true,
              params: {},
              position: { x: 700, y: 500 },
            },
          },
          { type: "connect", source: "source", target: "wide" },
          {
            type: "set-output-settings",
            nodeId: "output",
            settings: { width: 80, height: 120 },
          },
          {
            type: "set-output-settings",
            nodeId: "wide",
            settings: { width: 240, height: 80 },
          },
        ],
        p.revision,
      ),
      queue = new ExportQueue(store);
    for (const [targetNode, expected] of [
      ["output", [80, 120]],
      ["wide", [240, 80]],
    ] as const) {
      const job = await queue.wait(
        (await queue.start(doc, { format: "png", targetNode })).id,
      );
      expect(job.status, job.error).toBe("complete");
      const image = await loadImage(job.result!.path);
      expect([image.width, image.height]).toEqual(expected);
    }
  });
  it("exports visualization wrappers at their own exact dimensions and preserves the editor project", async () => {
    const { store, p } = await setup(),
      queue = new ExportQueue(store);
    for (const [layoutId, format, scale, dimensions] of [
      ["landing-editorial", "png", 2, [4800, 3000]],
      ["story", "jpeg", 1, [1080, 1920]],
    ] as const) {
      const completed = await queue.wait(
        (await queue.start(p, { layoutId, format, scale })).id,
      );
      expect(completed.status, completed.error).toBe("complete");
      const image = await loadImage(completed.result!.path);
      expect([image.width, image.height]).toEqual(dimensions);
      expect([completed.result!.width, completed.result!.height]).toEqual(
        dimensions,
      );
    }
    expect(await store.get(p.id)).toEqual(p);
  });
  it("removes an output when cancellation races with the final move", async () => {
    const { store, p } = await setup();
    let id = "";
    const q = new (ExportQueue as any)(store, {
      publish: async (from: string, to: string) => {
        await rename(from, to);
        q.cancel(id);
      },
    });
    const job = await q.start(p, { format: "png" });
    id = job.id;
    await q.wait(id);
    await q.tail;
    expect((await q.get(id)).status).toBe("cancelled");
    expect(await readdir(join(store.outputs, p.id))).toEqual([]);
  });
  it("preserves irregular source frame timestamps", async () => {
    const { root, store } = await setup(),
      file = join(root, "variable.mp4");
    await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=96x64:rate=24:duration=1",
        "-vf",
        "select=eq(n\\,0)+eq(n\\,1)+eq(n\\,3)+eq(n\\,6)+eq(n\\,10)+eq(n\\,15)+eq(n\\,23)",
        "-fps_mode",
        "vfr",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        file,
      ],
      { windowsHide: true },
    );
    const a = await store.importAsset({ path: file }),
      p = await store.create(a.id),
      q = new ExportQueue(store);
    const done = await q.wait(
      (await q.start(p, { format: "mp4", mute: true })).id,
    );
    expect(done.status, done.error).toBe("complete");
    const metadata = await probeVideo(done.result!.path);
    expect(metadata.timestamps!.length).toBe(a.timestamps!.length);
    metadata.timestamps!.forEach((t, i) =>
      expect(Math.abs(t - a.timestamps![i])).toBeLessThan(0.001),
    );
  });
  it("writes real PNG and Unicode glyph data, and rejects unsupported final glyph graphs", async () => {
    const { store, p } = await setup();
    const q = new ExportQueue(store);
    const job = await q.start(p, { format: "png", scale: 2 });
    const done = await q.wait(job.id);
    expect(done.status).toBe("complete");
    const img = await loadImage(done.result!.path);
    expect([img.width, img.height]).toEqual([192, 128]);
    const data = await q.wait((await q.start(p, { format: "json" })).id);
    const parsed = JSON.parse(await readFile(data.result!.path, "utf8"));
    expect(parsed.format).toBe("ascii-studio/glyph-grid");
    expect(parsed.revision).toBe(0);
    expect(
      (await q.list()).some((j) => j.id === data.id && j.status === "complete"),
    ).toBe(true);
    const changed = await store.update(
      p.id,
      [{ type: "set-text", text: { enabled: true, content: "Overlay" } }],
      0,
    );
    const failed = await q.wait((await q.start(changed, { format: "txt" })).id);
    expect(failed.status).toBe("failed");
    expect(failed.error).toMatch(/glyph|character/i);
    expect(failed.result).toBeUndefined();
  });
  it("preserves native video cadence and its audio instead of screen-recording the preview", async () => {
    const { root, store } = await setup();
    const file = join(root, "with-audio.mp4");
    await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=96x64:rate=12:duration=1",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=1",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        file,
      ],
      { windowsHide: true },
    );
    const a = await store.importAsset({ path: file });
    const p = await store.create(a.id);
    const q = new ExportQueue(store);
    const done = await q.wait((await q.start(p, { format: "mp4" })).id);
    expect(done.status, done.error).toBe("complete");
    const metadata = await probeVideo(done.result!.path);
    expect(metadata.hasAudio).toBe(true);
    expect(metadata.timestamps).toHaveLength(a.timestamps!.length);
    expect(metadata.duration).toBeCloseTo(1, 1);
    metadata.timestamps.forEach((t, i) =>
      expect(Math.abs(t - a.timestamps![i])).toBeLessThan(0.001),
    );
  });
  it("holds a single still at the requested cadence and renders motion frame by frame", async () => {
    const { store, p } = await setup();
    const q = new ExportQueue(store);
    for (const animated of [false, true]) {
      p.animation.enabled = animated;
      p.animation.amount = 100;
      p.animation.speed = 1;
      const done = await q.wait(
        (await q.start(p, { format: "mp4", duration: 1, fps: 8 })).id,
      );
      expect(done.status, done.error).toBe("complete");
      const meta = await probeVideo(done.result!.path);
      expect(meta.timestamps).toHaveLength(8);
      expect(meta.duration).toBeCloseTo(1, 2);
      meta.timestamps!.forEach((time, i) => expect(time).toBeCloseTo(i / 8, 4));
      const hashes = await execFileAsync(
        "ffmpeg",
        ["-v", "error", "-i", done.result!.path, "-f", "framemd5", "-"],
        { encoding: "utf8", windowsHide: true },
      );
      const frames = hashes.stdout
        .split("\n")
        .filter((line) => line.startsWith("0,"))
        .map((line) => line.split(",").at(-1));
      expect(frames).toHaveLength(8);
      if (animated) expect(new Set(frames).size).toBeGreaterThan(1);
    }
  });
  it.each(["mp4", "gif"] as const)(
    "encodes distinct ASCII frames at the requested cadence in %s",
    async (format) => {
      const { store } = await setup();
      const p = await store.create(undefined, "Loop", "wave");
      p.animation.duration = 1;
      p.animation.fps = 10;
      const queue = new ExportQueue(store);
      const job = await queue.wait(
        (await queue.start(p, { format, scale: 0.25 })).id,
      );
      expect(job.status, job.error).toBe("complete");
      const { stdout } = await execFileAsync(
        "ffmpeg",
        ["-v", "error", "-i", job.result!.path, "-f", "framemd5", "-"],
        { encoding: "utf8", windowsHide: true },
      );
      const frames = stdout
        .split("\n")
        .filter((line) => line.startsWith("0,"))
        .map((line) => line.split(",").at(-1));
      expect(frames).toHaveLength(10);
      expect(new Set(frames).size).toBe(10);
    },
  );
  it("cancels queued jobs without publishing partial files", async () => {
    const { store, p } = await setup();
    const q: any = new ExportQueue(store);
    const job = await q.start(p, { format: "mp4", duration: 3, fps: 30 });
    q.cancel(job.id);
    const done = await q.wait(job.id);
    expect(done.status).toBe("cancelled");
    expect(done.result).toBeUndefined();
  });
});
