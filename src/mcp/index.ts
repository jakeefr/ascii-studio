import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  loopPatternSchema,
  exportSchema,
  idSchema,
  layoutIdSchema,
  type Project,
  type Job,
} from "../shared/model.js";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { exploreCommands } from "../shared/explore.js";
import { workspacePatchSchema } from "../shared/workspace.js";
import { hasPreviewInput, connectedNodes } from "../shared/source.js";
import { outputSettings } from "../shared/output.js";
import { selectStyleCommands } from "../shared/project.js";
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
      "A local image/video-effects studio. Import the ACTUAL attached file as source; never redraw or approximate it. Additional reference images have role reference and do not replace the source. Use list_workspaces to find the open project, get_project to read the revision, and get_style_schema or get_command_schema for exact inputs. Try commands with render_preview before apply_commands. Inspect the real image. Export only when requested and verify completion with get_job. Tone/vibe interpretation happens in this chat; all image effects run locally. Studio and Flow show the same project.",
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
const id = idSchema.describe(
  "Stable project or asset ID returned by the studio",
);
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
  "Discover local studio limits, tools and catalogs. Request detailed controls only when needed.",
  { details: z.boolean().default(false) },
  async ({ details }) => {
    const catalog = await (await localRequest("/api/catalog")).json();
    return {
      ...catalog,
      styles: details
        ? catalog.styles
        : catalog.styles.map((d: { id: string }) => d.id),
      effects: details
        ? catalog.effects
        : catalog.effects.map((d: { id: string }) => d.id),
      studioUrl: APP_URL,
      workflow:
        "list_workspaces or import_asset + create_project → get_project → get_style_schema → render_preview with draft commands → apply_commands → export_project → get_job",
      sourcePolicy:
        "Use exact original attachment bytes. Paths must be absolute. Do not generate a substitute.",
    };
  },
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
  { query: z.string().optional(), details: z.boolean().default(false) },
  async ({ query, details }) => {
    const c = await (await localRequest("/api/catalog")).json();
    const filter = (d: any) =>
      !query ||
      `${d.name} ${d.category} ${d.description}`
        .toLowerCase()
        .includes(query.toLowerCase());
    const summarize = (d: any) =>
      details
        ? d
        : {
            id: d.id,
            name: d.name,
            category: d.category,
            description: d.description,
          };
    return {
      styles: c.styles.filter(filter).map(summarize),
      effects: c.effects.filter(filter).map(summarize),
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
    base64: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Exact original file bytes, base64 without data URL prefix, if this host supplies no path. Include name with extension.",
      ),
    path: z
      .string()
      .optional()
      .describe(
        "Absolute path of the attached ORIGINAL file, supplied by this host. Never a generated stand-in.",
      ),
    role: z.enum(["source", "reference"]).default("source"),
    name: z.string().optional(),
  },
  async (v) => {
    if (!!v.path === !!v.base64 || (v.base64 && !v.name))
      throw Error("Provide either an absolute path or base64 plus a filename.");
    return (await localRequest("/api/assets", v)).json();
  },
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
  "create_background",
  "Create a separate animated ASCII background from a procedural gradient, without an upload. Starts at 1280x720, 6s, 24 fps. Use set-animation for cycles, density, reverse, amount, duration and fps. Preview several times before exporting MP4 or GIF.",
  {
    pattern: loopPatternSchema.default("aurora"),
    name: z.string().min(1).max(100).optional(),
  },
  async ({ pattern, name }) =>
    (await localRequest("/api/projects", { background: pattern, name })).json(),
);
tool(
  "list_projects",
  "Find projects and their revision, connected sources and output size. Request details for full graphs or use get_project for one project.",
  { details: z.boolean().default(false) },
  async ({ details }) => {
    const projects: Project[] = await (
      await localRequest("/api/projects")
    ).json();
    return details
      ? projects
      : projects.map((p) => ({
          id: p.id,
          name: p.name,
          revision: p.revision,
          updatedAt: p.updatedAt,
          outputId: p.outputId,
          output: outputSettings(p),
          renderable: hasPreviewInput(p),
          sources: connectedNodes(p)
            .filter((n) => n.type === "source")
            .map((n) => n.assetId),
          studioUrl: APP_URL + "/?project=" + p.id,
        }));
  },
);
tool(
  "get_project",
  "Read current graph, source identity, revision and settings before editing.",
  { projectId: id },
  async ({ projectId }) =>
    (await localRequest(`/api/projects/${projectId}`)).json(),
);
const batch = z
  .array(z.object({ type: z.string().min(1) }).passthrough())
  .min(1)
  .max(100);
