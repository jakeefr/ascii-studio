import {
  mkdir,
  readFile,
  writeFile,
  rename,
  readdir,
  stat,
} from "node:fs/promises";
import { resolve, join, basename, extname, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { loadImage } from "@napi-rs/canvas";
import { readPngRecipe } from "./png-recipe.js";
import {
  listLocalFonts,
  importLocalFont,
  fontDirectory,
} from "../engine/fonts.js";
import { STILL_MAX_EDGE, STILL_MAX_PIXELS } from "../shared/limits.js";
import {
  idSchema,
  projectSchema,
  type Project,
  type Asset,
  type Command,
} from "../shared/model.js";
import {
  createProject,
  applyCommands,
  validateGraph,
  encodeRecipe,
  decodeRecipe,
} from "../shared/project.js";
import { probeVideo } from "./media.js";
import { sourceForNode, hasPreviewInput } from "../shared/source.js";
type RecordFile = { project: Project; past: Project[]; future: Project[] };
export type Preset = {
  id: string;
  name: string;
  recipe: string;
  createdAt: string;
};
// Windows readers and antivirus scanners can briefly deny replacement.
// Never remove the destination: keep its last valid version until rename succeeds.
export async function renameWithRetry(
  from: string,
  to: string,
  move: (a: string, b: string) => Promise<void> = rename,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      await move(from, to);
      return;
    } catch (error) {
      if (
        !["EPERM", "EACCES", "EBUSY"].includes(
          (error as NodeJS.ErrnoException).code || "",
        ) ||
        attempt >= 9
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}
export class StudioStore {
  readonly root: string;
  readonly data: string;
  readonly outputs: string;
  private locks = new Map<string, Promise<unknown>>();
  constructor(root: string) {
    this.root = resolve(root);
    this.data = join(this.root, ".local-data");
    this.outputs = join(this.root, "outputs");
  }
  async init() {
    await Promise.all(
      ["assets", "projects", "presets", "jobs", "temp"].map((d) =>
        mkdir(join(this.data, d), { recursive: true }),
      ),
    );
    await mkdir(this.outputs, { recursive: true });
    return this;
  }
  async atomic(path: string, data: unknown) {
    return this.serial("file:" + path, async () => {
      await mkdir(resolve(path, ".."), { recursive: true });
      const temp = path + "." + crypto.randomUUID() + ".tmp";
      await writeFile(
        temp,
        typeof data === "string" ? data : JSON.stringify(data),
      );
      await renameWithRetry(temp, path);
    });
  }
  private async serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(id) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    this.locks.set(id, next);
    try {
      return await next;
    } finally {
      if (this.locks.get(id) === next) this.locks.delete(id);
    }
  }
  private projectPath(id: string) {
    return join(this.data, "projects", idSchema.parse(id), "project.json");
  }
  async importAsset(input: {
    path?: string;
    bytes?: Buffer;
    name?: string;
    role?: "source" | "reference";
  }): Promise<Asset> {
    await this.init();
    if (input.path && !isAbsolute(input.path))
      throw new Error("Attachment path must be absolute");
    let bytes = input.bytes;
    const file = input.path ? resolve(input.path) : undefined;
    if (file) {
      const info = await stat(file);
      if (!info.isFile() || info.size > 512e6)
        throw new Error("Choose a media file smaller than 512 MB");
      bytes = await readFile(file);
    }
    if (!bytes || bytes.length === 0 || bytes.length > 512e6)
      throw new Error("Choose a media file smaller than 512 MB");
    const name = basename(input.name || file || "image.png").slice(0, 200);
    const ext = extname(name).toLowerCase();
    const video = [".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"].includes(
      ext,
    );
    let extension = ext.slice(1),
      mime = "";
    if (!video) {
      if (
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ) {
        extension = "png";
        mime = "image/png";
      } else if (bytes[0] === 255 && bytes[1] === 216) {
        extension = "jpg";
        mime = "image/jpeg";
      } else if (
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
      ) {
        extension = "webp";
        mime = "image/webp";
      } else if (bytes.toString("ascii", 0, 3) === "GIF") {
        extension = "gif";
        mime = "image/gif";
      } else if (bytes.toString("ascii", 0, 2) === "BM") {
        extension = "bmp";
        mime = "image/bmp";
      } else if (
        bytes.toString("ascii", 4, 8) === "ftyp" &&
        bytes.toString("ascii", 8, 32).includes("avif")
      ) {
        extension = "avif";
        mime = "image/avif";
      } else
        throw new Error(
          "Use PNG, JPEG, WebP, GIF, BMP or AVIF. SVG source files are not supported.",
        );
      if (bytes.length > 130e6)
        throw new Error("Images must be smaller than 130 MB");
    } else
      mime =
        ext === ".webm"
          ? "video/webm"
          : ext === ".mov"
            ? "video/quicktime"
            : "video/mp4";
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const role = input.role || "source";
    const id = sha256.slice(0, 32) + (role === "reference" ? "-ref" : "");
    return this.serial("asset-" + id, async () => {
      try {
        return await this.getAsset(id);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
      const path = join(this.data, "assets", `${sha256}.${extension}`);
      await writeFile(path, bytes, { flag: "wx" }).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
      let metadata: {
        width: number;
        height: number;
        duration?: number;
        fps?: number;
        timestamps?: number[];
        hasAudio?: boolean;
      };
      if (video) metadata = await probeVideo(path);
      else {
        const img = await loadImage(bytes);
        metadata = { width: img.width, height: img.height };
      }
      if (
        !metadata.width ||
        !metadata.height ||
        metadata.width * metadata.height > STILL_MAX_PIXELS
      )
        throw new Error(
          "Media must be at most 64 megapixels on this local runtime",
        );
      if (video && (metadata.duration || 0) > 300)
        throw new Error("Video clips must be five minutes or shorter");
      const asset: Asset = {
        id,
        sha256,
        name,
        kind: video ? "video" : "image",
        mime,
        extension,
        size: bytes.length,
        ...metadata,
        role,
        createdAt: new Date().toISOString(),
        path,
      };
      if (extension === "png") {
        try {
          const recipe = readPngRecipe(bytes);
          if (recipe) {
            asset.embeddedRecipe = recipe;
            asset.renderedSource = true;
          }
        } catch (e) {
          asset.recipeWarning = (e as Error).message;
          if (asset.recipeWarning.includes("ASCII Magic recipe"))
            asset.renderedSource = true;
        }
      }
      await this.atomic(join(this.data, "assets", id + ".json"), asset);
      return asset;
    });
  }
  async recordDerivation(
    id: string,
    derivation: NonNullable<Asset["derivations"]>[number],
  ): Promise<Asset> {
    return this.serial("asset-" + id, async () => {
      const asset = await this.getAsset(id);
      asset.derivations ||= [];
      if (!asset.derivations.some((d) => d.jobId === derivation.jobId))
        asset.derivations.push(structuredClone(derivation));
      await this.atomic(
        join(this.data, "assets", idSchema.parse(id) + ".json"),
        asset,
      );
      return asset;
    });
  }
  async getAsset(id: string): Promise<Asset> {
    const data = JSON.parse(
      await readFile(
        join(this.data, "assets", idSchema.parse(id) + ".json"),
        "utf8",
      ),
    );
    data.path = join(this.data, "assets", `${data.sha256}.${data.extension}`);
    if (
      !/^[a-f\d]{64}$/.test(data.sha256) ||
      ![
        "png",
        "jpg",
        "webp",
        "gif",
        "bmp",
        "avif",
        "mp4",
        "mov",
        "webm",
        "mkv",
        "avi",
        "m4v",
      ].includes(data.extension)
    )
      throw new Error("Corrupt asset metadata");
    return data;
  }
  async listAssets(): Promise<Asset[]> {
    await this.init();
    const files = (await readdir(join(this.data, "assets"))).filter((f) =>
      f.endsWith(".json"),
    );
    return Promise.all(files.map((f) => this.getAsset(f.slice(0, -5))));
  }
  async assertAssets(p: Project) {
    for (const n of p.nodes)
      if (n.processing?.depth?.assetId) {
        const map = await this.getAsset(n.processing.depth.assetId);
        if (map.kind !== "image")
          throw Error("Depth must reference an imported image map");
        await stat(map.path);
      }
    for (const n of p.nodes)
      if (n.type === "source" && n.assetId) {
        const a = await this.getAsset(n.assetId);
        if (a.role !== "source")
          throw new Error(
            "A reference cannot replace a source. Import it with the source role first.",
          );
        await stat(a.path);
      }
    if (p.primaryVideoId) {
      const a = await this.getAsset(p.primaryVideoId);
      if (
        a.kind !== "video" ||
        !p.nodes.some((n) => n.type === "source" && n.assetId === a.id)
      )
        throw new Error("Primary video must be connected to a source node");
    }
  }
  async create(assetId?: string, name?: string, background?: Exclude<Project["animation"]["pattern"], "pulse">): Promise<Project> {
    await this.init();
    const p = createProject(assetId, name ?? (background ? "ASCII background" : undefined));
    if (background) {
      if (assetId) throw Error("A procedural background does not use an image.");
      p.width = 1280;
      p.height = 720;
      p.nodes[0].mode = "gradient";
      p.nodes[0].params = {color1:"#bafa7a",color2:"#35afdc",angle:32};
      Object.assign(p.nodes[1].params,{
        backdrop:"solid", background:"#070c12",charPreset:"custom",
        customChars:" .:;+x*#%@",
        fontSize:18,
      });
      p.animation = {...p.animation, enabled:true, pattern:background, cycles:1, density:4, amount:95, duration:6};
      validateGraph(p,true);
    }
    if (assetId) {
      const a = await this.getAsset(assetId);
      p.width = Math.min(STILL_MAX_EDGE, a.width);
      p.height = Math.round((a.height * p.width) / a.width);
      if (p.height > STILL_MAX_EDGE) {
        p.width = Math.round((p.width * STILL_MAX_EDGE) / p.height);
        p.height = STILL_MAX_EDGE;
      }
      p.width = Math.max(16, p.width);
      p.height = Math.max(16, p.height);
      if (a.kind === "video") p.primaryVideoId = a.id;
    }
    await this.assertAssets(p);
    await this.atomic(this.projectPath(p.id), {
      project: p,
      past: [],
      future: [],
    });
    return p;
  }
  private async record(id: string): Promise<RecordFile> {
    const r = JSON.parse(await readFile(this.projectPath(id), "utf8"));
    r.project = projectSchema.parse(r.project);
    validateGraph(r.project);
    r.past ??= [];
    r.future ??= [];
    return r;
  }
  async get(id: string): Promise<Project> {
    return (await this.record(id)).project;
  }
  async list(): Promise<Project[]> {
    await this.init();
    const dirs = await readdir(join(this.data, "projects"));
    return (await Promise.all(dirs.map((id) => this.get(id).catch(() => null))))
      .filter((p): p is Project => !!p)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async update(
    id: string,
    commands: unknown[],
    revision: number,
  ): Promise<Project> {
    return this.serial(id, async () => {
      const r = await this.record(id);
      const next = applyCommands(r.project, commands, revision);
      await this.assertAssets(next);
      r.past.push(r.project);
      r.past = r.past.slice(-50);
      r.project = next;
      r.future = [];
      await this.atomic(this.projectPath(id), r);
      return next;
    });
  }
  private lastConnected(record: RecordFile): Project {
    const previous = record.past.findLast((p) => hasPreviewInput(p));
    if (!previous)
      throw new Error("No connected version in this project's undo history.");
    const project = projectSchema.parse(previous);
    validateGraph(project, true);
    return project;
  }
  async connectedPreview(id: string) {
    const record = await this.record(id);
    return hasPreviewInput(record.project)
      ? record.project
      : this.lastConnected(record);
  }
  async history(
    id: string,
    direction: "undo" | "redo" | "restore-connected",
    revision: number,
  ): Promise<Project> {
    return this.serial(id, async () => {
      const r = await this.record(id);
      if (r.project.revision !== revision)
        throw new Error("Revision conflict. Read the project and retry.");
      if (direction === "restore-connected") {
        if (hasPreviewInput(r.project))
          throw new Error("The output is already connected.");
        const previous = this.lastConnected(r);
        const next = {
          ...previous,
          name: r.project.name,
          revision: revision + 1,
          updatedAt: new Date().toISOString(),
        };
        await this.assertAssets(next);
        await this.atomic(this.projectPath(id), {
          project: next,
          past: [...r.past.slice(-49), r.project],
          future: [],
        });
        return next;
      }
      const from = direction === "undo" ? r.past : r.future,
        to = direction === "undo" ? r.future : r.past;
      const prev = from.pop();
      if (!prev) throw new Error(`Nothing to ${direction}`);
      to.push(r.project);
      r.project = {
        ...prev,
        revision: r.project.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      await this.assertAssets(r.project);
      await this.atomic(this.projectPath(id), r);
      return r.project;
    });
  }
  async applyRecipe(
    id: string,
    code: string,
    revision: number,
  ): Promise<Project> {
    return this.serial(id, async () => {
      const r = await this.record(id);
      if (r.project.revision !== revision) throw new Error("Revision conflict");
      const recipe = decodeRecipe(code);
      const oldSources = r.project.nodes.filter((n) => n.type === "source");
      const used = new Set<string>();
      for (const n of recipe.nodes)
        if (n.type === "source") {
          const old =
            oldSources.find((o) => o.id === n.id && !used.has(o.id)) ||
            oldSources.find((o) => !used.has(o.id)) ||
            oldSources[0];
          if (old) {
            used.add(old.id);
            n.params = structuredClone(old.params);
            if (old.assetId) n.assetId = old.assetId;
            else delete n.assetId;
            if (old.mode) n.mode = old.mode;
            else delete n.mode;
          }
        }
      const next = {
        ...r.project,
        ...recipe,
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      };
      for (const n of next.nodes) {
        const depth = n.processing?.depth;
        if (!depth) continue;
        const source = sourceForNode(next, n.id);
        let valid = false;
        if (
          source?.assetId &&
          depth.sourceAssetId === source.assetId &&
          depth.assetId
        ) {
          try {
            const asset = await this.getAsset(source.assetId);
            await this.getAsset(depth.assetId);
            valid = !depth.sourceHash || depth.sourceHash === asset.sha256;
          } catch {}
        }
        if (!valid) {
          depth.enabled = false;
          delete depth.assetId;
          delete depth.sourceAssetId;
          delete depth.sourceHash;
        }
      }
      validateGraph(next);
      await this.assertAssets(next);
      r.past.push(r.project);
      r.project = next;
      r.future = [];
      await this.atomic(this.projectPath(id), r);
      return next;
    });
  }
  async listPresets(): Promise<Preset[]> {
    await this.init();
    const files = await readdir(join(this.data, "presets"));
    return Promise.all(
      files
        .filter((f) => f.endsWith(".json"))
        .map(async (f) =>
          JSON.parse(await readFile(join(this.data, "presets", f), "utf8")),
        ),
    );
  }
  async savePreset(name: string, p: Project): Promise<Preset> {
    return this.importPreset(name, encodeRecipe(p));
  }
  async importPreset(name: string, recipe: string): Promise<Preset> {
    decodeRecipe(recipe);
    if (!name.trim() || name.length > 100)
      throw new Error("Name the preset using 1–100 characters");
    const preset = {
      id: crypto.randomUUID(),
      name,
      recipe,
      createdAt: new Date().toISOString(),
    };
    await this.atomic(join(this.data, "presets", preset.id + ".json"), preset);
    return preset;
  }
  async portable(p: Project) {
    const requestedFonts = new Set(
      [
        p.text.font,
        ...p.nodes.flatMap((n) => [n.text?.font, n.params.kcCustomFont]),
      ].filter(
        (f): f is string => typeof f === "string" && f.startsWith("FormFont-"),
      ),
    );
    const localFonts = await listLocalFonts(this.root);
    for (const family of requestedFonts)
      if (!localFonts.some((f) => f.family === family))
        throw Error("Missing uploaded font dependency: " + family);
    const ids = new Set(
      p.nodes.flatMap((n) =>
        [
          n.assetId,
          n.processing?.depth?.assetId,
          n.processing?.depth?.sourceAssetId,
        ].filter((id): id is string => !!id),
      ),
    );
    const pending = [...ids];
    for (let i = 0; i < pending.length; i++) {
      const asset = await this.getAsset(pending[i]);
      for (const derivation of asset.derivations || [])
        for (const id of [
          derivation.sourceAssetId,
          ...derivation.references.map((r) => r.assetId),
        ])
          if (!ids.has(id)) {
            ids.add(id);
            pending.push(id);
          }
      if (ids.size > 64)
        throw Error("Portable project has more than64 referenced assets");
    }
    return {
      format: "ascii-studio/project-v1",
      fonts: await Promise.all(
        localFonts
          .filter((f) => requestedFonts.has(f.family))
          .map(async (f) => ({
            ...f,
            data: (
              await readFile(join(fontDirectory(this.root), f.id + ".font"))
            ).toString("base64"),
          })),
      ),
      project: { ...p, schema: "ascii-studio/v1" },
      assets: await Promise.all(
        [...ids].map(async (id) => {
          const a = await this.getAsset(id);
          return {
            id,
            name: a.name,
            role: a.role,
            sha256: a.sha256,
            derivations: a.derivations,
            data: (await readFile(a.path)).toString("base64"),
          };
        }),
      ),
    };
  }
  async importPortable(raw: unknown): Promise<Project> {
    const v = raw as any;
    if (
      !["ascii-studio/project-v1", "form-studio/project-v1"].includes(
        v?.format,
      ) ||
      !Array.isArray(v.assets) ||
      v.assets.length > 64
    )
      throw new Error("Not an ASCII Studio project package");
    const p = projectSchema.parse(v.project);
    if (
      v.fonts !== undefined &&
      (!Array.isArray(v.fonts) || v.fonts.length > 32)
    )
      throw Error("Invalid packaged fonts");
    for (const font of v.fonts || []) {
      const imported = await importLocalFont(this.root, {
        name: font.name,
        base64: font.data,
      });
      if (imported.sha256 !== font.sha256 || imported.family !== font.family)
        throw Error("Packaged font hash does not match");
    }
    const map = new Map<string, string>();
    for (const a of v.assets) {
      if (typeof a.data !== "string" || a.data.length > 700e6)
        throw new Error("Invalid packaged media");
      const imported = await this.importAsset({
        bytes: Buffer.from(a.data, "base64"),
        name: a.name,
        role: a.role === "reference" ? "reference" : "source",
      });
      if (imported.sha256 !== a.sha256)
        throw new Error("Packaged source hash does not match");
      map.set(a.id, imported.id);
    }
    for (const n of p.nodes)
      if (n.assetId) {
        if (!map.has(n.assetId)) throw new Error("Missing packaged source");
        n.assetId = map.get(n.assetId);
      }
    for (const n of p.nodes)
      if (n.processing?.depth) {
        const d = n.processing.depth;
        if (d.assetId) {
          if (!map.has(d.assetId)) throw Error("Missing packaged depth map");
          d.assetId = map.get(d.assetId);
        }
        if (d.sourceAssetId)
          d.sourceAssetId = map.get(d.sourceAssetId) || d.sourceAssetId;
      }
    for (const a of v.assets)
      for (const raw of a.derivations || []) {
        if (
          !raw ||
          !map.has(raw.sourceAssetId) ||
          !Array.isArray(raw.references) ||
          raw.references.some((r: any) => !map.has(r.assetId))
        )
          throw Error(
            "Packaged generation lineage is missing source/reference media",
          );
        const source = await this.getAsset(map.get(raw.sourceAssetId)!);
        if (source.sha256 !== raw.sourceHash)
          throw Error("Packaged generation source hash does not match");
        const refs = await Promise.all(
          raw.references.map(async (r: any) => {
            const asset = await this.getAsset(map.get(r.assetId)!);
            if (asset.sha256 !== r.sha256)
              throw Error("Packaged reference hash does not match");
            return { assetId: asset.id, sha256: asset.sha256 };
          }),
        );
        await this.recordDerivation(map.get(a.id)!, {
          ...raw,
          sourceAssetId: source.id,
          references: refs,
        });
      }
    if (p.primaryVideoId) p.primaryVideoId = map.get(p.primaryVideoId);
    p.id = crypto.randomUUID();
    p.revision = 0;
    p.createdAt = p.updatedAt = new Date().toISOString();
    validateGraph(p);
    await this.assertAssets(p);
    await this.atomic(this.projectPath(p.id), {
      project: p,
      past: [],
      future: [],
    });
    return p;
  }
}
