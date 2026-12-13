import Fastify from "fastify";
import staticPlugin from "@fastify/static";
import { existsSync, createReadStream } from "node:fs";
import { readFile, writeFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { StudioStore } from "./store.js";
import { assetResolver } from "./resolver.js";
import { renderProject } from "../engine/render.js";
import { STYLES, EFFECTS } from "../shared/catalog.js";
import { GENERATION_SUBJECTS } from "../shared/generation-subjects.js";
import {
  createProject,
  encodeRecipe,
  applyCommands,
} from "../shared/project.js";
import { makeDemo } from "./demo.js";
import type { Job, Project } from "../shared/model.js";
import { ExportQueue } from "./jobs.js";
import {
  idSchema,
  loopPatternSchema,
  GRAPH_NODE_TYPES,
  BLEND_MODES,
  exportSchema,
} from "../shared/model.js";
import {
  STILL_MAX_EDGE,
  STILL_MAX_PIXELS,
  VIDEO_MAX_EDGE,
  GIF_MAX_EDGE,
} from "../shared/limits.js";
import { registerWorkspaces } from "./workspaces.js";
import { RenderPool } from "./render-pool.js";
import { processingSchema } from "../shared/processing.js";
import { suggestStyles } from "../engine/suggestions.js";
import { InferenceQueue, type LocalBackend } from "./inference-jobs.js";
import { loadRaster } from "../engine/raster.js";
import { LAYOUTS, LAYOUT_GROUPS, layoutById } from "../shared/layouts.js";
import { layoutIdSchema, commandSchema } from "../shared/model.js";
import { outputSettings } from "../shared/output.js";
import { canvas } from "../engine/utils.js";
import {
  importLocalFont,
  listLocalFonts,
  fontDirectory,
} from "../engine/fonts.js";
import { connectedNodes } from "../shared/source.js";
import {
  GENERATIVE_PRESETS,
  GENERATIVE_GROUPS,
} from "../shared/generative-presets.js";
export async function buildApp({
  root = process.cwd(),
  port = 4317,
  bootstrapDemo = false,
  dev = false,
  inferenceBackend,
}: {
  root?: string;
  port?: number;
  bootstrapDemo?: boolean;
  dev?: boolean;
  inferenceBackend?: LocalBackend;
} = {}) {
  const store = await new StudioStore(root).init();
  const previewRenderer = new RenderPool(root);
  const tokenPath = join(store.data, "service-token");
  let token: string;
  try {
    token = await readFile(tokenPath, "utf8");
  } catch {
    token = randomBytes(32).toString("hex");
    await writeFile(tokenPath, token, { flag: "wx" }).catch(() => {});
    token = await readFile(tokenPath, "utf8");
  }
  const app = Fastify({ logger: false, bodyLimit: 180e6 });
  const resolveAsset = assetResolver(store);
  const clients = new Set<any>();
  const broadcast = (event: unknown) => {
    const data = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of clients) {
      try {
        if (client.destroyed || client.writableEnded) clients.delete(client);
        else client.write(data);
      } catch {
        clients.delete(client);
      }
    }
  };
  const ai = await new InferenceQueue(store, inferenceBackend, (job) => {
    broadcast({ type: "inference", job });
  }).init();
  const jobs = new ExportQueue(store, { renderer: previewRenderer });
  const notify = (p: Project) => {
    broadcast({ type: "project", id: p.id, revision: p.revision });
  };
  const sessionCookie = `form_session_${port}=`;
  const sameToken = (other: string | undefined) => {
    if (!other) return false;
    const a = Buffer.from(other),
      b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  app.addHook("onRequest", async (req, reply) => {
    const host = req.headers.host?.split(":")[0];
    if (host && !["127.0.0.1", "localhost", "[::1]"].includes(host))
      return reply.code(403).send({ error: "Local access only" });
    const origin = req.headers.origin;
    if (
      origin &&
      ![
        `http://127.0.0.1:${port}`,
        `http://localhost:${port}`,
        ...(dev ? ["http://127.0.0.1:4318"] : []),
      ].includes(origin)
    )
      return reply
        .code(403)
        .send({ error: "This origin cannot access the local studio" });
    if (req.headers["sec-fetch-site"] === "cross-site")
      return reply
        .code(403)
        .send({ error: "Cross-site access is not allowed" });
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    if (
      req.url.startsWith("/api/") ||
      req.url.startsWith("/assets/") ||
      req.url.startsWith("/outputs/")
    ) {
      if (
        req.url.split("?")[0] === "/api/health" ||
        req.url.split("?")[0] === "/api/session"
      )
        return;
      const bearer = req.headers.authorization?.replace(/^Bearer /, "");
      const cookie = req.headers.cookie
        ?.split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith(sessionCookie))
        ?.slice(sessionCookie.length);
      if (!sameToken(bearer) && !sameToken(cookie))
        return reply
          .code(401)
          .send({ error: "Connect to the local studio first" });
    }
  });
  app.setErrorHandler((err: any, req, reply) => {
    const status = err.message?.includes("Revision conflict")
      ? 409
      : err.code === "ENOENT"
        ? 404
        : err.validation || err instanceof z.ZodError
          ? 400
          : 400;
    reply.code(status).send({ error: err.message || "The operation failed" });
  });
  app.get("/api/health", async () => ({
    name: "ASCII Studio",
    version: "0.1.0",
    ready: true,
  }));
  app.get("/api/session", async (req, reply) => {
    reply.header(
      "Set-Cookie",
      `${sessionCookie}${token}; Path=/; HttpOnly; SameSite=Strict`,
    );
    reply.header("Cache-Control", "no-store");
    return { connected: true };
  });
  app.addHook("onClose", async () => previewRenderer.close());
  app.addHook("onClose", async () => ai.close());
  app.get("/api/ai/status", async () => ai.status());
  app.get("/api/ai/presets", async () => ({
    previewSubjects: GENERATION_SUBJECTS,
    groups: GENERATIVE_GROUPS,
    presets: GENERATIVE_PRESETS,
  }));
  app.get("/api/ai/jobs", async () => ai.list());
  app.post("/api/ai/jobs", async (req: any) => ai.start(req.body));
  app.get("/api/ai/jobs/:id", async (req: any) => ai.get(req.params.id));
  app.post("/api/ai/jobs/:id/cancel", async (req: any) =>
    ai.cancel(req.params.id),
  );
  app.get("/api/ai/results/:id/preview", async (req: any, reply) => {
    const job = await ai.get(req.params.id);
    if (job.status !== "complete" || !job.result?.assetId)
      throw new Error("Inference result is not ready");
    const asset = await store.getAsset(job.result.assetId),
      image = await loadRaster(asset.path),
      factor = Math.min(1, 1024 / image.width, 1024 / image.height),
      preview = canvas(image.width * factor, image.height * factor);
    preview
      .getContext("2d")
      .drawImage(image, 0, 0, preview.width, preview.height);
    return reply.type("image/png").send(await preview.encode("png"));
  });
  app.get("/api/processing-schema", async () => ({
    schema: z.toJSONSchema(processingSchema),
    commands: ["set-processing", "set-processing-field", "set-manual"],
    coordinates:
      "Source-relative 0..1, before crop/rotation. set-processing replaces each supplied group; set-processing-field updates one scalar and preserves other fields.",
  }));
  app.get("/api/fonts", async () => listLocalFonts(root));
  app.post("/api/fonts", async (req: any) => {
    const body = z
      .object({
        path: z.string().optional(),
        base64: z.string().max(28e6).optional(),
        name: z.string().max(120).optional(),
      })
      .strict()
      .parse(req.body);
    if (
      body.path &&
      !sameToken(req.headers.authorization?.replace(/^Bearer /, ""))
    )
      throw Error("Filesystem font import requires the agent connection");
    return importLocalFont(root, body);
  });
  app.get("/api/fonts/:id/file", async (req: any, reply) => {
    const id = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.params.id);
    return reply
      .type("font/ttf")
      .send(await readFile(join(fontDirectory(root), id + ".font")));
  });
  app.get("/api/command-schema", async (req: any) => {
    const query = z
      .object({ type: z.string().max(80).optional() })
      .strict()
      .parse(req.query);
    if (!query.type)
      return {
        commands: commandSchema.options.map(
          (option) => option.shape.type.value,
        ),
        coordinates: "Source-relative 0..1 before crop/rotation",
        nodeTypes: GRAPH_NODE_TYPES,
        blendModes: BLEND_MODES,
        revision: "Read the current project before an atomic command batch",
      };
    const selected = commandSchema.options.find(
      (option) => option.shape.type.value === query.type,
    );
    if (!selected) throw new Error("Unknown command type");
    return { type: query.type, schema: z.toJSONSchema(selected) };
  });
  app.get("/api/layouts", async () => ({
    layouts: LAYOUTS,
    groups: LAYOUT_GROUPS,
    formats: ["png", "jpeg"],
    scales: [1, 2],
  }));
  app.get("/api/catalog", async () => ({
    styles: STYLES,
    effects: EFFECTS,
    nodeTypes: GRAPH_NODE_TYPES,
    blendModes: BLEND_MODES,
    limits: {
      maxDimension: STILL_MAX_EDGE,
      maxStillPixels: STILL_MAX_PIXELS,
      maxVideoDimension: VIDEO_MAX_EDGE,
      maxGifDimension: GIF_MAX_EDGE,
      maxVideoSeconds: 300,
      maxLayoutDimension: 4800,
    },
    visualizations: {
      count: LAYOUTS.length,
      catalog: "/api/layouts",
      formats: ["png", "jpeg"],
      scales: [1, 2],
    },
    characterFormats: ["txt", "html", "svg", "json", "md"],
    commandSchema: "/api/command-schema?type=COMMAND_TYPE",
    exportSchema: "/api/export-schema",
    ai: {
      status: "/api/ai/status",
      features: [
        "depth-estimation",
        "source-conditioned-generation",
        "multi-reference",
        "model-setup",
        "retained-jobs",
        "cancel",
        "source-hash-provenance",
      ],
      nativeMaxEdge: 1024,
      largeOutputs: "2K/4K use explicit local resizing",
    },
  }));
  app.get("/api/projects/:id/suggestions", async (req: any) => {
    const p = await store.get(req.params.id);
    const result = await renderProject(p, resolveAsset, {
      width: 64,
      height: 64,
      original: true,
    });
    return {
      sourceIds: p.nodes
        .filter((n) => n.type === "source")
        .map((n) => n.assetId),
      suggestions: suggestStyles(result.canvas),
    };
  });
  app.get("/api/assets", async () =>
    Promise.all(
      (await store.listAssets()).map(async ({ path, timestamps, ...a }) => a),
    ),
  );
  app.post("/api/assets", async (req: any) => {
    const body = z
      .object({
        path: z.string().optional(),
        base64: z.string().optional(),
        name: z.string().max(200).optional(),
        role: z.enum(["source", "reference"]).default("source"),
      })
      .strict()
      .parse(req.body);
    if (
      body.path &&
      !sameToken(req.headers.authorization?.replace(/^Bearer /, ""))
    )
      throw new Error(
        "Filesystem import requires the agent connection. Use the file picker in Studio.",
      );
    const a = await store.importAsset({
      ...body,
      bytes: body.base64 ? Buffer.from(body.base64, "base64") : undefined,
    });
    const { path, timestamps, ...publicAsset } = a;
    broadcast({ type: "assets" });
    return publicAsset;
  });
  app.get("/assets/:id", async (req: any, reply) => {
    const a = await store.getAsset(req.params.id),
      size = (await stat(a.path)).size;
    reply
      .type(a.mime)
      .header("Accept-Ranges", "bytes")
      .header("Cache-Control", "private, max-age=31536000, immutable");
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!m) return reply.code(416).send();
      const start = Number(m[1]),
        end = m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
      if (start > end || start >= size)
        return reply
          .code(416)
          .header("Content-Range", `bytes */${size}`)
          .send();
      reply
        .code(206)
        .header("Content-Range", `bytes ${start}-${end}/${size}`)
        .header("Content-Length", end - start + 1);
      return reply.send(createReadStream(a.path, { start, end }));
    }
    reply.header("Content-Length", size);
    return reply.send(createReadStream(a.path));
  });
  app.get("/api/assets/:id/thumbnail", async (req: any, reply) => {
    const a = await store.getAsset(req.params.id);
    const p = createProject(a.id);
    p.width = Math.max(16, Math.min(4096, a.width));
    p.height = Math.max(16, Math.min(4096, a.height));
    const w = 240,
      h = Math.max(1, Math.round((w * a.height) / a.width));
    const out = await renderProject(p, resolveAsset, {
      width: w,
      height: Math.min(2048, h),
      original: true,
    });
    return reply
      .type("image/png")
      .header("Cache-Control", "private,max-age=86400")
      .send(out.canvas.toBuffer("image/png"));
  });
  app.get("/api/projects", async () => store.list());
  app.post("/api/projects", async (req: any) => {
    const v = z
      .object({
        assetId: z.string().optional(),
        background: loopPatternSchema.optional(),
        name: z.string().max(100).optional(),
      })
      .strict()
      .parse(req.body || {});
    const p = await store.create(v.assetId, v.name, v.background);
    notify(p);
    return p;
  });
  app.get("/api/projects/:id", async (req: any) => store.get(req.params.id));
  app.post("/api/projects/:id/commands", async (req: any) => {
    const v = z
      .object({
        revision: z.number().int(),
        commands: z.array(z.unknown()).min(1).max(100),
      })
      .strict()
      .parse(req.body);
    const p = await store.update(req.params.id, v.commands, v.revision);
    notify(p);
    return p;
  });
  app.post("/api/projects/:id/:direction", async (req: any) => {
    if (!["undo", "redo", "restore-connected"].includes(req.params.direction))
      throw new Error("Unknown history operation");
    const revision = z.number().int().parse(req.body?.revision);
    const p = await store.history(
      req.params.id,
      req.params.direction,
      revision,
    );
    notify(p);
    return p;
  });
  app.route({
    method: ["GET", "POST"],
    url: "/api/projects/:id/preview",
    handler: async (req: any, reply) => {
      const q = z
        .object({
          width: z.coerce.number().int().min(16).max(1536).default(1080),
          height: z.coerce.number().int().min(16).max(1536).optional(),
          time: z.coerce.number().min(0).max(36000).default(0),
          node: z.string().optional(),
          lastConnected: z.literal("true").optional(),
          original: z.enum(["true", "false"]).optional(),
          style: z.string().optional(),
          variant: z
            .enum([
              "crossReeded",
              "hammered",
              "diamond",
              "hexagon",
              "ripple",
              "iceCrackle",
              "chevron",
              "seedy",
              "pixel",
              "jello",
            ])
            .optional(),
          v: z.string().optional(),
          layout: layoutIdSchema.optional(),
        })
        .strict()
        .parse(req.query);
      const p = q.lastConnected
        ? await store.connectedPreview(req.params.id)
        : await store.get(req.params.id);
      let doc = p;
      if (req.method === "POST") {
        if (q.lastConnected || q.style || q.original === "true")
          throw Error(
            "Draft commands require an edited preview of the current project.",
          );
        const draft = z
          .object({
            revision: z.number().int().nonnegative(),
            commands: z.array(z.unknown()).min(1).max(100),
          })
          .strict()
          .parse(req.body);
        doc = applyCommands(p, draft.commands, draft.revision);
        await store.assertAssets(doc);
      }
      const native = outputSettings(doc, q.node);
      const factor = Math.min(
          q.width / native.width,
          (q.height || 1536) / native.height,
        ),
        width = Math.max(1, Math.round(native.width * factor)),
        height = Math.max(1, Math.round(native.height * factor));
      // store.get returns a fresh parsed record for this request.
      if (q.style) {
        let n = connectedNodes(doc, q.node || doc.outputId).find(
          (n) => n.type === "style",
        );
        if (!n) {
          const incoming = doc.edges.find(
            (e) => e.target === (q.node || doc.outputId),
          );
          if (incoming) {
            let id = "preview-style";
            while (doc.nodes.some((n) => n.id === id)) id += "-";
            n = {
              id,
              type: "style",
              mode: q.style,
              params: {},
              enabled: true,
              position: { x: 0, y: 0 },
            };
            doc.nodes.push(n);
            doc.edges.push({
              id: id + "-input",
              source: incoming.source,
              target: id,
              port: "a",
            });
            incoming.source = id;
          }
        }
        if (!n)
          throw Error("Connect an input to preview a style on this node.");
        n.enabled = true;
        n.mode = q.style;
        n.params =
          q.style === "liquidglass" && q.variant
            ? { glassVariant: q.variant }
            : {};
      }
      const abort = new AbortController();
      reply.raw.once("close", () => abort.abort());
      const out = await previewRenderer.render(
        doc,
        {
          width,
          height: Math.min(1536, height),
          time: q.time,
          targetNode: q.node,
          original: q.original === "true",
          layoutId: q.layout,
          layoutWidth: q.layout
            ? Math.round(
                layoutById(q.layout).width *
                  Math.min(
                    q.width / layoutById(q.layout).width,
                    (q.height || 1536) / layoutById(q.layout).height,
                  ),
              )
            : undefined,
        },
        abort.signal,
      );
      return reply
        .type("image/png")
        .header("X-Project-Revision", p.revision)
        .header("Cache-Control", "no-store")
        .send(out.png);
    },
  });
  app.get("/api/projects/:id/recipe", async (req: any) => ({
    recipe: encodeRecipe(await store.get(req.params.id)),
  }));
  app.post("/api/projects/:id/recipe", async (req: any) => {
    const v = z
      .object({ recipe: z.string().max(100000), revision: z.number().int() })
      .strict()
      .parse(req.body);
    const p = await store.applyRecipe(req.params.id, v.recipe, v.revision);
    notify(p);
    return p;
  });
  app.get("/api/presets", async () => store.listPresets());
  app.post("/api/presets", async (req: any) => {
    const v = z
      .union([
        z.object({ name: z.string(), projectId: idSchema }).strict(),
        z.object({ name: z.string(), recipe: z.string().max(100000) }).strict(),
      ])
      .parse(req.body);
    const preset =
      "recipe" in v
        ? await store.importPreset(v.name, v.recipe)
        : await store.savePreset(v.name, await store.get(v.projectId));
    broadcast({ type: "presets" });
    return preset;
  });
  app.get("/api/export-schema", async () => ({
    schema: z.toJSONSchema(exportSchema),
    limits: {
      stillEdge: STILL_MAX_EDGE,
      stillPixels: STILL_MAX_PIXELS,
      videoEdge: VIDEO_MAX_EDGE,
      gifEdge: GIF_MAX_EDGE,
    },
    pngRecipe:
      "Contains editable look settings, not the original hidden source pixels.",
  }));
  app.get("/api/preferences", async () => {
    try {
      return JSON.parse(
        await readFile(join(store.data, "preferences.json"), "utf8"),
      );
    } catch {
      return { favorites: [] };
    }
  });
  app.post("/api/preferences", async (req: any) => {
    const v = z
      .object({ favorites: z.array(z.string()).max(200) })
      .strict()
      .parse(req.body);
    await store.atomic(join(store.data, "preferences.json"), v);
    broadcast({ type: "preferences", favorites: v.favorites });
    return v;
  });
  const registerEditor = registerWorkspaces(app);
  app.get("/api/events", async (req, reply) => {
    const { projectId } = z
      .object({ projectId: idSchema.optional() })
      .parse(req.query);
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    reply.raw.write('data: {"type":"connected"}\n\n');
    if (projectId) registerEditor(projectId, reply.raw);
    clients.add(reply.raw);
    req.raw.on("close", () => clients.delete(reply.raw));
  });
  app.addHook("onClose", async () => {
    for (const c of clients) c.end();
  });
  app.post("/api/import-project", async (req: any) => {
    const p = await store.importPortable(req.body);
    broadcast({ type: "assets" });
    notify(p);
    return p;
  });
  app.post("/api/projects/:id/export", async (req: any) => {
    const p = await store.get(req.params.id);
    const { revision, ...options } = z
      .object({ revision: z.number().int().nonnegative().optional() })
      .passthrough()
      .parse(req.body);
    if (revision !== undefined && p.revision !== revision)
      throw Error(
        "Revision conflict. Preview the latest project before exporting.",
      );
    return jobs.start(p, options);
  });
  app.get("/api/exports", async () => jobs.list());
  app.get("/api/jobs/:id", async (req: any) => jobs.get(req.params.id));
  app.post("/api/jobs/:id/cancel", async (req: any) =>
    jobs.cancel(req.params.id),
  );
  app.get("/outputs/:project/:file", async (req: any, reply) => {
    idSchema.parse(req.params.project);
    if (
      req.params.file !== req.params.file.split(/[\\/]/).at(-1) ||
      req.params.file.includes("..")
    )
      throw new Error("Invalid output filename");
    const path = join(store.outputs, req.params.project, req.params.file);
    await stat(path);
    reply.header(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(req.params.file)}`,
    );
    const ext = req.params.file.split(".").at(-1);
    reply.type(
      (
        {
          png: "image/png",
          jpg: "image/jpeg",
          mp4: "video/mp4",
          gif: "image/gif",
          svg: "image/svg+xml",
          html: "text/html",
          json: "application/json",
        } as Record<string, string>
      )[ext] || "text/plain",
    );
    return reply.send(createReadStream(path));
  });
  const ui = join(root, "dist", "ui");
  if (!dev && existsSync(ui)) {
    await app.register(staticPlugin, { root: ui, prefix: "/" });
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith("/api/") || req.url.startsWith("/assets/"))
        return reply.code(404).send({ error: "Not found" });
      return reply.sendFile("index.html");
    });
  } else
    app.get("/", async (req, reply) =>
      reply
        .type("text/html")
        .send(
          "<h1>ASCII Studio</h1><p>The local renderer is ready. Build the interface to open Studio.</p>",
        ),
    );
  if (bootstrapDemo && (await store.list()).length === 0) {
    const demo = await makeDemo(store);
    await store.create(demo.id, "Alpine dusk");
  }
  return { app, token, store, resolveAsset, notify, jobs, ai };
}
