import { useState, useRef, useEffect } from "react";
import {
  Upload,
  Shuffle,
  FolderOpen,
  LayoutTemplate,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Columns2,
  ChevronsLeftRight,
  Loader2,
  ImagePlus,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import type { StudioState } from "./state.js";
import type { GraphNode } from "../shared/model.js";
import { CanvasEditor } from "./CanvasEditor.js";
import { TextCanvasEditor } from "./TextCanvasEditor.js";
import { CropCanvasEditor } from "./CropCanvasEditor.js";
import { GeometryHandles } from "./GeometryHandles.js";
import { outputSettings } from "../shared/output.js";
import { DisconnectedPreview, PreviewImage } from "./PreviewImage.js";
import {
  sourceForNode,
  connectedNodes,
  hasPreviewInput,
} from "../shared/source.js";
export function CanvasStage({
  s,
  selected,
  zoom,
  compare,
  onImport,
  onLibrary,
  onVisualize,
  onCompare,
  onRestyle,
  onInspire,
  onShuffle,
  guides = true,
  suspended,
}: {
  s: StudioState;
  selected: GraphNode;
  zoom: number;
  compare: boolean;
  onImport: () => void;
  onLibrary: () => void;
  onVisualize: () => void;
  onCompare: () => void;
  onRestyle: () => void;
  onInspire: () => void;
  onShuffle: () => void;
  guides?: boolean;
  suspended: boolean;
}) {
  const p = s.project!,
    stage = useRef<HTMLDivElement>(null),
    video = useRef<HTMLVideoElement>(null),
    busy = useRef(false);
  const [size, setSize] = useState({ width: 1000, height: 800 }),
    [split, setSplit] = useState(50),
    [frame, setFrame] = useState<{
      edited: string;
      original?: string;
      source: string;
    }>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [playing, setPlaying] = useState(false),
    [muted, setMuted] = useState(true);
  const time = s.previewTime,
    setTime = s.setPreviewTime;
  const media = s.assets.find(
    (a) =>
      a.id ===
      (connectedNodes(p).find((n) => n.assetId === p.primaryVideoId)?.assetId ||
        sourceForNode(p, p.outputId)?.assetId),
  );
  const isVideo = media?.kind === "video",
    duration = isVideo ? media.duration || 1 : p.animation.duration;
  useEffect(() => {
    const ro = new ResizeObserver(([e]) =>
      setSize({ width: e.contentRect.width, height: e.contentRect.height }),
    );
    if (stage.current) ro.observe(stage.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    setPlaying(false);
  }, [p.id, media?.id, suspended]);
  const connected = hasPreviewInput(p);
  const hover = compare || suspended ? undefined : s.hoverStyle;
  const sourceKey = p.id + "/" + (media?.id ?? p.outputId);
  const image = frame?.source === sourceKey ? frame.edited : undefined;
  const original = image && frame?.original;
  useEffect(
    () => () => {
      if (frame) {
        URL.revokeObjectURL(frame.edited);
        if (frame.original) URL.revokeObjectURL(frame.original);
      }
    },
    [frame],
  );
  // A settled, moderately sized canvas doubles as the exact 1x export.
  const native = outputSettings(p);
  const fullSize =
    !hover &&
    native.width <= 1536 &&
    native.height <= 1536 &&
    native.width * native.height <= 1_600_000;
  const previewWidth = playing ? 720 : fullSize ? native.width : 1080;
  const previewURL = `/api/projects/${p.id}/preview?width=${previewWidth}&time=${time}&v=${p.revision}`;
  useEffect(() => {
    if (!connected) {
      setFrame(undefined);
      setError("");
      setLoading(false);
      setPlaying(false);
      busy.current = false;
      return;
    }
    if (suspended) return;
    const controller = new AbortController();
    busy.current = true;
    setLoading(true);
    const url =
      previewURL +
      (hover
        ? `&style=${encodeURIComponent(hover.mode)}${hover.variant ? `&variant=${encodeURIComponent(hover.variant)}` : ""}`
        : "");
    async function load(src: string) {
      const r = await fetch(src, { signal: controller.signal });
      if (!r.ok) throw new Error((await r.json()).error);
      return r.blob();
    }
    // Publish both sides together so playback never compares different frames.
    Promise.all([
      load(url),
      compare ? load(previewURL + "&original=true") : undefined,
    ])
      .then(([edited, original]) => {
        if (controller.signal.aborted) return;
        setFrame({
          source: sourceKey,
          edited: URL.createObjectURL(edited),
          original: original && URL.createObjectURL(original),
        });
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setFrame(undefined);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          busy.current = false;
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [
    connected,
    compare,
    sourceKey,
    previewURL,
    hover?.mode,
    hover?.variant,
    suspended,
  ]);
  useEffect(() => {
    if (!playing) {
      video.current?.pause();
      return;
    }
    const started = performance.now() - time * 1000;
    if (isVideo && video.current) {
      video.current.currentTime = time;
      void video.current.play().catch(() => {
        setPlaying(false);
        s.notice("Press play again to start video playback.");
      });
    }
    const timer = setInterval(() => {
      const next = isVideo
        ? video.current?.currentTime || 0
        : (performance.now() - started) / 1000;
      if (next >= duration - 0.02) {
        setPlaying(false);
        return;
      }
      if (!busy.current) setTime(Math.floor(next * 12) / 12);
    }, 80);
    return () => clearInterval(timer);
  }, [playing, isVideo, duration]);
  const ratio = native.width / native.height,
    fit = Math.max(
      1,
      Math.min(
        size.width - (size.width < 580 ? 32 : 64),
        (size.height - 176) * ratio,
      ),
    ),
    h = fit / ratio;
  const activeStyle = connectedNodes(p, p.outputId).find(
    (n) => n.type === "style" && n.enabled,
  );
  const style = s.catalog.styles.find(
    (d) => d.id === (hover?.mode || activeStyle?.mode),
  );
  return (
    <div className="canvas-stage" ref={stage}>
      <div className="canvas-meta">
        <span>
          {p.composition === "none"
            ? hover
              ? "Preview"
              : p.name
            : p.composition.charAt(0).toUpperCase() + p.composition.slice(1)}
        </span>
        <span>
          {!connected
            ? "Disconnected"
            : compare
              ? "Before / After"
              : style?.name || "Original"}{" "}
          <span className="meta-dot">·</span> {native.width} × {native.height}
        </span>
      </div>
      <div className="artwork-center">
        <div
          className={"artwork " + (error ? "render-error" : "")}
          style={{ width: fit, height: h, transform: `scale(${zoom})` }}
        >
          {!connected && (
            <DisconnectedPreview
              key={p.id + ":" + p.revision}
              project={p}
              studio={s}
              large
            />
          )}
          {connected && image && !error && (
            <img
              data-testid="studio-preview"
              src={image}
              alt={`${p.name}, rendered with ${style?.name || "the connected graph"}`}
              draggable={false}
            />
          )}
          {connected && error && (
            <div className="canvas-empty">
              <ImagePlus size={28} />
              <h3>Couldn’t render the preview.</h3>
              <p>{error}</p>
              <button
                className="upload-action"
                title="Upload image or video"
                onClick={onImport}
              >
                Import an image
              </button>
            </div>
          )}
          {connected && !image && !error && (
            <div className="canvas-empty">
              <Loader2 size={24} className="spin" />
              <span>Preparing your artwork…</span>
            </div>
          )}
          {connected && compare && original && !error && (
            <div className="comparison">
              <PreviewImage
                alt="Original source"
                draggable={false}
                src={original}
                style={{ clipPath: "inset(0 " + (100 - split) + "% 0 0)" }}
              />
              <span className="compare-badge">Original</span>
              <span className="compare-badge edited">Edited</span>
              <div className="comparison-line" style={{ left: split + "%" }}>
                <ChevronsLeftRight size={28} />
              </div>
              <input
                aria-label="Before and after split"
                type="range"
                min={0}
                max={100}
                aria-valuetext={
                  split + "% original, " + (100 - split) + "% edited"
                }
                value={split}
                onChange={(e) => setSplit(Number(e.target.value))}
              />
            </div>
          )}
          {connected && !compare && s.propertyGroup !== "frame" && (
            <TextCanvasEditor s={s} node={selected} guides={guides} />
          )}
          {connected && !compare && <CropCanvasEditor s={s} />}
          {connected && !compare && (
            <GeometryHandles s={s} node={selected} guides={guides} />
          )}
          {connected && !compare && (
            <CanvasEditor
              s={s}
              guides={guides}
              node={
                selected.type === "style" && !selected.enabled
                  ? p.nodes.find((n) => n.id === p.outputId) || selected
                  : selected
              }
            />
          )}
        </div>
      </div>
      {loading && image && (
        <span className="rendering-indicator">
          <Loader2 size={11} className="spin" />
          Updating
        </span>
      )}
      {(isVideo ||
        p.animation.enabled ||
        p.nodes.some(
          (n) => n.processing?.motion?.enabled || n.processing?.depth?.enabled,
        )) && (
        <div className="playback">
          <button
            aria-label={playing ? "Pause preview" : "Play preview"}
            onClick={() => {
              if (time >= duration - 0.05) setTime(0);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <input
            aria-label="Preview time"
            type="range"
            min={0}
            max={duration}
            step={0.04}
            value={time}
            onChange={(e) => {
              setPlaying(false);
              setTime(Number(e.target.value));
            }}
          />
          <code>
            {time.toFixed(1)} / {duration.toFixed(1)}s
          </code>
          {isVideo && (
            <button
              aria-label={muted ? "Unmute preview" : "Mute preview"}
              onClick={() => setMuted(!muted)}
            >
              {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          )}
        </div>
      )}
      {isVideo && (
        <video
          className="source-video-clock"
          ref={video}
          src={"/assets/" + media!.id}
          muted={muted}
          preload="metadata"
        />
      )}
      <div className="canvas-toolbar">
        <button
          className="upload-action"
          title="Upload image or video"
          onClick={onImport}
        >
          <Upload size={15} />
          Upload
        </button>
        <span className="toolbar-rule" />
        <button onClick={onInspire} title="New photo, look and colour filter">
          <Sparkles size={14} />
          Inspire
        </button>
        <button
          disabled={!connected}
          title={connected ? "Next style" : "Connect a source first"}
          onClick={onRestyle}
        >
          <RefreshCw size={14} />
          Restyle
        </button>
        <button
          onClick={onShuffle}
          title="New photo from your library, keeping this look"
        >
          <Shuffle size={14} />
          Shuffle
        </button>
        <button title="Library" onClick={onLibrary}>
          <FolderOpen size={15} />
          Library
        </button>
        <button disabled={!connected} title="Visualize" onClick={onVisualize}>
          <LayoutTemplate size={15} />
          Visualize
        </button>
        <button
          disabled={!connected}
          title={s.accessibility.disableShortcuts ? "Compare" : "Compare (C)"}
          aria-pressed={compare}
          onClick={onCompare}
        >
          <Columns2 size={15} />
          Compare
        </button>
      </div>
      <div className="canvas-caption">
        <span className="tiny-dot" />
        <span className="media-name">
          {connected
            ? media?.name || "Connected sources"
            : "No connected source"}
        </span>
        {connected && <span>Original retained</span>}
      </div>
    </div>
  );
}
