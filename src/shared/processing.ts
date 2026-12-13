import { z } from "zod";
import { pointSchema, strokeSchema, regionSchema } from "./manual.js";
const num = (a: number, b: number, d: number) =>
    z.number().finite().min(a).max(b).default(d),
  bool = (d = false) => z.boolean().default(d),
  colour = (d = "#ffffff") =>
    z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .default(d),
  unit = (d: number) => num(0, 1, d);
export const levelChannelSchema = z
  .object({
    inputBlack: num(0, 254, 0),
    inputWhite: num(1, 255, 255),
    gamma: num(0.1, 10, 1),
    outputBlack: num(0, 255, 0),
    outputWhite: num(0, 255, 255),
  })
  .strict()
  .refine((v) => v.inputBlack < v.inputWhite, "Input black must precede white");
const curve = z
  .array(pointSchema)
  .min(2)
  .max(32)
  .refine(
    (points) => points.every((p, i) => i === 0 || p.x > points[i - 1].x),
    "Curve positions must increase",
  );
const channels = <T extends z.ZodType>(schema: T) =>
  z
    .object({
      rgb: schema.optional(),
      r: schema.optional(),
      g: schema.optional(),
      b: schema.optional(),
    })
    .strict();
export const processingSchema = z
  .object({
    motionPath:z.object({points:z.array(pointSchema).max(64).refine(v=>v.length!==1,'A motion path needs at least two points').default([])}).strict().optional(),
    palette:z.object({colors:z.array(z.string().regex(/^#[\da-f]{6}$/i)).min(2).max(16)}).strict().optional(),
    backdrop: z
      .object({
        mode: z.enum(["blur", "solid", "original", "none"]).default("none"),
        softness: num(0, 60, 8),
        opacity: num(0, 100, 100),
        color: colour("#000000"),
      })
      .strict()
      .optional(),
    intensity: z
      .object({
        coverage: num(0, 100, 100),
        hideShadows: num(0, 100, 0),
        brightness: num(-100, 100, 0),
        contrast: num(-100, 100, 0),
        opacity: num(0, 100, 100),
        blend: z
          .enum([
            "source-over",
            "overlay",
            "color-dodge",
            "screen",
            "lighter",
            "multiply",
            "difference",
          ])
          .default("source-over"),
      })
      .strict()
      .optional(),
    color: z
      .object({
        preset: z
          .enum([
            "none",
            "bw",
            "sepia",
            "warm",
            "cool",
            "vintage",
            "fade",
            "cyber",
          ])
          .default("none"),
        photoFilter: z
          .enum([
            "none",
            "warming85",
            "warming81",
            "cooling80",
            "cooling82",
            "red",
            "orange",
            "yellow",
            "green",
            "cyan",
            "blue",
            "violet",
            "magenta",
            "sepia",
            "deepRed",
            "deepBlue",
            "deepEmerald",
            "deepYellow",
            "underwater",
          ])
          .default("none"),
        tint: colour("#d2b67d"),
        tintOpacity: num(0, 100, 0),
        tintBlend: z
          .enum([
            "multiply",
            "overlay",
            "screen",
            "color",
            "hue",
            "saturation",
            "luminosity",
            "soft-light",
            "hard-light",
            "color-burn",
            "color-dodge",
          ])
          .default("multiply"),
        saturation: num(0, 200, 100),
        vibrance: num(-100, 100, 0),
        hue: num(-180, 180, 0),
        gradient: z
          .enum([
            "none",
            "mono",
            "fire",
            "ice",
            "sepia",
            "viridis",
            "magma",
            "sunset",
            "custom",
          ])
          .default("none"),
        stops: z
          .array(z.object({ at: unit(0), color: colour() }).strict())
          .min(2)
          .max(16)
          .refine(
            (v) => v.every((s, i) => i === 0 || s.at > v[i - 1].at),
            "Gradient stops must increase",
          )
          .optional(),
        grayscale: num(0, 100, 0),
        invert: bool(),
      })
      .strict()
      .optional(),
    blur: z
      .object({
        type: z
          .enum([
            "off",
            "gaussian",
            "lens",
            "tilt",
            "directional",
            "radial",
            "zoom",
            "glassy",
            "perspective",
            "progressive",
          ])
          .default("off"),
        radius: num(0, 100, 8),
        angle: num(-180, 360, 0),
        x: unit(0.5),
        y: unit(0.5),
        focus: unit(0.5),
        width: unit(0.2),
        strength: num(0, 100, 100),
        seed: num(0, 999999, 42),
      })
      .strict()
      .optional(),
    lights: z
      .object({
        enabled: bool(),
        items: z
          .array(
            z
              .object({
                x: unit(0.5),
                y: unit(0.5),
                radius: num(0.05, 1, 0.3),
                intensity: unit(0.8),
                color: colour(),
              })
              .strict(),
          )
          .max(4)
          .default([]),
      })
      .strict()
      .optional(),
    mask: z
      .object({
        enabled: bool(),
        invert: bool(),
        tool: z.enum(["freehand", "rectangle", "ellipse"]).default("freehand"),
        brushSize: num(1, 200, 30),
        showOverlay: bool(true),
        strokes: z.array(strokeSchema).max(128).default([]),
        shapes: z
          .array(
            regionSchema.safeExtend({ kind: z.enum(["rectangle", "ellipse"]) }),
          )
          .max(128)
          .default([]),
      })
      .strict()
      .optional(),
    motion: z
      .object({
        enabled: bool(),
        type: z.enum(["signature", "shimmer"]).default("signature"),
        pattern: z
          .enum([
            "wave",
            "ripple",
            "pulse",
            "left",
            "right",
            "top",
            "bottom",
            "diagonalDown",
            "diagonalUp",
          ])
          .default("wave"),
        speed: num(0, 5, 1),
        intensity: num(0, 100, 60),
        randomness: num(0, 100, 50),
        seed: num(0, 999999, 42),
      })
      .strict()
      .optional(),
    depth: z
      .object({
        enabled: bool(),
        assetId: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{1,80}$/)
          .optional(),
        sourceHash: z
          .string()
          .regex(/^[\da-f]{64}$/i)
          .optional(),
        sourceAssetId: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{1,80}$/)
          .optional(),
        parallax: num(0, 100, 40),
        speed: num(0, 100, 50),
        fog: num(0, 100, 0),
        falloff: num(0, 100, 0),
      })
      .strict()
      .optional(),
    levels: z
      .object({
        enabled: bool(),
        channels: channels(levelChannelSchema).default({}),
      })
      .strict()
      .optional(),
    curves: z
      .object({ enabled: bool(), channels: channels(curve).default({}) })
      .strict()
      .optional(),
  })
  .strict();
export type ProcessingSettings = z.infer<typeof processingSchema>;
export type ProcessingInput = z.input<typeof processingSchema>;
