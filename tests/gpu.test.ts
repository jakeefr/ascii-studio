import { it, expect, vi } from "vitest";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProject } from "../src/shared/project.js";
import { exportSchema } from "../src/shared/model.js";
import { renderProject } from "../src/engine/render.js";
import * as gpu from "../src/server/gpu-process.js";
import { glyphPlan } from "../src/engine/gpu-glyphs.js";
import { shouldAccelerate } from "../src/server/video-hardware.js";
import { ExportQueue } from "../src/server/jobs.js";
import { StudioStore } from "../src/server/store.js";

it("selects hardware by workload with explicit overrides and rejects still-image options", () => {
  expect(shouldAccelerate(undefined, 1280, 720, 48)).toBe(true);
  expect(shouldAccelerate("cpu", 1920, 1080, 120)).toBe(false);
  expect(shouldAccelerate("auto", 128, 72, 4)).toBe(false);
  expect(shouldAccelerate("gpu", 128, 72, 4)).toBe(true);
  expect(
    exportSchema.safeParse({ format: "png", acceleration: "gpu" }).success,
  ).toBe(false);
  expect(
    exportSchema.safeParse({ format: "mp4", acceleration: "invalid" }).success,
  ).toBe(false);
});

it("keeps unsupported graphs and controls on the CPU without dropping edits", () => {
  const p = createProject("image");
  const plan = () => glyphPlan(p, p.width, p.height);
  expect(plan()?.source).toBe("source");
  p.text.enabled = true;
  expect(plan()).toBeUndefined();
  p.text.enabled = false;
  p.nodes[1].params.edgeToggle = true;
  expect(plan()).toBeUndefined();
  p.nodes[1].params.edgeToggle = false;
  p.nodes[1].params.charPreset = "custom";
  p.nodes[1].params.customChars = "ABC";
  expect(plan()?.chars.join("")).toBe("ABC");
  p.crop = { ...p.crop, w: 0.5 };
  expect(plan()).toBeUndefined();
  expect(glyphPlan(p, p.width, p.height, "style")).toBeDefined();
});

it("restarts on CPU on device loss and releases GPU resources before publishing", async () => {
  const root = await mkdtemp(join(tmpdir(), "ascii-fallback-"));
  const close = vi.fn();
  const render = vi
    .fn()
    .mockResolvedValueOnce(Buffer.alloc(128 * 72 * 4))
    .mockRejectedValue(new Error("lost"));
  const create = vi
    .spyOn(gpu, "createGpuFrames")
    .mockResolvedValue({ render, close, adapter: "test" });
  try {
    const store = await new StudioStore(root).init();
    const p = await store.create(undefined, undefined, "wave");
    p.animation.duration = 1;
    p.animation.fps = 4;
    const queue = new ExportQueue(store);
    const result = await queue.wait(
      (await queue.start(p, { format: "gif", acceleration: "gpu", scale: 0.1 }))
        .id,
    );
    expect(result.status, result.error).toBe("complete");
    expect(result.acceleration).toMatchObject({
      renderer: "CPU",
      encoder: "gif",
      note: expect.stringContaining("Retried"),
    });
    expect(close).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledTimes(2);
    expect(await readdir(join(store.outputs, p.id))).toHaveLength(1);
    const cpu = await queue.wait(
      (await queue.start(p, { format: "gif", acceleration: "cpu", scale: 0.1 }))
        .id,
    );
    expect(cpu.status, cpu.error).toBe("complete");
    expect(create).toHaveBeenCalledOnce();
  } finally {
    create.mockRestore();
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
}, 30000);

// Hardware is optional in CI. With FORM_TEST_GPU=1 a missing GPU or failed
// shader is a failure, never a silently successful CPU fallback.
it
  .skipIf(process.env.FORM_TEST_GPU !== "1")
  .each(["wave", "aurora", "rain", "ripple", "studio", "extract"] as const)(
  "renders %s on real hardware and matches the reference",
  async (pattern) => {
    const p = createProject();
    p.width = 384;
    p.height = 216;
    p.nodes[0].mode = "gradient";
    p.nodes[0].params = { color1: "#bafa7a", color2: "#35afdc", angle: 32 };
    p.nodes[1].params.backdrop = "solid";
    const studio = pattern === "studio" || pattern === "extract";
    if (studio) {
      p.nodes[1].mode = "asciiStudio";
      p.nodes[1].params =
        pattern === "extract" ? { asciiPalette: "extract" } : {};
    }
    p.animation = {
      ...p.animation,
      pattern: studio ? "wave" : pattern,
      amount: 90,
      enabled: true,
    };
    const resolver = async () => {
      throw Error("Unexpected media");
    };
    const pixels = async (time: number, targetNode?: string) =>
      (await renderProject(p, resolver, { time, targetNode })).canvas
        .getContext("2d")
        .getImageData(0, 0, p.width, p.height).data;
    const renderer = await gpu.createGpuFrames(
      glyphPlan(p, p.width, p.height)!,
      new Set(),
    );
    try {
      const start = await renderer.render(await pixels(0, "source"), 0);
      const sample = await renderer.render(undefined, 0.73);
      expect(start.equals(sample)).toBe(false);
      expect(
        start.equals(await renderer.render(undefined, p.animation.duration)),
      ).toBe(true);
      const cpu = await pixels(0.73);
      const mean =
        sample.reduce((sum, v, i) => sum + Math.abs(v - cpu[i]), 0) /
        sample.length;
      expect(mean).toBeLessThan(6);
    } finally {
      renderer.close();
    }
  },
  60000,
);
