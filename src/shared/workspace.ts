import { z } from "zod";
import { idSchema } from "./model.js";

// A view request changes a single open editor, never the saved graph.
export const workspacePatchSchema = z
  .object({
    view: z.enum(["Studio", "Flow"]).optional(),
    nodeId: idSchema.optional(),
    zoom: z.number().min(0.25).max(4).optional(),
    compare: z.boolean().optional(),
    split: z.number().int().min(0).max(100).optional(),
    time: z.number().min(0).max(36000).optional(),
    playing: z.boolean().optional(),
    guides: z.boolean().optional(),
    stylesOpen: z.boolean().optional(),
    propertiesOpen: z.boolean().optional(),
    inspector: z
      .enum([
        "settings",
        "depth",
        "lights",
        "color",
        "mask",
        "effects",
        "motion",
        "text",
        "frame",
      ])
      .optional(),
    dialog: z
      .enum([
        "none",
        "library",
        "visualize",
        "recipe",
        "export",
        "shortcuts",
        "accessibility",
        "connect",
      ])
      .optional(),
  })
  .strict();
export type WorkspaceRequest = {
  workspaceId: string;
  requestId: string;
  projectId: string;
  patch: z.infer<typeof workspacePatchSchema>;
};
