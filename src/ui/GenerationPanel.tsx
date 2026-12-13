import { useEffect, useState } from "react";
import {
  Sparkles,
  Download,
  Loader2,
  ArrowUpRight,
  Search,
} from "lucide-react";
import type { StudioState } from "./state.js";
import type { Project } from "../shared/model.js";
import {
  GENERATIVE_PRESETS,
  GENERATIVE_GROUPS,
} from "../shared/generative-presets.js";
import { api } from "./api.js";
import { Thumbnail } from "./Thumbnail.js";
import { sourceForNode } from "../shared/source.js";
import { GENERATION_ASPECTS } from "../shared/inference.js";
import { GENERATION_SUBJECTS } from "../shared/generation-subjects.js";
export function GenerationPanel({ s }: { s: StudioState }) {
  const sourceNode = s.project
      ? sourceForNode(s.project, s.project.outputId)
      : undefined,
    source = s.assets.find((a) => a.id === sourceNode?.assetId),
    [presetId, setPresetId] = useState<string>(),
    [brief, setBrief] = useState(""),
    [query, setQuery] = useState(""),
    [group, setGroup] = useState("all"),
    [previewSubject, setPreviewSubject] = useState("landscape"),
    [size, setSize] = useState<"1k" | "2k" | "4k">("1k"),
    [aspectRatio, setAspectRatio] =
      useState<(typeof GENERATION_ASPECTS)[number]>("auto"),
    [seed, setSeed] = useState(42),
    [referenceIds, setReferences] = useState<string[]>([]),
    [selectedJob, setSelectedJob] = useState<string>();
  const jobs = s.aiJobs.filter(
      (j) =>
        j.task === "generate" &&
        j.options.task === "generate" &&
        j.options.assetId === source?.id,
    ),
    job =
      s.aiJobs.find(
        (j) =>
          j.id === selectedJob &&
          (j.task === "prepare" ||
            jobs.some((candidate) => candidate.id === j.id)),
      ) || jobs[0],
    busy = job && (job.status === "queued" || job.status === "running"),
    preset = GENERATIVE_PRESETS.find((p) => p.id === presetId),
    entries = GENERATIVE_PRESETS.filter(
      (p) =>
        (group === "all" || p.group === group) &&
        (!query ||
          `${p.name} ${p.group}`.toLowerCase().includes(query.toLowerCase())),
    );
  const latestJobId = jobs[0]?.id;
  useEffect(() => {
    if (latestJobId) setSelectedJob(latestJobId);
  }, [latestJobId]);
  useEffect(() => {
    setReferences((ids) => ids.filter((id) => id !== source?.id));
  }, [source?.id]);
  const generate = async (preview = false) => {
    if (!source) return;
    const next = await s.startAI({
      task: "generate",
      assetId: source.id,
      referenceIds,
      presetId,
      prompt:
        brief.trim() || "Keep the scene, subject identity and composition.",
      seed,
      size: preview ? "1k" : size,
      ...(preview ? { preview: true } : {}),
      aspectRatio,
    });
    if (next) setSelectedJob(next.id);
  };
  const prepare = async () => {
    const next = await s.startAI({ task: "prepare", kind: "generate" });
    if (next) setSelectedJob(next.id);
  };
  const useResult = async () => {
    if (!job?.result?.assetId) return;
    try {
      let p = await api<Project>("/projects", {
        assetId: job.result.assetId,
        name:
          GENERATIVE_PRESETS.find(
            (p) =>
              job.options.task === "generate" && p.id === job.options.presetId,
          )?.name || "Generated study",
      });
      p = await api<Project>(`/projects/${p.id}/commands`, {
        revision: p.revision,
        commands: [{ type: "set-enabled", nodeId: "style", enabled: false }],
      });
      s.accept(p, true);
    } catch (error) {
      s.notice((error as Error).message);
    }
  };
  return (
    <div className="generation-panel">
      <div className="generation-source">
        <span className="tiny-dot" />
        <span>{source?.name || "Import a source image"}</span>
      </div>
      <div className="generation-status">
        <span>
          {s.aiStatus?.installed && s.aiStatus.generation
            ? "Local model cached"
            : "Local setup"}
        </span>
        <button onClick={prepare} disabled={!!busy}>
          {s.aiStatus?.installed && s.aiStatus.generation
            ? "Prepare / repair"
            : "Prepare local model"}
        </button>
      </div>
      <label className="field">
        <span>Direction, tone, vibe</span>
        <textarea
          aria-label="Generation prompt"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder="Soft print texture, warm ivory, deep blue. Keep my picture’s composition."
          maxLength={4000}
        />
      </label>
      <div className="generation-options">
        <label>
          Output
          <select
            aria-label="Generation output size"
            value={size}
            onChange={(e) => setSize(e.target.value as typeof size)}
          >
            <option value="1k">1K</option>
            <option value="2k">2K · resized</option>
            <option value="4k">4K · resized</option>
          </select>
        </label>
        <label>
          Seed
          <input
            aria-label="Generation seed"
            type="number"
            min="0"
            max="4294967295"
            value={seed}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 0 && n <= 4294967295) setSeed(n);
            }}
          />
        </label>
      </div>
      <details className="generation-references">
        <summary>Reference pictures · {referenceIds.length}/3</summary>
        {s.assets
          .filter((a) => a.kind === "image" && a.id !== source?.id)
          .map((a) => (
            <label key={a.id}>
              <input
                type="checkbox"
                checked={referenceIds.includes(a.id)}
                disabled={
                  !referenceIds.includes(a.id) && referenceIds.length >= 3
                }
                onChange={(e) =>
                  setReferences((ids) =>
                    e.target.checked
                      ? [...ids, a.id]
                      : ids.filter((id) => id !== a.id),
                  )
                }
              />
              <img src={`/api/assets/${a.id}/thumbnail`} alt="" />
              {a.name}
            </label>
          ))}
        <p className="fine-print">
          The current source stays the primary image.
        </p>
      </details>
      <label className="select-line">
        Aspect ratio
        <select
          aria-label="Generation aspect ratio"
          value={aspectRatio}
          onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
        >
          {GENERATION_ASPECTS.map((r) => (
            <option key={r} value={r}>
              {r === "auto" ? "Auto · source ratio" : r}
            </option>
          ))}
        </select>
      </label>
      <button
        className="generate-button"
        onClick={() => generate()}
        disabled={
          !source ||
          source.kind !== "image" ||
          !!busy ||
          !s.aiStatus?.installed ||
          !s.aiStatus.generation
        }
      >
        <Sparkles size={14} />
        {busy
          ? "Working locally…"
          : `Generate${preset ? " · " + preset.name : ""}`}
      </button>
      <button
        className="reset-link"
        disabled={!source || !!busy || !s.aiStatus?.generation}
        onClick={() => generate(true)}
      >
        Quick model preview
      </button>
      <p className="fine-print">
        First model load can take a few minutes. 2K and 4K resize native AI
        output.
      </p>
      {job && (
        <div className="inference-result" data-testid="inference-result">
          {job.options.task === "generate" && (
            <p className="fine-print">{job.options.prompt}</p>
          )}
          <div className="inference-progress">
            <span>{job.phase}</span>
            {busy && <Loader2 size={12} className="spin" />}
            <output>{Math.round(job.progress * 100)}%</output>
          </div>
          {busy && (
            <>
              <progress value={job.progress} max="1" />
              <button className="reset-link" onClick={() => s.cancelAI(job.id)}>
                Cancel local job
              </button>
            </>
          )}
          {job.error && <p role="alert">{job.error}</p>}
          {job.status === "complete" && job.result?.assetId && (
            <>
              <img src={job.result.url} alt="Actual local generation result" />
              <p className="fine-print">
                {job.result.preview ? "Quick preview · " : ""}
                {job.result.width} × {job.result.height}
                {job.result.upscaled
                  ? ` · resized from ${job.result.nativeWidth} × ${job.result.nativeHeight}`
                  : " · native AI output"}
                {job.result.postTreatment
                  ? ` · ${job.result.postTreatment} finish`
                  : ""}
              </p>
              <div className="inference-actions">
                <button onClick={useResult}>
                  Open result <ArrowUpRight size={12} />
                </button>
                <a href={job.result.url} download>
                  <Download size={12} /> Save
                </a>
              </div>
            </>
          )}
          {job.status === "complete" && job.task === "prepare" && (
            <p className="fine-print">
              Local model prepared. Choose a treatment and generate.
            </p>
          )}
        </div>
      )}
      {!!jobs.length && (
        <div className="generation-history">
          {jobs.slice(0, 6).map((j) => (
            <button
              className={j.id === job?.id ? "active" : ""}
              key={j.id}
              onClick={() => setSelectedJob(j.id)}
            >
              {j.result?.url ? (
                <img src={j.result.url} alt="Previous generated result" />
              ) : (
                <span>{j.status}</span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className="search-field">
        <Search size={13} />
        <input
          aria-label="Search generative styles"
          placeholder="Search a treatment"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <label className="field">
        <select
          aria-label="Generative category"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="all">All treatments · 171</option>
          {Object.entries(GENERATIVE_GROUPS).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="generative-grid">
        <label className="field generation-preview-subject">
          <span>Preview on</span>
          <select
            aria-label="Preview on"
            value={previewSubject}
            onChange={(e) => setPreviewSubject(e.target.value)}
          >
            {GENERATION_SUBJECTS.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </label>
        {entries.map((p) => (
          <button
            key={p.id}
            className={
              "generative-tile " + (presetId === p.id ? "selected" : "")
            }
            aria-label={`Use ${p.name} preset`}
            onClick={() => setPresetId(p.id)}
          >
            <Thumbnail
              src={`/generative/${previewSubject === "landscape" ? "" : previewSubject + "/"}${p.id}.png`}
              alt=""
            />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
