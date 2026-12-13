import { z } from "zod";
const unit = z.number().finite().min(0).max(1);
export const pointSchema = z.object({ x: unit, y: unit }).strict();
export const regionSchema = z
  .object({
    id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional(),
    x: unit,
    y: unit,
    w: unit.refine((v) => v > 0),
    h: unit.refine((v) => v > 0),
  })
  .strict()
  .refine(
    (r) => r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001,
    "Region exceeds source",
  );
export const strokeSchema = z
  .object({
    points: z.array(pointSchema).min(2).max(2048),
    radius: z
      .number()
      .finite()
      .min(1 / 8192)
      .max(0.5),
    strength: z.number().finite().min(0).max(1),
  })
  .strict();
export const manualSchema = z
  .object({
    regions: z.array(regionSchema).max(64),
    strokes: z.array(strokeSchema).max(128),
  })
  .strict().refine(v=>{const ids=v.regions.flatMap(r=>r.id?[r.id]:[]);return new Set(ids).size===ids.length;},'Manual region IDs must be unique');
export type ManualGeometry = z.infer<typeof manualSchema>;
