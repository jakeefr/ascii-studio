import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { exportSchema } from "../shared/model.js";
import { GENERATION_ASPECTS } from "../shared/inference.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  localRequest,
  APP_URL,
  openStudio,
  ensureService,
} from "../shared/runtime.js";
const server = new McpServer(
  { name: "ascii-studio", version: "0.1.0" },
  {
    instructions:
      "A local image/video-effects studio. Import the ACTUAL attached file as source; never redraw or approximate it. Additional reference images have role reference and do not replace the source. Read the catalog/schema, edit a versioned project with typed commands, render and inspect its inline preview, then export only when requested. Tone/vibe interpretation happens in this chat; all image effects run locally. Studio and Flow show the same project.",
  },
);
const json = (v: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(v) }],
});
function tool(
  name: string,
  description: string,
  inputSchema: z.ZodRawShape,
  handler: (v: any) => Promise<unknown>,
) {
  server.registerTool(name, { description, inputSchema }, async (v) => {
    try {
      const result: any = await handler(v);
      return result?.content ? (result as CallToolResult) : json(result);
    } catch (e) {
      return {
        isError: true,
        content: [{ type: "text", text: (e as Error).message }],
      };
    }
  });
}
const id = z
  .string()
  .describe("Stable project or asset ID returned by the studio");
