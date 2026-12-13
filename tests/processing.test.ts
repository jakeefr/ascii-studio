import { describe, it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { processingSchema } from "../src/shared/processing.js";
import { processFrame } from "../src/engine/processing.js";
import {
  createProject,
  applyCommands,
  encodeRecipe,
  decodeRecipe,
} from "../src/shared/project.js";
const source = () => {
  const c = createCanvas(80, 60),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 80, 60);
  g.addColorStop(0, "#164581");
  g.addColorStop(1, "#ebd19a");
  x.fillStyle = g;
  x.fillRect(0, 0, 80, 60);
  return c;
};
describe("shared source-relative processing", () => {
  it("separates coverage density from opacity and hides source shadows rather than bright ink", () => {
    const source = createCanvas(32, 16),
      styled = createCanvas(32, 16),
      sx = source.getContext("2d"),
      tx = styled.getContext("2d");
    sx.fillStyle = "#000";
    sx.fillRect(0, 0, 32, 16);
    tx.fillStyle = "#fff";
    tx.fillRect(0, 0, 32, 16);
    const density = processFrame(styled, source, {
        intensity: { coverage: 50 },
      })
        .getContext("2d")
        .getImageData(0, 0, 32, 16).data,
      opacity = processFrame(styled, source, { intensity: { opacity: 50 } })
        .getContext("2d")
        .getImageData(0, 0, 32, 16).data;
    const values = new Set(Array.from(density).filter((_, i) => i % 4 === 0));
    expect(values.has(0)).toBe(true);
    expect(values.has(255)).toBe(true);
    expect(values.size).toBe(2);
    expect(opacity[0]).toBeGreaterThan(120);
    expect(opacity[0]).toBeLessThan(135);
    sx.fillStyle = "#fff";
    sx.fillRect(16, 0, 16, 16);
    const hidden = processFrame(styled, source, {
      intensity: { hideShadows: 50 },
    })
      .getContext("2d")
      .getImageData(0, 0, 32, 16).data;
    expect(hidden[3]).toBe(0);
    expect(hidden[20 * 4 + 3]).toBe(255);
  });
  it("retains partial source alpha through colour tint and photo filters", () => {
    const c = createCanvas(2, 1),
      x = c.getContext("2d");
    x.fillStyle = "rgba(80,120,160,.5)";
    x.fillRect(0, 0, 1, 1);
    const out = processFrame(
      c,
      c,
      { color: { tint: "#ffcc88", tintOpacity: 50, photoFilter: "warming85" } },
      1,
      0,
    )
      .getContext("2d")
      .getImageData(0, 0, 2, 1).data;
    expect(out[3]).toBe(x.getImageData(0, 0, 1, 1).data[3]);
    expect(out[7]).toBe(0);
  });
  it("inverts mask coverage without erasing the entire effect", () => {
    const c = source(),
      black = createCanvas(80, 60);
    black.getContext("2d").fillRect(0, 0, 80, 60);
    const out = processFrame(
        black,
        c,
        {
          mask: {
            enabled: true,
            invert: true,
            shapes: [{ kind: "ellipse", x: 0.25, y: 0.25, w: 0.5, h: 0.5 }],
          },
        },
        1,
        0,
      ),
      pixel = (a: any, x: number, y: number) =>
        Array.from(a.getContext("2d").getImageData(x, y, 1, 1).data);
    expect(pixel(out, 40, 30)).toEqual(pixel(c, 40, 30));
    expect(pixel(out, 0, 0)).toEqual([0, 0, 0, 255]);
  });
  it("preserves legacy projects and validates bounded structured settings", () => {
    const p = createProject("actual");
    expect(p.nodes[1].processing).toBeUndefined();
    const updated = applyCommands(
      p,
      [
        {
          type: "set-processing",
          nodeId: "style",
          settings: {
            lights: {
              enabled: true,
              items: [
                {
                  x: 0.5,
                  y: 0.5,
                  radius: 0.3,
                  intensity: 0.8,
                  color: "#ffffff",
                },
              ],
            },
          },
        },
      ],
      0,
    );
    expect(updated.nodes[1].processing?.lights?.items).toHaveLength(1);
    expect(decodeRecipe(encodeRecipe(updated)).nodes[1].processing).toEqual(
      updated.nodes[1].processing,
    );
    expect(() =>
      processingSchema.parse({
        lights: {
          enabled: true,
          items: Array.from({ length: 5 }, () => ({
            x: 0.5,
            y: 0.5,
            radius: 0.3,
            intensity: 0.8,
            color: "#ffffff",
          })),
        },
      }),
    ).toThrow();
    expect(() =>
      processingSchema.parse({ color: { arbitraryScript: "x" } }),
    ).toThrow();
  });
  it("keeps neutral processing byte-identical", () => {
    const a = source();
    expect(processFrame(a, a, {}, 1, 0).toBuffer("image/png")).toEqual(
      a.toBuffer("image/png"),
    );
  });
  it("applies channel levels without altering alpha or other channels", () => {
    const c = createCanvas(1, 1),
      x = c.getContext("2d");
    x.fillStyle = "rgba(100,80,60,.5)";
    x.fillRect(0, 0, 1, 1);
    const before = x.getImageData(0, 0, 1, 1).data,
      out = processFrame(
        c,
        c,
        {
          levels: {
            enabled: true,
            channels: {
              r: {
                inputBlack: 50,
                inputWhite: 150,
                gamma: 1,
                outputBlack: 0,
                outputWhite: 255,
              },
            },
          },
        },
        1,
        0,
      )
        .getContext("2d")
        .getImageData(0, 0, 1, 1).data;
    expect(out[0]).toBeGreaterThan(before[0]);
    expect(out[1]).toBe(before[1]);
    expect(out[3]).toBe(before[3]);
  });
  it("rejects non-monotonic curve positions and adjusts the selected channel", () => {
    expect(() =>
      processingSchema.parse({
        curves: {
          enabled: true,
          channels: {
            rgb: [
              { x: 1, y: 0 },
              { x: 0, y: 1 },
            ],
          },
        },
      }),
    ).toThrow();
    const c = source(),
      out = processFrame(
        c,
        c,
        {
          curves: {
            enabled: true,
            channels: {
              b: [
                { x: 0, y: 0.2 },
                { x: 1, y: 0.8 },
              ],
            },
          },
        },
        1,
        0,
      );
    expect(out.toBuffer("image/png")).not.toEqual(c.toBuffer("image/png"));
  });
  it("reveals the processed result only inside a source-relative mask", () => {
    const c = source(),
      effect = createCanvas(80, 60);
    effect.getContext("2d").fillRect(0, 0, 80, 60);
    const result = processFrame(
        effect,
        c,
        {
          mask: {
            enabled: true,
            shapes: [{ kind: "rectangle", x: 0.25, y: 0.25, w: 0.5, h: 0.5 }],
          },
        },
        1,
        0,
      ),
      pixel = (a: any, x: number, y: number) =>
        Array.from(a.getContext("2d").getImageData(x, y, 1, 1).data);
    expect(pixel(result, 0, 0)).toEqual(pixel(c, 0, 0));
    expect(pixel(result, 40, 30)).toEqual([0, 0, 0, 255]);
  });
  it("moves lighting in source coordinates and makes spatial animation deterministic", () => {
    const c = source(),
      settings = {
        lights: {
          enabled: true,
          items: [
            { x: 0.2, y: 0.5, radius: 0.3, intensity: 1, color: "#ffcc88" },
          ],
        },
        motion: {
          enabled: true,
          type: "shimmer",
          pattern: "ripple",
          speed: 1,
          intensity: 70,
          randomness: 30,
          seed: 42,
        },
      };
    const a = processFrame(c, c, settings as any, 1, 0.4),
      b = processFrame(c, c, settings as any, 1, 0.4),
      d = processFrame(c, c, settings as any, 1, 0.8);
    expect(a.toBuffer("image/png")).toEqual(b.toBuffer("image/png"));
    expect(a.toBuffer("image/png")).not.toEqual(d.toBuffer("image/png"));
  });
  it.each([
    "gaussian",
    "lens",
    "tilt",
    "directional",
    "radial",
    "zoom",
    "glassy",
    "perspective",
    "progressive",
  ])("%s blur changes source detail and preserves canvas size", (type) => {
    const c = source(),
      x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(35, 20, 10, 20);
    const out = processFrame(c, c, { blur: { type, radius: 8 } } as any, 1, 0);
    expect(out.width).toBe(c.width);
    expect(out.toBuffer("image/png")).not.toEqual(c.toBuffer("image/png"));
  });
});
