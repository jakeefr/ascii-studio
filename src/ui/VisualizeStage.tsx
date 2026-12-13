import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Loader2 } from "lucide-react";
import {
  LAYOUTS,
  LAYOUT_GROUPS,
  layoutById,
  type LayoutId,
} from "../shared/layouts.js";
import type { Job } from "../shared/model.js";
import type { StudioState } from "./state.js";
import { api } from "./api.js";
import { PreviewImage } from "./PreviewImage.js";
import { Thumbnail } from "./Thumbnail.js";
export function VisualizeStage({
  s,
  onClose,
}: {
  s: StudioState;
  onClose: () => void;
}) {
  const p = s.project!,
    dialog = useRef<HTMLDialogElement>(null),
    pendingSelections = useRef(0);
  const [layoutId, setLayoutId] = useState<LayoutId>(
      p.visualization?.layoutId || "landing-editorial",
    ),
    [format, setFormat] = useState<"png" | "jpeg">("png"),
    [scale, setScale] = useState(1),
    [job, setJob] = useState<Job>(),
    [starting, setStarting] = useState(false),
    [error, setError] = useState("");
  const layout = layoutById(layoutId),
    busy = starting || (!!job && ["queued", "running"].includes(job.status));
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!pendingSelections.current && p.visualization?.layoutId)
      setLayoutId(p.visualization.layoutId);
  }, [p.visualization?.layoutId]);
  useEffect(() => {
    dialog.current
      ?.querySelector(".layout-tiles .active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [layoutId]);
  function select(id: LayoutId) {
    if (id === layoutId) return;
    setLayoutId(id);
    setJob(undefined);
    setError("");
    pendingSelections.current++;
    void s.send([{ type: "set-visualization", layoutId: id }]).then((saved) => {
      pendingSelections.current--;
      if (!pendingSelections.current) {
        if (!saved) setError("Couldn’t save this layout. Please try again.");
        setLayoutId(
          s.ref.current?.visualization?.layoutId || "landing-editorial",
        );
      }
    });
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable ||
        busy
      )
        return;
      if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
        e.preventDefault();
        const index = LAYOUTS.findIndex((l) => l.id === layoutId),
          offset = e.key === "ArrowRight" ? 1 : -1;
        select(LAYOUTS[(index + offset + LAYOUTS.length) % LAYOUTS.length].id);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [layoutId, busy, s.send]);
  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    let active = true;
    const timer = setInterval(() => {
      api<Job>("/jobs/" + job.id)
        .then((update) => {
          if (active) {
            setJob(update);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }, 400);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [job?.id, job?.status]);
  async function exportLayout() {
    setStarting(true);
    setError("");
    setJob(undefined);
    try {
      setJob(
        await api<Job>(`/projects/${p.id}/export`, {
          format,
          scale,
          layoutId,
          time: s.previewTime,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }
  const preview = (id: string, width: number) =>
    `/api/projects/${p.id}/preview?layout=${encodeURIComponent(id)}&width=${width}&time=${s.previewTime}&v=${p.revision}`;
  return (
    <dialog
      ref={dialog}
      className="visualize-stage"
      aria-label="Visualize artwork"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="visualize-header">
        <button className="soft-button" onClick={onClose}>
          <ArrowLeft size={14} /> Back to editor
        </button>
        <div>
          <strong>{layout.label}</strong>
          <select
            className="compact-layout"
            aria-label="Choose layout"
            value={layoutId}
            disabled={busy}
            onChange={(e) => select(e.target.value as LayoutId)}
          >
            {Object.entries(LAYOUT_GROUPS).map(([group, label]) => (
              <optgroup key={group} label={label}>
                {LAYOUTS.filter((l) => l.group === group).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span>
            {layout.width * scale} × {layout.height * scale}
          </span>
        </div>
        <span className="visualize-count">
          {LAYOUTS.findIndex((l) => l.id === layoutId) + 1} / {LAYOUTS.length}
        </span>
      </header>
      <div className="visualize-body">
        <aside className="layout-library" aria-label="Visualization layouts">
          {Object.entries(LAYOUT_GROUPS).map(([group, label]) => (
            <section key={group}>
              <h2>{label}</h2>
              <div className="layout-tiles">
                {LAYOUTS.filter((l) => l.group === group).map((l) => (
                  <button
                    key={l.id}
                    disabled={busy}
                    className={l.id === layoutId ? "active" : ""}
                    aria-label={"Select layout " + l.label}
                    aria-pressed={l.id === layoutId}
                    onClick={() => select(l.id)}
                  >
                    <div>
                      <Thumbnail src={preview(l.id, 240)} />
                    </div>
                    <span>
                      <small>
                        {String(LAYOUTS.indexOf(l) + 1).padStart(2, "0")}
                      </small>
                      {l.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </aside>
        <main className="layout-workspace">
          <div className="layout-preview-wrap">
            <PreviewImage
              data-testid="layout-preview"
              src={preview(layoutId, 1200)}
              alt={layout.label + " using your current artwork"}
            />
          </div>
          <div className="layout-toolbar">
            <button
              aria-label="Previous layout"
              disabled={busy}
              onClick={() =>
                select(
                  LAYOUTS[
                    (LAYOUTS.findIndex((l) => l.id === layoutId) +
                      LAYOUTS.length -
                      1) %
                      LAYOUTS.length
                  ].id,
                )
              }
            >
              <ArrowLeft size={14} />
            </button>
            <button
              aria-label="Next layout"
              disabled={busy}
              onClick={() =>
                select(
                  LAYOUTS[
                    (LAYOUTS.findIndex((l) => l.id === layoutId) + 1) %
                      LAYOUTS.length
                  ].id,
                )
              }
            >
              <ArrowRight size={14} />
            </button>
            <label>
              Format
              <select
                aria-label="Layout format"
                value={format}
                disabled={busy}
                onChange={(e) => {
                  setFormat(e.target.value as "png" | "jpeg");
                  setJob(undefined);
                }}
              >
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
              </select>
            </label>
            <label>
              Size
              <select
                aria-label="Layout scale"
                value={scale}
                disabled={busy}
                onChange={(e) => {
                  setScale(Number(e.target.value));
                  setJob(undefined);
                }}
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
              </select>
            </label>
            <button
              className="primary-button"
              disabled={busy || !!s.pending}
              aria-label="Export layout"
              onClick={exportLayout}
            >
              {busy ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Download size={14} />
              )}{" "}
              {busy ? "Rendering…" : "Export"}
            </button>
            {job?.status === "complete" &&
              job.result &&
              job.revision === p.revision && (
                <a className="layout-download" href={job.result.url} download>
                  Download {format === "png" ? "PNG" : "JPEG"}
                </a>
              )}
          </div>
          {(error || job?.error) && (
            <p role="alert" className="layout-error">
              {error || job?.error}
            </p>
          )}
        </main>
      </div>
    </dialog>
  );
}
