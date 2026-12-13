import { useLayoutEffect, useEffect, useRef, useState } from "react";
import {
  X,
  Download,
  Copy,
  Check,
  Upload,
  Plus,
  FileImage,
  FolderOpen,
  ArrowUpRight,
  Image as ImageIcon,
} from "lucide-react";
import type { StudioState } from "./state.js";
import { api, fileBase64 } from "./api.js";
import { fullHdFrame, outputSettings } from "../shared/output.js";
import type { Job, Project, PublicAsset } from "../shared/model.js";
import { PreviewImage, DisconnectedPreview } from "./PreviewImage.js";
import { isRender } from "../shared/explore.js";
import { connectedNodes, hasPreviewInput } from "../shared/source.js";
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"modal " + (wide ? "wide" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function ExportDialog({
  initialFormat = "png",
  s,
  onClose,
  job,
  setJob,
}: {
  s: StudioState;
  onClose: () => void;
  initialFormat?: "mp4" | "png";
  job?: Job;
  setJob: (j: Job | undefined) => void;
}) {
  const [format, setFormat] = useState<string>(initialFormat),
    [scale, setScale] = useState(1),
    [useFullHd, setUseFullHd] = useState(false),
    [mute, setMute] = useState(false),
    [duration, setDuration] = useState(s.project!.animation.duration),
    [fps, setFps] = useState("source"),
    [acceleration, setAcceleration] = useState("auto"),
    [jpegQuality, setJpegQuality] = useState(92),
    [matte, setMatte] = useState("#080808"),
    [includeRecipe, setIncludeRecipe] = useState(true),
    [glyphLayout, setGlyphLayout] = useState("cells"),
    [glyphColor, setGlyphColor] = useState("source"),
    [glyphBackground, setGlyphBackground] = useState("project"),
    [glyphInk, setGlyphInk] = useState("#ffffff"),
    [glyphPaper, setGlyphPaper] = useState("#080808"),
    [trimGlyphs, setTrimGlyphs] = useState(false),
    [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const p = s.project!;
  const native = outputSettings(p);
  const supportsFullHd = ["mp4", "gif", "png", "jpeg"].includes(format);
  const hd = supportsFullHd && useFullHd ? fullHdFrame(native) : undefined;
  const dimension = (size: number) => {
    const pixels = Math.round(size * scale);
    return format === "mp4" ? Math.ceil(pixels / 2) * 2 : pixels;
  };
  const disconnected = format !== "project" && !hasPreviewInput(p);
  const activeVideo = connectedNodes(p).some((n) =>
    s.assets.some((a) => a.id === n.assetId && a.kind === "video"),
  );
  const terminal =
    job && ["complete", "failed", "cancelled"].includes(job.status);
  useEffect(() => {
    if (!job || terminal) return;
    let active = true,
      delay = 25;
    const poll = async () => {
      try {
        const update = await api<Job>("/jobs/" + job.id);
        if (!active) return;
        setJob(update);
        if (!["queued", "running"].includes(update.status)) return;
      } catch (e) {
        if (!active) return;
        setError((e as Error).message);
      }
      delay = Math.min(500, delay * 2);
      timer = setTimeout(poll, delay);
    };
    let timer = setTimeout(poll, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [job?.id, terminal]);
  async function start() {
    setError("");
    setWorking(true);
    setJob(undefined);
    try {
      setJob(
        await api(`/projects/${p.id}/export`, {
          format,
          time: s.previewTime,
          ...(hd ? { resolution: "1080p" } : { scale }),
          mute,
          ...(format === "png" ? { includeRecipe } : {}),
          ...(format === "jpeg" ? { jpegQuality, matte } : {}),
          ...(["mp4", "gif"].includes(format) ? { acceleration } : {}),
          ...(["mp4", "gif"].includes(format) && fps !== "source"
            ? { fps: Number(fps) }
            : {}),
          ...(["txt", "md", "html", "svg", "json"].includes(format)
            ? {
                glyphs: {
                  ...(["txt", "md"].includes(format)
                    ? { trimTrailingSpaces: trimGlyphs }
                    : {
                        colorMode: glyphColor,
                        foreground: glyphInk,
                        background: glyphBackground,
                        backgroundColor: glyphPaper,
                      }),
                  ...(format === "html" ? { layout: glyphLayout } : {}),
                },
              }
            : {}),
          ...(["mp4", "gif"].includes(format) && !activeVideo
            ? { duration }
            : {}),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const busy = working || (job && !terminal);
  return (
    <Modal title="Export artwork" onClose={onClose}>
      <div
        className="export-body"
        onChangeCapture={() => {
          if (terminal) setJob(undefined);
        }}
      >
        <p className="modal-description">
          A finished file, made from this project.
        </p>
        <h3>Format</h3>
        <div className="format-grid">
          {[
            ["png", "PNG"],
            ["jpeg", "JPEG"],
            ["mp4", "MP4"],
            ["gif", "GIF"],
            ["txt", "Text"],
            ["html", "HTML"],
            ["svg", "SVG"],
            ["json", "JSON"],
            ["md", "Markdown"],
            ["project", "Project"],
          ].map(([id, label]) => (
            <button
              disabled={!!busy}
              className={format === id ? "active" : ""}
              onClick={() => {
                setJob(undefined);
                setFormat(id);
                if (id === "gif" && duration > 15) setDuration(15);
                setError("");
              }}
              key={id}
            >
              {label}
            </button>
          ))}
        </div>
        <h3>Resolution</h3>
        <div className="scale-options">
          {[0.25, 0.5, 1, 2, 3, 4].map((n) => (
            <button
              disabled={!!busy}
              className={!hd && scale === n ? "active" : ""}
              aria-pressed={!hd && scale === n}
              key={n}
              onClick={() => {
                setUseFullHd(false);
                setScale(n);
                setJob(undefined);
                setError("");
              }}
            >
              {n}×
            </button>
          ))}
          {supportsFullHd && (
            <button
              disabled={!!busy}
              className={hd ? "active" : ""}
              aria-pressed={!!hd}
              onClick={() => {
                setUseFullHd(true);
                setJob(undefined);
                setError("");
              }}
            >
              1080p
            </button>
          )}
          <code aria-live="polite">
            {hd?.width ?? dimension(native.width)} ×{" "}
            {hd?.height ?? dimension(native.height)} px
          </code>
        </div>
        {hd?.padded && (
          <p className="fine-print">
            The artwork stays centered with{" "}
            {format === "png"
              ? "transparent"
              : format === "jpeg"
                ? "matte"
                : "black"}{" "}
            margins to preserve its aspect ratio.
          </p>
        )}
        {format === "png" && (
          <label className="toggle-line">
            <span>Embed editable look recipe</span>
            <input
              type="checkbox"
              checked={includeRecipe}
              disabled={!!busy}
              onChange={(e) => setIncludeRecipe(e.target.checked)}
            />
            <span className="toggle-visual" />
          </label>
        )}
        {format === "jpeg" && (
          <>
            <label className="field">
              JPEG quality
              <input
                aria-label="JPEG quality"
                type="range"
                min={1}
                max={100}
                value={jpegQuality}
                onChange={(e) => setJpegQuality(Number(e.target.value))}
                disabled={!!busy}
              />
              <code>{jpegQuality}%</code>
            </label>
            <label className="color-line">
              Matte colour
              <input
                aria-label="JPEG matte"
                type="color"
                value={matte}
                onChange={(e) => setMatte(e.target.value)}
                disabled={!!busy}
              />
            </label>
          </>
        )}
        {["mp4", "gif"].includes(format) && (
          <>
            <label className="select-line">
              Acceleration
              <select
                aria-label="Acceleration"
                disabled={!!busy}
                value={acceleration}
                onChange={(e) => {
                  setJob(undefined);
                  setAcceleration(e.target.value);
                }}
              >
                <option value="auto">Auto</option>
                <option value="gpu">Prefer GPU</option>
                <option value="cpu">CPU only</option>
              </select>
            </label>
            <p className="fine-print" role="status">
              {job?.acceleration ? (
                <>
                  {job.acceleration.renderer}
                  {job.acceleration.adapter
                    ? " (" + job.acceleration.adapter + ")"
                    : ""}{" "}
                  · {job.acceleration.encoder}
                  {job.acceleration.note && (
                    <>
                      <br />
                      {job.acceleration.note}
                    </>
                  )}
                </>
              ) : acceleration === "cpu" ? (
                "Use software rendering and encoding."
              ) : (
                <>
                  {acceleration === "auto"
                    ? "Larger exports use available hardware."
                    : "Try hardware even for short clips."}{" "}
                  Compatible ASCII styles use WebGPU.
                  {format === "mp4" &&
                    " MP4 can also use hardware encoding."}{" "}
                  CPU fallback is automatic.
                </>
              )}
            </p>
            <label className="select-line">
              Frame rate
              <select
                aria-label="Export frame rate"
                disabled={!!busy}
                value={fps}
                onChange={(e) => setFps(e.target.value)}
              >
                <option value="source">
                  {activeVideo
                    ? "Source cadence"
                    : p.animation.fps + " fps · project"}
                </option>
                {[15, 20, 24, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} fps
                  </option>
                ))}
              </select>
            </label>
            <label className="toggle-line">
              <span>Include source audio</span>
              <input
                type="checkbox"
                disabled={!!busy || !activeVideo || format === "gif"}
                checked={activeVideo && !mute && format !== "gif"}
                onChange={(e) => setMute(!e.target.checked)}
              />
              <span className="toggle-visual" />
            </label>
            {!activeVideo && (
              <label className="select-line">
                Loop length
                <select
                  aria-label="Loop length"
                  disabled={!!busy}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                >
                  {Array.from(
                    { length: format === "gif" ? 15 : 30 },
                    (_, i) => i + 1,
                  ).map((v) => (
                    <option key={v} value={v}>
                      {v} {v === 1 ? "second" : "seconds"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        {["txt", "html", "svg", "json", "md"].includes(format) && (
          <p className="fine-print">
            Character data needs a glyph style with a solid or transparent
            background. Raster effects, crop, text and mockup compositions
            cannot be represented as a character grid.
          </p>
        )}
        {format === "html" && (
          <label className="select-line">
            HTML layout
            <select
              aria-label="Character layout"
              value={glyphLayout}
              onChange={(e) => setGlyphLayout(e.target.value)}
            >
              <option value="cells">Fixed grid cells</option>
              <option value="lines">Preformatted lines</option>
            </select>
          </label>
        )}
        {["html", "svg", "json"].includes(format) && (
          <>
            <label className="select-line">
              Character colour
              <select
                aria-label="Character colour"
                value={glyphColor}
                onChange={(e) => setGlyphColor(e.target.value)}
              >
                <option value="source">Keep glyph colours</option>
                <option value="mono">Single ink</option>
              </select>
            </label>
            {glyphColor === "mono" && (
              <label className="color-line">
                Ink
                <input
                  type="color"
                  aria-label="Character ink"
                  value={glyphInk}
                  onChange={(e) => setGlyphInk(e.target.value)}
                />
              </label>
            )}
            <label className="select-line">
              Character background
              <select
                aria-label="Character background"
                value={glyphBackground}
                onChange={(e) => setGlyphBackground(e.target.value)}
              >
                <option value="project">Keep project paper</option>
                <option value="transparent">Transparent</option>
                <option value="solid">Solid paper</option>
              </select>
            </label>
            {glyphBackground === "solid" && (
              <label className="color-line">
                Paper
                <input
                  aria-label="Character paper"
                  type="color"
                  value={glyphPaper}
                  onChange={(e) => setGlyphPaper(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {["txt", "md"].includes(format) && (
          <label className="toggle-line">
            <span>Trim trailing spaces</span>
            <input
              type="checkbox"
              checked={trimGlyphs}
              onChange={(e) => setTrimGlyphs(e.target.checked)}
            />
            <span className="toggle-visual" />
          </label>
        )}
        {format === "project" && (
          <p className="fine-print">
            A portable project includes the original media and all editable
            settings.
          </p>
        )}
        {format === "gif" && (
          <p className="fine-print">
            GIF supports loops up to 15 seconds, 2048 pixels and 4 megapixels.
          </p>
        )}
        {job && !terminal && (
          <div className="export-progress">
            <div>
              <span>
                {job.status === "queued" ? "Queued" : "Rendering frames"}
              </span>
              <code>{job.progress}%</code>
            </div>
            <progress value={job.progress} max={100} />
            <button
              className="reset-link"
              onClick={() =>
                api<Job>(`/jobs/${job.id}/cancel`, {}).then(setJob)
              }
            >
              Cancel export
            </button>
          </div>
        )}
        {(error || job?.status === "failed") && (
          <p className="error-box" role="alert">
            {error || job?.error}
          </p>
        )}
        {job?.status === "cancelled" && (
          <p className="fine-print">
            Export cancelled. Partial files were discarded.
          </p>
        )}
        {job?.status === "complete" && job.result && (
          <a className="download-result" href={job.result.url} download>
            <Check size={17} />
            <span>
              Download{" "}
              {job.format === "jpeg" ? "JPEG" : job.format.toUpperCase()}
            </span>
            <Download size={16} />
          </a>
        )}
        {disconnected && (
          <p role="status" className="fine-print">
            Connect a source in Flow or restore a connected version before
            rendering. You can still save a portable project.
          </p>
        )}
        <button
          className="primary-button export-action"
          disabled={!!busy || !!s.pending || disconnected}
          onClick={start}
        >
          {busy
            ? "Exporting…"
            : `Export ${format === "jpeg" ? "JPEG" : format.toUpperCase()}`}
          <ArrowUpRight size={16} />
        </button>
        <p className="export-note">Original retained · Saved on this device</p>
      </div>
    </Modal>
  );
}
export function LibraryDialog({
  s,
  onClose,
  onImport,
}: {
  s: StudioState;
  onClose: () => void;
  onImport: () => void;
}) {
  const [tab, setTab] = useState("Projects"),
    [exports, setExports] = useState<Job[]>([]),
    [loading, setLoading] = useState(true),
    [opening, setOpening] = useState(false),
    [loadError, setLoadError] = useState(""),
    [exportError, setExportError] = useState(""),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    s.refresh()
      .catch((e) => {
        if (active) setLoadError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [s.refresh, reload]);
  const showExports = tab === "Exports" || tab === "Renders";
  const [fetching, setFetching] = useState(false);
  useEffect(() => {
    if (!showExports) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    setFetching(true);
    setExportError("");
    async function load() {
      try {
        const jobs = await api<Job[]>("/exports");
        if (!active) return;
        setExports(jobs.filter((j) => j.status === "complete" && j.result));
        if (jobs.some((j) => j.status === "running" || j.status === "queued"))
          timer = setTimeout(load, 1000);
      } catch (e) {
        if (active) setExportError((e as Error).message);
      } finally {
        if (active) setFetching(false);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showExports, reload]);
  async function openItem(request: () => Promise<Project>) {
    if (opening || s.pending) return;
    setOpening(true);
    setError("");
    try {
      const project = await request();
      s.accept(project, true);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setOpening(false);
    }
  }
  async function useAsset(a: PublicAsset) {
    const project = await api<Project>("/projects", {
      assetId: a.id,
      name: a.name.replace(/\.[^.]+$/, "").slice(0, 100) || "Untitled study",
    });
    if (!isRender(a)) return project;
    return api<Project>("/projects/" + project.id + "/commands", {
      revision: project.revision,
      commands: [{ type: "set-enabled", nodeId: "style", enabled: false }],
    });
  }
  const assets = s.assets.filter((a) => {
    if (tab === "References") return a.role === "reference";
    if (a.role !== "source") return false;
    if (tab === "Videos") return a.kind === "video";
    if (a.kind !== "image") return false;
    return tab === "Renders" ? isRender(a) : tab === "Photos" && !isRender(a);
  });
  const downloads = exports.filter(
    (j) =>
      tab === "Exports" ||
      (tab === "Renders" && ["png", "jpeg"].includes(j.format)),
  );
  const empty: Record<string, string> = {
    Projects: "Import a photo or video to start a project.",
    Photos: "Import a photo to use it as a source.",
    Renders: "Rendered images and PNG or JPEG exports will appear here.",
    Videos: "Import a video to use it as a source.",
    Recipes: "Save a look as a preset to reuse it here.",
    Exports: "Your finished exports will appear here.",
    References:
      "Add reference images in the Generative panel to see them here.",
  };
  const count =
    tab === "Projects"
      ? s.projects.length
      : tab === "Recipes"
        ? s.presets.length
        : assets.length + downloads.length;
  const busy = opening || !!s.pending,
    waiting = loading || (showExports && fetching);
  const failure = error || loadError || (showExports && exportError);
  return (
    <Modal title="Your library" onClose={onClose} wide>
      <div className="library-tabs">
        {[
          "Projects",
          "Photos",
          "Renders",
          "Videos",
          "Recipes",
          "Exports",
          "References",
        ].map((t) => (
          <button
            aria-pressed={tab === t}
            className={tab === t ? "active" : ""}
            key={t}
            onClick={() => {
              setTab(t);
              setError("");
            }}
          >
            {t}
          </button>
        ))}
        <span />
        <button disabled={busy} onClick={onImport}>
          <Upload size={14} />
          Import
        </button>
      </div>
      {failure && (
        <p role="alert" className="library-alert">
          {failure}{" "}
          {!error && (
            <button onClick={() => setReload((v) => v + 1)}>Retry</button>
          )}
        </p>
      )}
      <div className="library-grid" key={tab} aria-busy={waiting || busy}>
        {tab === "Projects" &&
          s.projects.map((p) => (
            <button
              key={p.id}
              className="library-card"
              disabled={busy}
              onClick={() => openItem(() => api<Project>("/projects/" + p.id))}
            >
              {hasPreviewInput(p) ? (
                <PreviewImage
                  loading="lazy"
                  src={`/api/projects/${p.id}/preview?width=320&v=${p.revision}`}
                  alt=""
                />
              ) : (
                <DisconnectedPreview
                  key={p.id + ":" + p.revision}
                  project={p}
                />
              )}
              <strong>{p.name}</strong>
              <small>
                {outputSettings(p).width} × {outputSettings(p).height} ·{" "}
                {new Date(p.updatedAt).toLocaleDateString()}
              </small>
            </button>
          ))}
        {assets.map((a) => (
          <div key={a.id} className="library-card">
            <PreviewImage
              loading="lazy"
              src={`/api/assets/${a.id}/thumbnail`}
              alt=""
            />
            <strong>{a.name}</strong>
            <small>
              {a.width} × {a.height} ·{" "}
              {a.role === "reference"
                ? "Visual reference"
                : isRender(a)
                  ? "Rendered image"
                  : "Original source"}
            </small>
            {a.role === "source" ? (
              <button
                disabled={busy}
                onClick={() => openItem(() => useAsset(a))}
              >
                Use source <ArrowUpRight size={12} />
              </button>
            ) : (
              <span className="reference-label">Reference only</span>
            )}
          </div>
        ))}
        {tab === "Recipes" &&
          s.presets.map((preset) => (
            <button
              className="preset-card"
              key={preset.id}
              disabled={busy}
              onClick={() =>
                openItem(() =>
                  api<Project>("/projects/" + s.project!.id + "/recipe", {
                    recipe: preset.recipe,
                    revision: s.project!.revision,
                  }),
                )
              }
            >
              <SlidersIcon />
              <strong>{preset.name}</strong>
              <small>Apply to the current source</small>
            </button>
          ))}
        {downloads.map((j) => (
          <a className="export-card" key={j.id} href={j.result?.url} download>
            {["png", "jpeg"].includes(j.format) ? (
              <PreviewImage alt="" src={j.result?.url} loading="lazy" />
            ) : (
              <FileImage size={24} />
            )}
            <strong>{j.result?.path.split(/[\\/]/).at(-1)}</strong>
            <small>
              {j.format.toUpperCase()} · Revision {j.revision}
            </small>
            <Download size={15} />
          </a>
        ))}
        {!count && !failure && (
          <p className="library-empty" role="status">
            {waiting ? "Loading library…" : empty[tab]}
          </p>
        )}
      </div>
    </Modal>
  );
}
function SlidersIcon() {
  return <span className="preset-mark">≋</span>;
}
export function RecipeDialog({
  s,
  onClose,
}: {
  s: StudioState;
  onClose: () => void;
}) {
  const [code, setCode] = useState(""),
    [name, setName] = useState(s.project!.name + " look"),
    [saved, setSaved] = useState(false),
    [input, setInput] = useState("");
  useEffect(() => {
    api<{ recipe: string }>(`/projects/${s.project!.id}/recipe`).then((v) =>
      setCode(v.recipe),
    );
  }, []);
  return (
    <Modal title="Keep this look" onClose={onClose}>
      <div className="recipe-body">
        <p className="modal-description">
          Re-use these settings on another image.
        </p>
        <label className="field">
          Preset name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
          />
        </label>
        <button
          className="primary-button"
          onClick={() =>
            api("/presets", { projectId: s.project!.id, name })
              .then(() => {
                setSaved(true);
                s.refresh();
              })
              .catch((e) => s.notice(e.message))
          }
        >
          {saved ? <Check size={15} /> : <Plus size={15} />}{" "}
          {saved ? "Preset saved" : "Save preset"}
        </button>
        <hr />
        <label className="field">
          Recipe code
          <textarea readOnly value={code} rows={3} />
        </label>
        <button
          className="soft-button"
          onClick={() =>
            navigator.clipboard
              .writeText(code)
              .then(() => s.notice("Recipe copied."))
              .catch(() => s.notice("Select the recipe text to copy it."))
          }
        >
          <Copy size={14} />
          Copy recipe
        </button>
        <hr />
        <label className="field">
          Apply a recipe
          <textarea
            placeholder="Paste an ASCII Studio recipe"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <label className="field">
          Import a look from PNG
          <input
            aria-label="Import PNG recipe"
            type="file"
            accept="image/png"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const asset = await api<PublicAsset>("/assets", {
                  name: file.name,
                  role: "reference",
                  base64: await fileBase64(file),
                });
                if (!asset.embeddedRecipe)
                  throw Error(
                    asset.recipeWarning ||
                      "This PNG has no supported embedded look. No settings were applied.",
                  );
                setInput(asset.embeddedRecipe);
                s.notice(
                  "Look recovered. Applying it keeps your current source; the PNG does not contain hidden original pixels.",
                );
              } catch (error) {
                s.notice((error as Error).message);
              }
              e.target.value = "";
            }}
          />
        </label>
        <button
          className="soft-button"
          disabled={!input.trim()}
          onClick={() =>
            api<Project>(`/projects/${s.project!.id}/recipe`, {
              recipe: input.trim(),
              revision: s.project!.revision,
            })
              .then((p) => {
                s.accept(p);
                onClose();
              })
              .catch((e) => s.notice(e.message))
          }
        >
          Apply to this source
        </button>
      </div>
    </Modal>
  );
}