tool(
  "get_ai_status",
  "Check the real local model/runtime readiness and native versus resized output limits.",
  {},
  async () => await (await localRequest("/api/ai/status")).json(),
);
tool(
  "list_generative_styles",
  "Browse the 171 named local generative treatments and their ten groups. Functional labels match the observed catalog; prompts and model inference are local implementations.",
  { query: z.string().optional() },
  async ({ query }) => {
    const result = await (await localRequest("/api/ai/presets")).json();
    return {
      groups: result.groups,
      previewSubjects: result.previewSubjects,
      presets: result.presets.filter(
        (p: any) =>
          !query ||
          `${p.name} ${p.group}`.toLowerCase().includes(query.toLowerCase()),
      ),
    };
  },
);
tool(
  "prepare_local_ai",
  "Prepare the private local Python runtime and public model weights. Downloads run in a cancellable job; no paid model API is used.",
  { kind: z.enum(["depth", "generate", "all"]).default("all") },
  async ({ kind }) =>
    await (
      await localRequest("/api/ai/jobs", {
        task: "prepare",
        kind,
      })
    ).json(),
);
tool(
  "estimate_depth",
  "Estimate actual AI scene depth for an imported source image. Poll get_ai_job; the depth result is a separate reference asset and never replaces the source.",
  { assetId: id },
  async ({ assetId }) =>
    await (
      await localRequest("/api/ai/jobs", {
        task: "depth",
        assetId,
      })
    ).json(),
);
tool(
  "generate_image",
  "Restyle the ACTUAL source image with the local image-conditioned model, optional actual reference images and your prompt/tone/vibe. Source bytes remain retained. Poll get_ai_job. 2K/4K explicitly resize native AI output; check returned native dimensions.",
  {
    assetId: id,
    referenceIds: z.array(id).max(3).default([]),
    presetId: z.string().optional(),
    prompt: z.string().min(1).max(4000),
    seed: z.number().int().min(0).max(4294967295).default(42),
    size: z.enum(["1k", "2k", "4k"]).default("1k"),
    aspectRatio: z.enum(GENERATION_ASPECTS).optional(),
    preview: z
      .boolean()
      .optional()
      .describe(
        "Generate a real 320px model preview; leave off for the normal native output. Preview cannot be upscaled.",
      ),
  },
  async (options) =>
    await (
      await localRequest("/api/ai/jobs", {
        task: "generate",
        ...options,
      })
    ).json(),
);
tool(
  "get_ai_job",
  "Read local generation/depth/setup progress, errors and retained result/source hashes. Complete means the actual output file was decoded and imported.",
  { jobId: id },
  async ({ jobId }) =>
    await (await localRequest("/api/ai/jobs/" + jobId)).json(),
);
tool(
  "cancel_ai_job",
  "Cancel local setup/depth/generation and discard unpublished partial output.",
  { jobId: id },
  async ({ jobId }) =>
    await (await localRequest("/api/ai/jobs/" + jobId + "/cancel", {})).json(),
);
tool(
  "render_ai_result",
  "Return the actual completed AI result as an inline PNG preview for inspection.",
  { jobId: id },
  async ({ jobId }) => {
    const response = await localRequest(
      "/api/ai/results/" + jobId + "/preview",
    );
    return {
      content: [
        {
          type: "image",
          mimeType: "image/png",
          data: Buffer.from(await response.arrayBuffer()).toString("base64"),
        },
      ],
    };
  },
);
tool(
  "get_processing_schema",
  "Get validated common settings for backdrop, intensity, colour/stops, Levels/Curves, advanced blur, lights, masks, spatial animation and saved depth. Source-relative coordinates are 0..1. Use set-processing-field for one scalar, set-processing for a whole group, set-manual for real regions/brushes.",
  {},
  async () => await (await localRequest("/api/processing-schema")).json(),
);
tool(
  "get_command_schema",
  "Discover all shared project command types, or read the exact validated fields for one command. Use for node-local text/output settings, processing, manual marks, sources and visualization selection.",
  { type: z.string().optional() },
  async ({ type }) =>
    (
      await localRequest(
        "/api/command-schema" +
          (type ? "?type=" + encodeURIComponent(type) : ""),
      )
    ).json(),
);
tool(
  "get_capabilities",
  "Discover the local studio, supported operations and connection state.",
  {},
  async () => ({
    ...(await (await localRequest("/api/catalog")).json()),
    studioUrl: APP_URL,
    workflow:
      "import_asset → create_project → get_style_schema → apply_commands → render_preview → export_project",
    sourcePolicy:
      "Use exact original attachment bytes. Paths must be absolute. Do not generate a substitute.",
  }),
);
tool(
  "list_fonts",
  "List uploaded local font families for text and Keycap controls.",
  {},
  async () => (await localRequest("/api/fonts")).json(),
);
tool(
  "import_font",
  "Retain an ACTUAL attached local TTF/OTF/WOFF font and return its validated family for text.font or Keycap kcCustomFont.",
  { path: z.string(), name: z.string().optional() },
  async (args) => (await localRequest("/api/fonts", args)).json(),
);
tool(
  "list_styles",
  "Search available local styles and post effects. No credits or model API required.",
  { query: z.string().optional() },
  async ({ query }) => {
    const c = await (await localRequest("/api/catalog")).json();
    const filter = (d: any) =>
      !query ||
      `${d.name} ${d.category} ${d.description}`
        .toLowerCase()
        .includes(query.toLowerCase());
    return {
      styles: c.styles.filter(filter),
      effects: c.effects.filter(filter),
    };
  },
);
tool(
  "get_style_schema",
  "Get exact parameter names, ranges and choices before changing a style or effect.",
  { styleId: z.string(), kind: z.enum(["style", "effect"]).default("style") },
  async ({ styleId, kind }) => {
    const c = await (await localRequest("/api/catalog")).json();
    const d = c[kind === "style" ? "styles" : "effects"].find(
      (d: any) => d.id === styleId,
    );
    if (!d) throw new Error("Unknown style or effect");
    return d;
  },
);
tool(
  "import_asset",
  "Import an actual image/video attachment by absolute file path, preserving and hashing its original bytes. A reference does not change the source.",
  {
    path: z
      .string()
      .describe(
        "Absolute path of the attached ORIGINAL file, supplied by this host. Never a generated stand-in.",
      ),
    role: z.enum(["source", "reference"]).default("source"),
    name: z.string().optional(),
  },
  async (v) => (await localRequest("/api/assets", v)).json(),
);
tool(
  "list_assets",
  "List imported local media with source/reference roles and original hashes.",
  {},
  async () => (await localRequest("/api/assets")).json(),
);
tool(
  "create_project",
  "Create a source-style-output project using an imported source asset.",
  { assetId: id.optional(), name: z.string().optional() },
  async (v) => (await localRequest("/api/projects", v)).json(),
);
tool(
  "list_projects",
  "Find existing saved projects so follow-ups edit the same project.",
  {},
  async () => (await localRequest("/api/projects")).json(),
);
tool(
  "get_project",
  "Read current graph, source identity, revision and settings before editing.",
  { projectId: id },
  async ({ projectId }) =>
    (await localRequest(`/api/projects/${projectId}`)).json(),
);
tool(
  "apply_commands",
  "Atomically edit the shared project at its current revision. Commands: set-blend {nodeId,mode:over|screen|multiply|overlay|difference|lighten|darken|average}; set-style {mode,nodeId?}; set-param {nodeId,key,value}; rename {name}; set-source {assetId,nodeId?}; add-node {node:{id,type,mode?,assetId?,params,enabled,position:{x,y}}}; remove-node {nodeId}; connect {source,target,port?:a|b}; disconnect {edgeId}; set-enabled {nodeId,enabled}; move-node {nodeId,position}; set-output {nodeId?,width?,height?}; set-text {text}; set-crop {crop:{x,y,w,h,rotation}}; set-animation {animation}; set-composition {composition:none|poster|cover|social|hero}; set-primary-video {assetId}. Style changes retain source. Read schemas for valid params. Revision conflicts require rereading.",
  {
    projectId: id,
    revision: z.number().int(),
    commands: z.array(z.unknown()).min(1).max(100),
  },
  async ({ projectId, ...body }) =>
    (await localRequest(`/api/projects/${projectId}/commands`, body)).json(),
);
tool(
  "list_layouts",
  "List the 47 visualization layouts, fixed dimensions, groups and supported PNG/JPEG scales. Selecting a visualization does not change artwork dimensions.",
  {},
  async () => (await localRequest("/api/layouts")).json(),
);
tool(
  "render_preview",
  "Render and return the actual project as an inline image for visual review. Source media is not replaced. Returns the exact rendered revision.",
  {
    projectId: id,
    width: z.number().min(64).max(1536).default(1080),
    time: z.number().min(0).default(0),
    nodeId: z.string().optional(),
    layoutId: z.string().optional(),
  },
  async ({ projectId, width, time, nodeId, layoutId }) => {
    const r = await localRequest(
      `/api/projects/${projectId}/preview?width=${width}&time=${time}${nodeId ? "&node=" + encodeURIComponent(nodeId) : ""}${layoutId ? "&layout=" + encodeURIComponent(layoutId) : ""}`,
    );
    return {
      content: [
        {
          type: "image",
          mimeType: "image/png",
          data: Buffer.from(await r.arrayBuffer()).toString("base64"),
        },
        {
          type: "text",
          text: JSON.stringify({
            projectId,
            revision: Number(r.headers.get("x-project-revision")),
            studioUrl: `${APP_URL}/?project=${projectId}`,
            time,
          }),
        },
      ],
    };
  },
);
tool(
  "export_project",
  "Queue a real export of the current revision. Poll get_job until complete before presenting a path. Character formats require an eligible glyph graph; never drop raster effects silently.",
  {
    projectId: id,
    ...exportSchema.shape,
  },
  async ({ projectId, ...body }) =>
    (await localRequest(`/api/projects/${projectId}/export`, body)).json(),
);
tool(
  "get_export_schema",
  "Read exact image/video/glyph export options, local size limits and PNG look metadata policy.",
  {},
  async () => (await localRequest("/api/export-schema")).json(),
);
tool(
  "get_job",
  "Read export progress, failure or the verified completed output path.",
  { jobId: id },
  async ({ jobId }) => (await localRequest(`/api/jobs/${jobId}`)).json(),
);
tool(
  "cancel_job",
  "Cancel a queued/running export and discard partial output.",
  { jobId: id },
  async ({ jobId }) =>
    (await localRequest(`/api/jobs/${jobId}/cancel`, {})).json(),
);
tool(
  "undo",
  "Undo the previous project transaction without reverting source-file bytes.",
  { projectId: id, revision: z.number().int() },
  async ({ projectId, revision }) =>
    (
      await localRequest(`/api/projects/${projectId}/undo`, { revision })
    ).json(),
);
tool(
  "redo",
  "Redo an undone transaction.",
  { projectId: id, revision: z.number().int() },
  async ({ projectId, revision }) =>
    (
      await localRequest(`/api/projects/${projectId}/redo`, { revision })
    ).json(),
);
tool(
  "get_recipe",
  "Get a portable Unicode-safe look recipe without source images.",
  { projectId: id },
  async ({ projectId }) =>
    (await localRequest(`/api/projects/${projectId}/recipe`)).json(),
);
tool(
  "apply_recipe",
  "Apply a saved look while retaining the current source image.",
  { projectId: id, revision: z.number().int(), recipe: z.string() },
  async ({ projectId, ...body }) =>
    (await localRequest(`/api/projects/${projectId}/recipe`, body)).json(),
);
tool("list_presets", "List saved reusable looks.", {}, async () =>
  (await localRequest("/api/presets")).json(),
);
tool(
  "save_preset",
  "Save the current look for reuse on other source images.",
  { projectId: id, name: z.string() },
  async (v) => (await localRequest("/api/presets", v)).json(),
);
tool(
  "open_studio",
  "Open the local visual Studio/Flow interface for a project.",
  { projectId: id.optional() },
  async ({ projectId }) => {
    await ensureService();
    return { url: openStudio(projectId) };
  },
);
await server.connect(new StdioServerTransport());