const revision = z.number().int().nonnegative();
tool(
  "apply_commands",
  "Commit one undoable batch of graph, source, style, effect, shape, mask, text, crop, animation or layout edits. Discover all operations and exact fields via get_command_schema. Preview the same commands with render_preview first. On conflict, reread the project.",
  {
    projectId: id,
    revision: z.number().int(),
    commands: batch,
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
  "Inspect PNG pixels without saving. Use mode compare for original then edited. Supply styleId for a quick audition OR commands and revision to test an exact edit batch. Use last-connected for recovery. Returns actual sizes, revision and editor link.",
  {
    projectId: id,
    width: z.number().int().min(64).max(1536).default(1080),
    time: z.number().min(0).max(36000).default(0),
    nodeId: id.optional(),
    layoutId: layoutIdSchema.optional(),
    mode: z
      .enum(["edited", "original", "compare", "last-connected"])
      .default("edited"),
    styleId: id.optional(),
    commands: batch.optional(),
    revision: revision.optional(),
  },
  async ({
    projectId,
    width,
    time,
    nodeId,
    layoutId,
    mode,
    styleId,
    commands,
    revision,
  }) => {
    if (commands && revision === undefined)
      throw Error("Draft commands require the current project revision.");
    if (commands && styleId)
      throw Error("Use styleId or draft commands separately.");
    if (
      (mode === "original" || mode === "last-connected") &&
      (styleId || commands || layoutId)
    )
      throw Error("Use edited or compare mode for a style, draft or layout.");
    if (layoutId && nodeId)
      throw Error("Layouts use the active output. Omit nodeId.");
    const content: CallToolResult["content"] = [];
    const images = [];
    let renderedRevision: number | undefined;
    for (const side of mode === "compare" ? ["original", "edited"] : [mode]) {
      const query = new URLSearchParams({
        width: String(width),
        time: String(time),
      });
      if (nodeId) query.set("node", nodeId);
      if (side === "original") query.set("original", "true");
      if (side === "last-connected") query.set("lastConnected", "true");
      if (side === "edited" && layoutId) query.set("layout", layoutId);
      if (side === "edited" && styleId) query.set("style", styleId);
      const response = await localRequest(
        "/api/projects/" + projectId + "/preview?" + query,
        side === "edited" && commands ? { revision, commands } : undefined,
      );
      const actual = Number(response.headers.get("x-project-revision"));
      if (
        (renderedRevision !== undefined && actual !== renderedRevision) ||
        (revision !== undefined && actual !== revision)
      )
        throw Error("Revision conflict. Read the project and preview again.");
      renderedRevision = actual;
      const bytes = Buffer.from(await response.arrayBuffer());
      images.push({
        side,
        width: bytes.readUInt32BE(16),
        height: bytes.readUInt32BE(20),
      });
      content.push({
        type: "image",
        mimeType: "image/png",
        data: bytes.toString("base64"),
      });
    }
    content.push({
      type: "text",
      text: JSON.stringify({
        projectId,
        revision: renderedRevision,
        time,
        images,
        draft: !!(commands || styleId),
        styleId,
        layoutId,
        nodeId,
        studioUrl: APP_URL + "/?project=" + projectId,
      }),
    });
    return { content };
  },
);
tool(
  "export_project",
  "Queue a real export of the current revision. Poll get_job until complete before presenting a path. Character formats require an eligible glyph graph; never drop raster effects silently.",
  {
    projectId: id,
    revision: revision
      .optional()
      .describe("Pass the reviewed revision to reject stale exports."),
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
  {
    jobId: id,
    waitMs: z
      .number()
      .int()
      .min(0)
      .max(30000)
      .default(0)
      .describe("Wait up to this many milliseconds for a terminal status."),
  },
  async ({ jobId, waitMs }) => {
    const until = Date.now() + waitMs;
    for (;;) {
      const job: Job = await (await localRequest("/api/jobs/" + jobId)).json();
      if (job.status === "complete" && job.result) {
        const file = await stat(job.result.path);
        if (!file.isFile() || !file.size)
          throw Error("The export file is missing or empty. Export again.");
        return {
          ...job,
          result: {
            ...job.result,
            bytes: file.size,
            downloadUrl: APP_URL + job.result.url,
          },
        };
      }
      if (!["queued", "running"].includes(job.status) || Date.now() >= until)
        return job;
      await delay(Math.min(250, until - Date.now()));
    }
  },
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
  "list_workspaces",
  "List connected browser tabs by workspaceId and projectId. Use control_workspace with an empty patch to read the selected node, view and timeline.",
  {},
  async () => (await localRequest("/api/workspaces")).json(),
);
tool(
  "control_workspace",
  "Read or change one open editor without modifying its artwork. Set view Studio for zoom, playback and Compare. Split is the percentage of original. The editor confirms the resulting controls. Use apply_commands to edit the project.",
  {
    workspaceId: z.string().uuid(),
    projectId: id,
    patch: workspacePatchSchema.default({}),
  },
  async ({ workspaceId, ...body }) =>
    (await localRequest("/api/workspaces/" + workspaceId, body)).json(),
);
tool(
  "get_suggestions",
  "Suggest styles using the pixels of the original source and report its asset IDs.",
  { projectId: id },
  async ({ projectId }) =>
    (await localRequest("/api/projects/" + projectId + "/suggestions")).json(),
);
tool(
  "restore_connected",
  "Restore the last connected version of a disconnected project as one undoable edit. Inspect render_preview in last-connected mode first. Use the current disconnected revision.",
  { projectId: id, revision },
  async ({ projectId, revision }) =>
    (
      await localRequest("/api/projects/" + projectId + "/restore-connected", {
        revision,
      })
    ).json(),
);
tool(
  "studio_action",
  "Run a toolbar action as one undoable edit. Restyle cycles looks. Shuffle changes the photo. Inspire changes photo, style and color. Use apply_style for a specific look.",
  {
    projectId: id,
    revision,
    action: z.enum(["Restyle", "Shuffle", "Inspire"]),
  },
  async ({ projectId, revision, action }) => {
    const [p, assets, catalog] = await Promise.all(
      ["/api/projects/" + projectId, "/api/assets", "/api/catalog"].map(
        async (path) => (await localRequest(path)).json(),
      ),
    );
    return (
      await localRequest("/api/projects/" + projectId + "/commands", {
        revision,
        commands: exploreCommands(p, action, assets, catalog.styles),
      })
    ).json();
  },
);
tool(
  "apply_style",
  "Set a specific style and parameters on an existing style node, or insert a style before the active output. Check get_style_schema first. Changing styles resets defaults.",
  {
    projectId: id,
    revision,
    styleId: id,
    nodeId: id.optional(),
    params: z
      .record(z.string(), z.union([z.boolean(), z.number(), z.string()]))
      .optional(),
  },
  async ({ projectId, revision, styleId, nodeId, params }) => {
    const p: Project = await (
      await localRequest("/api/projects/" + projectId)
    ).json();
    if (nodeId && !p.nodes.some((n) => n.id === nodeId && n.type === "style"))
      throw Error("Choose an existing style node or omit nodeId.");
    const { commands } = selectStyleCommands(p, styleId, params, nodeId);
    return (
      await localRequest("/api/projects/" + projectId + "/commands", {
        revision,
        commands,
      })
    ).json();
  },
);
tool(
  "import_project",
  "Open a portable .ascii.json or legacy .form.json file as a separate editable project.",
  { path: z.string() },
  async ({ path }) => {
    if (!isAbsolute(path) || !/[.](ascii|form)[.]json$/i.test(path))
      throw Error(
        "Provide the absolute path to an .ascii.json or .form.json project.",
      );
    if ((await stat(path)).size > 180e6)
      throw Error("Choose a project package smaller than 180 MB.");
    return (
      await localRequest(
        "/api/import-project",
        JSON.parse(await readFile(path, "utf8")),
      )
    ).json();
  },
);
tool(
  "list_exports",
  "Find previously queued and completed exports, optionally for one project.",
  { projectId: id.optional() },
  async ({ projectId }) => {
    const jobs: Job[] = await (await localRequest("/api/exports")).json();
    return jobs.filter((j) => !projectId || j.projectId === projectId);
  },
);
tool(
  "list_ai_jobs",
  "List local generation, depth and installation jobs with status and IDs for get_ai_job or cancel_ai_job.",
  {},
  async () => (await localRequest("/api/ai/jobs")).json(),
);
tool(
  "get_favorites",
  "Read the local library's favorite styles.",
  {},
  async () => (await localRequest("/api/preferences")).json(),
);
tool(
  "set_favorites",
  "Replace the complete favorites list. Read get_favorites and preserve other choices.",
  { favorites: z.array(z.string().max(200)).max(200) },
  async (body) => (await localRequest("/api/preferences", body)).json(),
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
