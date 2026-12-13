import { z } from "zod";
export const GENERATION_ASPECTS = [
  "auto",
  "1:1",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
] as const;
export function generationDimensions(
  width: number,
  height: number,
  aspect: (typeof GENERATION_ASPECTS)[number] = "auto",
  maxEdge: 320 | 1024 = 1024,
): [number, number] {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw Error("Generation needs valid source dimensions");
  if (aspect !== "auto") {
    const [w, h] = aspect.split(":").map(Number);
    width = w;
    height = h;
  }
  const factor = maxEdge / Math.max(width, height);
  return [
    Math.max(64, Math.round((width * factor) / 16) * 16),
    Math.max(64, Math.round((height * factor) / 16) * 16),
  ];
}
const assetId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const inferenceOptionsSchema = z.discriminatedUnion("task", [
  z
    .object({
      task: z.literal("prepare"),
      kind: z.enum(["depth", "generate", "all"]).default("all"),
    })
    .strict(),
  z.object({ task: z.literal("depth"), assetId }).strict(),
  z
    .object({
      task: z.literal("generate"),
      assetId,
      referenceIds: z.array(assetId).max(3).default([]),
      prompt: z.string().trim().min(1).max(4000),
      presetId: z
        .string()
        .regex(/^[a-zA-Z0-9_-]{1,80}$/)
        .optional(),
      seed: z.number().int().min(0).max(4294967295).default(42),
      size: z.enum(["1k", "2k", "4k"]).default("1k"),
      aspectRatio: z.enum(GENERATION_ASPECTS).optional(),
      preview: z.boolean().optional(),
    })
    .strict()
    .refine(
      (v) => !v.preview || v.size === "1k",
      "A quick preview cannot be resized to 2K or 4K",
    ),
]);
export type InferenceOptions = z.infer<typeof inferenceOptionsSchema>;
export type LocalAiStatus = {
  installed: boolean;
  busy: boolean;
  depth: boolean;
  generation: boolean;
  generationNativeMaxEdge: number;
  largeOutputs: string;
  cost: string;
};
export type Derivation = {
  jobId: string;
  task: "depth" | "generate";
  model: string;
  sourceAssetId: string;
  sourceHash: string;
  references: { assetId: string; sha256: string }[];
  prompt?: string;
  postTreatment?: string;
  seed?: number;
  aspectRatio?: (typeof GENERATION_ASPECTS)[number];
  preview?: boolean;
  nativeWidth: number;
  nativeHeight: number;
  width: number;
  height: number;
  upscaled: boolean;
  createdAt: string;
};
export type InferenceJob = {
  id: string;
  task: InferenceOptions["task"];
  status: "queued" | "running" | "complete" | "failed" | "cancelled";
  phase: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
  options: InferenceOptions;
  sourceHash?: string;
  references?: { assetId: string; sha256: string }[];
  result?: {
    assetId?: string;
    url?: string;
    model?: string;
    postTreatment?: string;
    width?: number;
    height?: number;
    nativeWidth?: number;
    nativeHeight?: number;
    upscaled?: boolean;
    seconds?: number;
    readiness?: Record<string, unknown>;
    preview?: boolean;
  };
  error?: string;
};
