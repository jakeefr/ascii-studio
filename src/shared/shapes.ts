import { z } from "zod";
export const shapeSchema = z
  .object({
    kind: z.enum([
      "rectangle",
      "ellipse",
      "triangle",
      "star",
      "polygon",
      "line",
    ]),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(0.01).max(2),
    height: z.number().min(0.01).max(2),
    rotation: z.number().min(-360).max(360),
    fill: z.string().regex(/^#[\da-f]{6}$/i),
    stroke: z.string().regex(/^#[\da-f]{6}$/i),
    strokeWidth: z.number().min(0).max(100),
    opacity: z.number().min(0).max(100),
    roundness: z.number().min(0).max(0.5),
    sides: z.number().int().min(3).max(12),
  })
  .strict();
export type ShapeSettings = z.infer<typeof shapeSchema>;
export const baseShape: ShapeSettings = {
  kind: "rectangle",
  x: 0.5,
  y: 0.5,
  width: 0.6,
  height: 0.6,
  rotation: 0,
  fill: "#ede9da",
  stroke: "#ffffff",
  strokeWidth: 2,
  opacity: 100,
  roundness: 0,
  sides: 5,
};
