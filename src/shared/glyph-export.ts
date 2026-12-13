import { z } from "zod";
export const glyphExportSchema = z
  .object({
    layout: z.enum(["cells", "lines"]).optional(),
    colorMode: z.enum(["source", "mono"]).optional(),
    foreground: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .optional(),
    background: z.enum(["project", "transparent", "solid"]).optional(),
    backgroundColor: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .optional(),
    trimTrailingSpaces: z.boolean().optional(),
  })
  .strict();
export type GlyphExportOptions = z.infer<typeof glyphExportSchema>;
