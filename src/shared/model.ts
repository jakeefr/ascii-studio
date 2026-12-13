import { z } from "zod";
import { manualSchema } from "./manual.js";
import { pointSchema, regionSchema, strokeSchema } from "./manual.js";
import { processingSchema } from "./processing.js";
import type { Derivation } from "./inference.js";
import type { Params } from "./catalog.js";
import { LAYOUT_IDS } from "./layouts.js";
import { shapeSchema } from "./shapes.js";
import { STILL_MAX_EDGE } from "./limits.js";
import { glyphExportSchema } from "./glyph-export.js";
export const GRAPH_NODE_TYPES = [
  "source",
  "style",
  "effect",
  "blend",
  "text",
  "output",
  "color",
  "blur",
  "shape",
] as const;
export const BLEND_MODES = [
  "over",
  "screen",
  "multiply",
  "overlay",
  "difference",
  "lighten",
  "darken",
  "average",
] as const;
export const layoutIdSchema = z.enum(LAYOUT_IDS);
export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const positionSchema = z
  .object({
    x: z.number().finite().min(-1e6).max(1e6),
    y: z.number().finite().min(-1e6).max(1e6),
  })
  .strict();
export const paramsSchema = z.record(
  z.string(),
  z.union([z.string().max(1000), z.number().finite(), z.boolean()]),
);
const flowTextSchema = z
  .object({
    enabled: z.boolean(),
    content: z.string().max(500),
    size: z.number().min(1).max(40),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    color: z.string().regex(/^#[\da-f]{6}$/i),
    align: z.enum(["left", "center", "right"]),
    weight: z.enum(["400", "600", "800"]),
    font: z.union([z
      .enum([
        "Geist Sans",
        "Geist Mono",
        "Arial",
        "Georgia",
        "Times New Roman",
        "Courier New",
        "Segoe UI",
      ]),z.string().regex(/^FormFont-[a-f0-9]{32}$/)])
      .optional(),
    italic: z.boolean().optional(),
    tracking: z.number().min(-20).max(100).optional(),
    opacity: z.number().min(0).max(100).optional(),
    lineHeight: z.number().min(0.5).max(4).optional(),
    shadow: z
      .object({
        enabled: z.boolean().optional(),
        color: z
          .string()
          .regex(/^#[\da-f]{6}$/i)
          .optional(),
        opacity: z.number().min(0).max(100).optional(),
        blur: z.number().min(0).max(20).optional(),
        x: z.number().min(-20).max(20).optional(),
        y: z.number().min(-20).max(20).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const outputSettingsSchema = z
  .object({
    width: z.number().int().min(16).max(STILL_MAX_EDGE),
    height: z.number().int().min(16).max(STILL_MAX_EDGE),
    fit: z.enum(["contain", "cover", "stretch"]).optional(),
    background: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .optional(),
  })
  .strict();
export const nodeSchema = z
  .object({
    id: idSchema,
    type: z.enum(GRAPH_NODE_TYPES),
    mode: z.string().max(50).optional(),
    assetId: idSchema.optional(),
    params: paramsSchema.default({}),
    manual: manualSchema.optional(),
    processing: processingSchema.optional(),
    text: flowTextSchema.optional(),
    output: outputSettingsSchema.optional(),
    shape: shapeSchema.optional(),
    enabled: z.boolean().default(true),
    position: positionSchema,
  })
  .strict();
export type GraphNode = z.infer<typeof nodeSchema>;
export const edgeSchema = z
  .object({
    id: idSchema,
    source: idSchema,
    target: idSchema,
    port: z.enum(["a", "b"]).default("a"),
  })
  .strict();
export type GraphEdge = z.infer<typeof edgeSchema>;
export const cropSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().positive().max(1),
    h: z.number().positive().max(1),
    rotation: z.union([
      z.literal(0),
      z.literal(90),
      z.literal(180),
      z.literal(270),
    ]),
  })
  .strict()
  .refine(
    (v) => v.x + v.w <= 1.000001 && v.y + v.h <= 1.000001,
    "Crop exceeds source",
  );
export const textSchema = flowTextSchema;
export const loopPatternSchema = z.enum(["wave", "ripple", "rain", "aurora"]);
export const glyphStyles = ["characters", "mixed", "block", "dots", "braille", "asciiStudio", "keycap"];
export const animationSchema = z
  .object({
    enabled: z.boolean(),
    speed: z.number().min(0).max(5),
    pattern: z.union([loopPatternSchema, z.literal("pulse")]).optional(),
    cycles: z.number().int().min(1).max(8).optional(),
    density: z.number().min(1).max(12).optional(),
    reverse: z.boolean().optional(),
    amount: z.number().min(0).max(100),
    duration: z.number().min(1).max(30),
    fps: z.number().int().min(1).max(60),
  })
  .strict();
export const projectSchema = z
  .object({
    schema: z.enum(["ascii-studio/v1","form-studio/v1"]),
    id: idSchema,
    name: z.string().min(1).max(100),
    revision: z.number().int().min(0),
    createdAt: z.string(),
    updatedAt: z.string(),
    nodes: z.array(nodeSchema).min(1).max(64),
    edges: z.array(edgeSchema).max(128),
    outputId: idSchema,
    width: z.number().int().min(16).max(STILL_MAX_EDGE),
    height: z.number().int().min(16).max(STILL_MAX_EDGE),
    primaryVideoId: idSchema.optional(),
    crop: cropSchema,
    text: textSchema,
    composition: z.enum(["none", "poster", "cover", "social", "hero"]),
    visualization: z.object({ layoutId: layoutIdSchema }).strict().optional(),
    animation: animationSchema,
  })
  .strict();
export type Project = z.infer<typeof projectSchema>;
export type Asset = {
  id: string;
  sha256: string;
  name: string;
  kind: "image" | "video";
  mime: string;
  extension: string;
  size: number;
  width: number;
  height: number;
  duration?: number;
  fps?: number;
  timestamps?: number[];
  hasAudio?: boolean;
  role: "source" | "reference";
  createdAt: string;
  path: string;
  derivations?: Derivation[];
  embeddedRecipe?: string;
  renderedSource?: boolean;
  recipeWarning?: string;
};
export type PublicAsset = Omit<Asset, "path">;
const commands = [
  z
    .object({
      type: z.literal("append-stroke"),
      nodeId: idSchema,
      target: z.enum(["manual", "mask"]),
      stroke: strokeSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("append-region"),
      nodeId: idSchema,
      target: z.enum(["manual", "mask"]),
      region: regionSchema.safeExtend({
        kind: z.enum(["rectangle", "ellipse"]).optional(),
      }),
    })
    .strict(),
  z
    .object({
      type: z.literal("add-light"),
      nodeId: idSchema,
      point: pointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("edit-light"),
      nodeId: idSchema,
      index: z.number().int().min(0).max(3),
      patch: z
        .object({
          x: z.number().min(0).max(1).optional(),
          y: z.number().min(0).max(1).optional(),
          radius: z.number().min(0.05).max(1).optional(),
          intensity: z.number().min(0).max(1).optional(),
          color: z
            .string()
            .regex(/^#[\da-f]{6}$/i)
            .optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-processing-field"),
      nodeId: idSchema,
      group: z.enum([
        "backdrop",
        "intensity",
        "color",
        "blur",
        "lights",
        "mask",
        "motion",
        "depth",
        "levels",
        "curves",
      ]),
      key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,40}$/),
      value: z.union([z.string().max(1000), z.number().finite(), z.boolean()]),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-processing"),
      nodeId: idSchema,
      settings: processingSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("set-manual"),
      nodeId: idSchema,
      manual: manualSchema,
    })
    .strict(),
  z.object({type:z.literal('edit-manual-region'),nodeId:idSchema,regionId:idSchema.optional(),index:z.number().int().min(0).max(63).optional(),expected:regionSchema.optional(),region:regionSchema}).strict(),
  z.object({type:z.literal('remove-manual-region'),nodeId:idSchema,regionId:idSchema.optional(),index:z.number().int().min(0).max(63).optional(),expected:regionSchema.optional()}).strict(),
  z
    .object({ type: z.literal("rename"), name: z.string().min(1).max(100) })
    .strict(),
  z
    .object({
      type: z.literal("set-style"),
      mode: z.string(),
      nodeId: idSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-blend"),
      nodeId: idSchema,
      mode: z.enum(BLEND_MODES),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-param"),
      nodeId: idSchema,
      key: z.string(),
      value: z.union([z.string().max(1000), z.number().finite(), z.boolean()]),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-source"),
      assetId: idSchema,
      nodeId: idSchema.optional(),
    })
    .strict(),
  z.object({ type: z.literal("add-node"), node: nodeSchema }).strict(),
  z
    .object({ type: z.literal("set-source-gradient"), nodeId: idSchema })
    .strict(),
  z.object({ type: z.literal("remove-node"), nodeId: idSchema }).strict(),
  z
    .object({
      type: z.literal("connect"),
      source: idSchema,
      target: idSchema,
      port: z.enum(["a", "b"]).default("a"),
    })
    .strict(),
  z.object({ type: z.literal("disconnect"), edgeId: idSchema }).strict(),
  z
    .object({
      type: z.literal("set-enabled"),
      nodeId: idSchema,
      enabled: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("move-node"),
      nodeId: idSchema,
      position: positionSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("set-output"),
      nodeId: idSchema.optional(),
      width: z.number().int().min(16).max(STILL_MAX_EDGE).optional(),
      height: z.number().int().min(16).max(STILL_MAX_EDGE).optional(),
    })
    .strict(),
  z.object({ type: z.literal("set-crop"), crop: cropSchema }).strict(),
  z
    .object({ type: z.literal("set-text"), text: textSchema.partial() })
    .strict(),
  z
    .object({
      type: z.literal("set-animation"),
      animation: animationSchema.partial(),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-composition"),
      composition: z.enum(["none", "poster", "cover", "social", "hero"]),
    })
    .strict(),
  z
    .object({ type: z.literal("set-primary-video"), assetId: idSchema })
    .strict(),
  z
    .object({ type: z.literal("set-visualization"), layoutId: layoutIdSchema })
    .strict(),
  z
    .object({
      type: z.literal("set-node-text"),
      nodeId: idSchema,
      text: flowTextSchema.partial(),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-output-settings"),
      nodeId: idSchema,
      settings: outputSettingsSchema.partial(),
    })
    .strict(),
  z
    .object({
      type: z.literal("set-shape"),
      nodeId: idSchema,
      shape: shapeSchema.partial(),
    })
    .strict(),
] as const;
export const commandSchema = z.discriminatedUnion("type", commands);
export type Command = z.infer<typeof commandSchema>;
export type ExportFormat =
  | "png"
  | "jpeg"
  | "mp4"
  | "gif"
  | "txt"
  | "html"
  | "svg"
  | "json"
  | "md"
  | "project";
export const exportSchema = z
  .object({
    format: z.enum([
      "png",
      "jpeg",
      "mp4",
      "gif",
      "txt",
      "html",
      "svg",
      "json",
      "md",
      "project",
    ]),
    acceleration: z
      .enum(["auto", "gpu", "cpu"])
      .optional()
      .describe(
        "MP4/GIF: auto selects hardware for larger jobs, gpu prefers hardware even for short clips, cpu uses software only.",
      ),
    resolution: z.literal("1080p").optional().describe(
      "MP4, GIF, PNG or JPEG. Fit the artwork inside 1920 × 1080 (portrait 1080 × 1920) with centered padding. Omit scale.",
    ),
    scale: z.number().min(0.1).max(4).default(1),
    time: z.number().min(0).max(36000).default(0),
    mute: z.boolean().default(false),
    duration: z.number().min(1).max(300).optional(),
    fps: z.number().min(1).max(60).optional(),
    targetNode: idSchema.optional(),
    layoutId: layoutIdSchema.optional(),
    includeRecipe: z.boolean().optional(),
    glyphs: glyphExportSchema.optional(),
    jpegQuality: z.number().int().min(1).max(100).optional(),
    matte: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.resolution && (value.scale !== 1 || value.layoutId ||
      !["mp4", "gif", "png", "jpeg"].includes(value.format)))
      ctx.addIssue({
        code: "custom",
        message: "1080p requires MP4, GIF, PNG or JPEG without a custom scale or layout.",
      });
    if (value.acceleration && !["mp4", "gif"].includes(value.format))
      ctx.addIssue({
        code: "custom",
        message: "Acceleration only applies to MP4 and GIF.",
      });
    if (
      value.glyphs &&
      !["txt", "md", "html", "svg", "json"].includes(value.format)
    )
      ctx.addIssue({
        code: "custom",
        message: "Character options require a character export format",
      });
    if (value.glyphs?.layout && value.format !== "html")
      ctx.addIssue({
        code: "custom",
        message: "Character layout choice requires HTML",
      });
    if (
      (value.jpegQuality !== undefined || value.matte !== undefined) &&
      value.format !== "jpeg"
    )
      ctx.addIssue({
        code: "custom",
        message: "Quality and matte options require JPEG",
      });
    if (value.includeRecipe !== undefined && value.format !== "png")
      ctx.addIssue({
        code: "custom",
        message: "Embedded look metadata requires PNG",
      });
    if (
      value.layoutId &&
      (!["png", "jpeg"].includes(value.format) ||
        ![1, 2].includes(value.scale) ||
        value.targetNode)
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Visualization exports require PNG/JPEG, scale 1 or 2, and the artwork output",
      });
  });
export type ExportOptions = z.infer<typeof exportSchema>;
export type Job = {
  id: string;
  projectId: string;
  revision: number;
  status: "queued" | "running" | "complete" | "failed" | "cancelled";
  progress: number;
  format: string;
  createdAt: string;
  acceleration?: {
    renderer: "CPU" | "WebGPU";
    adapter?: string;
    encoder: string;
    note?: string;
  };
  result?: {
    path: string;
    url: string;
    mime: string;
    width?: number;
    height?: number;
  };
  error?: string;
};
export const baseText: Project["text"] = {
  enabled: false,
  content: "A different way of seeing.",
  size: 6,
  x: 50,
  y: 84,
  color: "#ffffff",
  align: "center",
  weight: "600",
};
export const baseCrop: Project["crop"] = {
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  rotation: 0,
};
export const baseAnimation: Project["animation"] = {
  enabled: false,
  speed: 1,
  amount: 30,
  duration: 5,
  fps: 24,
};
export const simpleNode = (
  id: string,
  type: GraphNode["type"],
  mode?: string,
  params: Params = {},
): GraphNode => ({
  id,
  type,
  mode,
  params,
  enabled: true,
  position: { x: 0, y: 0 },
});
