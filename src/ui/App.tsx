import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  lazy,
  Suspense,
} from "react";
import {
  Asterisk,
  Accessibility,
  ArrowUpRight,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Columns2,
  Download,
  Bookmark,
  PlugZap,
  ChevronDown,
  PanelLeftClose,
  PanelRightClose,
  Check,
  HelpCircle,
  Upload,
  X,
  Crop,
  Type,
  Eye,
  EyeOff,
} from "lucide-react";
import { exploreCommands, type ExploreAction } from "../shared/explore.js";
import type { WorkspaceRequest } from "../shared/workspace.js";
import { api } from "./api.js";
import { timeline, useStudio } from "./state.js";
import { StylesRail } from "./StylesRail.js";
import { Inspector } from "./Inspector.js";
import { CanvasStage } from "./CanvasStage.js";

import { Resizable } from "./primitives/resizable.js";
import { Modal, ExportDialog, LibraryDialog, RecipeDialog } from "./Dialogs.js";

import type { GraphNode, Job } from "../shared/model.js";
import { baseText } from "../shared/model.js";
import { baseShape } from "../shared/shapes.js";
import { processingSchema } from "../shared/processing.js";
import { outputSettings } from "../shared/output.js";
import {
  connectedNodes,
  sourceForNode,
  hasPreviewInput,
} from "../shared/source.js";
import { selectStyleCommands } from "../shared/project.js";
const Flow = lazy(async () => ({ default: (await import("./Flow.js")).Flow }));
const VisualizeDialog = lazy(async () => ({
  default: (await import("./VisualizeStage.js")).VisualizeStage,
}));
export default function App() {
  const s = useStudio();
  const [view, setView] = useState<"Studio" | "Flow">("Studio"),
    [selectedId, setSelectedId] = useState("style"),
    [modal, setModal] = useState(""),
    [zoom, setZoom] = useState(1),
    [compare, setCompare] = useState(false),
    [split, setSplit] = useState(50),
    [motionExport, setMotionExport] = useState(false),
    [playing, setPlaying] = useState(false),
    [request, setRequest] = useState<WorkspaceRequest>(),
    [dragging, setDragging] = useState(false),
    [job, setJob] = useState<Job>(),
    [leftOpen, setLeftOpen] = useState(true),
    [rightOpen, setRightOpen] = useState(true);
  const [guides, setGuides] = useState(
    () => localStorage.getItem("form-guides") !== "false",
  );
  useEffect(
    () => localStorage.setItem("form-guides", String(guides)),
    [guides],
  );
  const input = useRef<HTMLInputElement>(null),
    p = s.project;
  const bodyRef = useRef<HTMLElement>(null),
    [bodyWidth, setBodyWidth] = useState(window.innerWidth - 6),
    [railWidth, setRailWidth] = useState(304);
  const narrow = bodyWidth <= 994;
  const maxRailWidth = Math.max(240, Math.min(720, bodyWidth - 580));
  const workspaceWidth = Math.max(
    1,
    bodyWidth - (leftOpen ? Math.min(maxRailWidth, railWidth) : 72) - 6,
  );
  const [inspectorWidth, setInspectorWidth] = useState(316);
  const canvasShare = (width: number) =>
    Math.max(45, 100 - (width / workspaceWidth) * 100);
  useEffect(() => {
    setLeftOpen(!narrow);
    setRightOpen(!narrow);
  }, [narrow]);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      setBodyWidth(Math.max(1, e.contentRect.width - 6)),
    );
    if (bodyRef.current) observer.observe(bodyRef.current);
    return () => observer.disconnect();
  }, []);
  const selected =
    p?.nodes.find((n) => n.id === selectedId) ||
    p?.nodes.find((n) => n.type === "style") ||
    p?.nodes[0];
  const importClick = () => input.current?.click();
  const renderable = !!p && hasPreviewInput(p);
  const projectPrompt =
    "Use ASCII Studio to preview a cyanotype of project " +
    p?.id +
    ". Compare it with the original before saving any changes.";
  const activeSource = p ? sourceForNode(p, p.outputId)?.assetId : undefined;
  useEffect(() => {
    setZoom(1);
    setCompare(false);
    setPlaying(false);
    s.setPreviewTime(0);
  }, [p?.id, activeSource]);
  useEffect(() => {
    if (p)
      setSelectedId(
        connectedNodes(p).find((n) => n.type === "style")?.id ?? p.outputId,
      );
  }, [p?.id]);
  useEffect(() => {
    if (!renderable) setCompare(false);
  }, [renderable]);
  useEffect(() => {
    if (modal !== "export") setMotionExport(false);
    if (view === "Flow" || modal) setPlaying(false);
  }, [view, modal]);
  function reply(req: WorkspaceRequest, result: object) {
    void api("/workspaces/" + req.workspaceId + "/reply", {
      requestId: req.requestId,
      ...result,
    }).catch((e) => s.notice(e.message));
  }
  useLayoutEffect(() => {
    s.workspaceHandler.current = (req) => {
      const patch = req.patch;
      const reject = (error: string) => reply(req, { error });
      if (!p || p.id !== req.projectId)
        return reject("This editor changed projects.");
      if (patch.nodeId && !p.nodes.some((n) => n.id === patch.nodeId))
        return reject("Unknown node. Get the current project first.");
      if (
        (patch.compare || patch.dialog === "visualize" || patch.playing) &&
        !renderable
      )
        return reject("The active output needs a connected source.");
      const clock = timeline(p, s.assets);
      if (patch.playing && !clock.playable)
        return reject("Enable animation or connect video before playing.");
      if (
        patch.time !== undefined &&
        (patch.time > clock.duration || (patch.time > 0 && !clock.playable))
      )
        return reject("Choose a time inside the active timeline.");
      if (patch.time !== undefined && patch.playing && playing)
        return reject("Pause playback before seeking and resuming.");
      const nextView = patch.view ?? view;
      if (
        nextView === "Flow" &&
        (patch.compare ||
          patch.split !== undefined ||
          patch.zoom !== undefined ||
          patch.playing)
      )
        return reject(
          "Comparison, canvas zoom and playback need the Studio view.",
        );
      if (patch.playing && (patch.dialog ?? (modal || "none")) !== "none")
        return reject("Close the dialog before playback.");
      if (patch.stylesOpen && patch.propertiesOpen && narrow)
        return reject("This editor is narrow. Open one panel at a time.");
      if (patch.view) setView(patch.view);
      if (patch.nodeId) setSelectedId(patch.nodeId);
      if (patch.zoom !== undefined) setZoom(patch.zoom);
      if (patch.split !== undefined) setSplit(patch.split);
      if (nextView === "Flow") setCompare(false);
      else if (patch.compare !== undefined) setCompare(patch.compare);
      if (patch.guides !== undefined) setGuides(patch.guides);
      if (patch.time !== undefined) s.setPreviewTime(patch.time);
      if (nextView === "Flow" || (patch.dialog && patch.dialog !== "none"))
        setPlaying(false);
      else if (patch.playing !== undefined || patch.time !== undefined)
        setPlaying(!!patch.playing);
      if (patch.inspector) s.setPropertyGroup(patch.inspector);
      if (patch.propertiesOpen !== undefined)
        setRightOpen(patch.propertiesOpen);
      if (patch.stylesOpen !== undefined) setLeftOpen(patch.stylesOpen);
      if (narrow && patch.propertiesOpen) setLeftOpen(false);
      if (narrow && patch.stylesOpen) setRightOpen(false);
      if (patch.dialog) setModal(patch.dialog === "none" ? "" : patch.dialog);
      setRequest(req);
    };
  });
  // Acknowledge only after React has committed the requested view.
  useEffect(() => {
    if (!request) return;
    if (!p || p.id !== request.projectId)
      reply(request, { error: "The project changed." });
    else
      reply(request, {
        state: {
          revision: p.revision,
          view,
          nodeId: selected?.id,
          zoom,
          compare,
          split,
          time: s.previewTime,
          playing,
          guides,
          stylesOpen: leftOpen,
          propertiesOpen: rightOpen,
          inspector: s.propertyGroup,
          dialog: modal || "none",
        },
      });
    setRequest(undefined);
  }, [request]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (modal || e.defaultPrevented) return;
      if (e.key === "Escape" && compare) {
        setCompare(false);
        return;
      }
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(tag) ||
        (e.target as HTMLElement).isContentEditable
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        s.history(e.shiftKey ? "redo" : "undo");
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.history("redo");
      }
      if (e.key === "Escape") {
        setCompare(false);
        s.setHoverStyle(undefined);
        s.setPropertyGroup("settings");
        if (narrow) {
          setLeftOpen(false);
          setRightOpen(false);
        }
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        s.accessibility.disableShortcuts ||
        e.repeat
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        setLeftOpen(true);
        if (narrow) setRightOpen(false);
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLInputElement>(".style-rail .search-field input")
            ?.select(),
        );
      }
      if (e.key === "?") setModal("shortcuts");
      if (e.key.toLowerCase() === "c" && view === "Studio" && renderable)
        setCompare((v) => !v);
      if (e.key === "0") setZoom(1);
      if (e.key.toLowerCase() === "f") {
        const open = !(leftOpen || rightOpen);
        setLeftOpen(open);
        setRightOpen(open && !narrow);
      }
    };
    const paste = (e: ClipboardEvent) => {
      if (modal) return;
      const f = Array.from(e.clipboardData?.files || []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (f) {
        e.preventDefault();
        s.importFile(f);
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
    };
  }, [
    s.history,
    renderable,
    s.accessibility.disableShortcuts,
    s.importFile,
    modal,
    view,
    narrow,
    leftOpen,
    rightOpen,
    compare,
  ]);
  function chooseStyle(
    mode: string,
    params: Record<string, string | number | boolean> = {},
  ) {
    if (!p) return;
    try {
      const selection = selectStyleCommands(
        p,
        mode,
        params,
        view === "Flow" ? selected?.id : undefined,
      );
      setSelectedId(selection.nodeId);
      if (narrow) setLeftOpen(false);
      setCompare(false);
      s.setPropertyGroup("settings");
      s.setHoverStyle(undefined);
      void s.send(selection.commands);
    } catch (e) {
      s.notice((e as Error).message);
    }
  }
  async function explore(action: ExploreAction) {
    setCompare(false);
    s.setHoverStyle(undefined);
    const saved = await s.send((current) =>
      exploreCommands(current, action, s.assets, s.catalog.styles),
    );
    if (!saved || saved.id !== s.ref.current?.id) return;
    if (action !== "Shuffle") {
      setSelectedId(
        connectedNodes(saved).find((n) => n.type === "style")?.id ??
          saved.outputId,
      );
      s.setPropertyGroup("settings");
    }
  }
  function addNode(type: GraphNode["type"], mode?: string) {
    if (!p) return;
    const id = type + "-" + crypto.randomUUID().slice(0, 8);
    const n: GraphNode = {
      id,
      type,
      mode:
        type === "style"
          ? mode || "characters"
          : type === "effect"
            ? mode || "grain"
            : type === "blend"
              ? "over"
              : type === "source"
                ? "gradient"
                : undefined,
      params: {},
      enabled: true,
      position: {
        x: Math.max(...p.nodes.map((n) => n.position.x)) + 340,
        y: 90,
      },
    };
    if (type === "source") {
      const current = p.nodes.find((n) => n.type === "source" && n.assetId);
      if (current) {
        n.assetId = current.assetId;
        n.mode = undefined;
      } else n.params = { color1: "#e5d1a2", color2: "#134547" };
    }
    if (type === "shape") n.shape = { ...baseShape };
    if (type === "blur")
      n.processing = processingSchema.parse({ blur: { type: "gaussian" } });
    if (type === "text")
      n.text = { ...baseText, enabled: true, content: "Your text" };
    setSelectedId(id);
    void s.send([{ type: "add-node", node: n }]);
  }
  function addEffect(mode: string) {
    if (!p) return;
    const id = "effect-" + crypto.randomUUID().slice(0, 8),
      incoming = p.edges.find((e) => e.target === p.outputId);
    if (!incoming) {
      s.notice("Connect the output in Flow before adding a finishing effect.");
      return;
    }
    const n: GraphNode = {
      id,
      type: "effect",
      mode,
      params: {},
      enabled: true,
      position: {
        x: Math.max(...p.nodes.map((n) => n.position.x)) + 340,
        y: 40,
      },
    };
    setSelectedId(id);
    void s.send([
      { type: "add-node", node: n },
      { type: "connect", source: incoming.source, target: id },
      { type: "connect", source: id, target: p.outputId },
    ]);
  }
  function reorder(id: string, d: number) {
    if (!p) return;
    const chain: GraphNode[] = [];
    let n = p.nodes.find((n) => n.id === p.outputId);
    const seen = new Set<string>();
    while (n) {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      chain.unshift(n);
      const inputs = p.edges.filter((e) => e.target === n!.id);
      if (inputs.length > 1) {
        s.notice("Reorder this branched graph by reconnecting nodes in Flow.");
        return;
      }
      n = inputs.length
        ? p.nodes.find((n) => n.id === inputs[0].source)
        : undefined;
    }
    const i = chain.findIndex((n) => n.id === id),
      j = i + d;
    if (i < 0 || j < 0 || j >= chain.length || chain[j].type !== "effect")
      return;
    [chain[i], chain[j]] = [chain[j], chain[i]];
    void s.send(
      chain.slice(1).map((n, i) => ({
        type: "connect",
        source: chain[i].id,
        target: n.id,
      })),
    );
  }
  function removeSelected() {
    if (!p || !selected || ["source", "output"].includes(selected.type)) return;
    const incoming = p.edges.filter((e) => e.target === selected.id),
      outgoing = p.edges.filter((e) => e.source === selected.id);
    const commands: unknown[] = [{ type: "remove-node", nodeId: selected.id }];
    if (incoming.length === 1)
      for (const e of outgoing)
        commands.push({
          type: "connect",
          source: incoming[0].source,
          target: e.target,
          port: e.port,
        });
    setSelectedId("style");
    void s.send(commands);
  }
  const status = s.pending
    ? "Saving…"
    : s.connected
      ? "Saved on this device"
      : "Reconnecting…";
  const workspace =
    p && selected ? (
      <div className={"workspace" + (rightOpen ? " properties-open" : "")}>
        <Resizable
          className="workspace-split"
          showReadouts={false}
          defaultSize={canvasShare(316)}
          size={rightOpen ? canvasShare(inspectorWidth) : 100}
          min={rightOpen ? 45 : 100}
          max={rightOpen ? canvasShare(280) : 100}
          onSizeChange={(v) =>
            setInspectorWidth(((100 - v) * workspaceWidth) / 100)
          }
          dividerLabel="Resize artwork and properties"
          panes={[
            {
              label: "Artwork",
              className: "artwork-pane",
              content:
                view === "Studio" ? (
                  <CanvasStage
                    s={s}
                    selected={selected}
                    zoom={zoom}
                    compare={compare}
                    guides={guides}
                    onImport={importClick}
                    onLibrary={() => setModal("library")}
                    onVisualize={() => setModal("visualize")}
                    onCompare={() => setCompare(!compare)}
                    onRestyle={() => explore("Restyle")}
                    onInspire={() => explore("Inspire")}
                    onShuffle={() => explore("Shuffle")}
                    split={split}
                    setSplit={setSplit}
                    playing={playing}
                    setPlaying={setPlaying}
                    suspended={!!modal}
                  />
                ) : (
                  <Suspense
                    fallback={
                      <div className="loading-screen">Opening Flow…</div>
                    }
                  >
                    <Flow
                      s={s}
                      selectedId={selected.id}
                      onSelect={setSelectedId}
                      onAdd={addNode}
                    />
                  </Suspense>
                ),
            },
            {
              label: "Properties",
              className: "properties-pane",
              content: rightOpen ? (
                <Inspector
                  key={p.id}
                  s={s}
                  selected={selected}
                  onAddEffect={addEffect}
                  onSelect={setSelectedId}
                  onReorder={reorder}
                  onExportAnimation={() => {
                    setMotionExport(true);
                    setModal("export");
                  }}
                  onCollapse={() => setRightOpen(false)}
                />
              ) : null,
            },
          ]}
        />
      </div>
    ) : (
      <div className="loading-screen">
        <Asterisk size={32} />
        <p>{s.toast || "Opening your studio…"}</p>
        {s.toast && (
          <button onClick={() => location.reload()}>Try again</button>
        )}
      </div>
    );
  return (
    <div
      className="app"
      data-contrast={s.accessibility.contrast}
      data-large-text={s.accessibility.largeText}
      data-reduce-motion={s.reduceMotion}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) s.importFile(file);
      }}
    >
      <input
        ref={input}
        data-testid="media-import"
        className="hidden-file"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,video/*,.ascii.json,.form.json"
        onChange={(e) => {
          if (e.target.files?.[0]) void s.importFile(e.target.files[0]);
          e.currentTarget.value = "";
        }}
      />
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-symbol">
            <img src="/mark.svg" width="27" height="27" alt="" />
          </span>
          <span>
            ASCII<span className="brand-studio"> Studio</span>
          </span>
        </div>
        <div role="tablist" aria-label="Workspace" className="workspace-tabs">
          {(["Studio", "Flow"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              id={"workspace-" + v}
              aria-controls="workspace"
              aria-selected={view === v}
              tabIndex={view === v ? 0 : -1}
              onKeyDown={(e) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
                  return;
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? "Studio"
                    : e.key === "End"
                      ? "Flow"
                      : v === "Studio"
                        ? "Flow"
                        : "Studio";
                setView(next);
                setCompare(false);
                document.getElementById("workspace-" + next)?.focus();
              }}
              onClick={() => {
                setView(v);
                setCompare(false);
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <span className="header-divider" />
        {p && (
          <button
            className="project-name"
            title="Open project library"
            onClick={() => setModal("library")}
          >
            {p.name}
            <ChevronDown size={12} />
          </button>
        )}
        <div className="header-tools">
          <div className="zoom-tools">
            <button
              className="icon-button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
            >
              <ZoomOut size={15} />
            </button>
            <button
              className="zoom-percent"
              title="Reset zoom"
              onClick={() => setZoom(1)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              className="icon-button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
            >
              <ZoomIn size={15} />
            </button>
          </div>
          <span className="header-divider" />
          <button
            className={
              "icon-button " + (s.propertyGroup === "frame" ? "active" : "")
            }
            aria-label="Crop image"
            title="Crop image"
            onClick={() => {
              setView("Studio");
              if (narrow) setLeftOpen(false);
              setCompare(false);
              setRightOpen(true);
              s.setPropertyGroup("frame");
            }}
          >
            <Crop size={16} />
          </button>
          <button
            className="icon-button"
            title={guides ? "Hide guides" : "Show guides"}
            aria-label={guides ? "Hide guides" : "Show guides"}
            onClick={() => setGuides(!guides)}
          >
            {guides ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
          <button
            className="icon-button"
            aria-label="Add text"
            title="Add text"
            onClick={() => {
              if (!p) return;
              const textNode = connectedNodes(p).find((n) => n.type === "text");
              setView("Studio");
              if (narrow) setLeftOpen(false);
              setCompare(false);
              setRightOpen(true);
              if (textNode) {
                setSelectedId(textNode.id);
                void s.send([
                  {
                    type: "set-node-text",
                    nodeId: textNode.id,
                    text: { enabled: true },
                  },
                ]);
              } else
                void s.send([{ type: "set-text", text: { enabled: true } }]);
              s.setPropertyGroup("text");
            }}
          >
            <Type size={16} />
          </button>
          <button
            className={"icon-button " + (compare ? "active" : "")}
            disabled={!renderable}
            aria-label="Compare before and after"
            title={
              s.accessibility.disableShortcuts
                ? "Compare before and after"
                : "Compare before and after (C)"
            }
            aria-pressed={compare}
            onClick={() => {
              setView("Studio");
              setCompare(!compare);
            }}
          >
            <Columns2 size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="Undo"
            title="Undo · Ctrl Z"
            onClick={() => s.history("undo")}
          >
            <Undo2 size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="Redo"
            title="Redo · Ctrl Shift Z"
            onClick={() => s.history("redo")}
          >
            <Redo2 size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="Keep this look"
            title="Save preset or recipe"
            onClick={() => setModal("recipe")}
          >
            <Bookmark size={16} />
          </button>
        </div>
        <div className="header-end">
          <a
            className="maker"
            href="https://twitter.com/jxkedevs"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Made by @jxkedevs on Twitter (opens in a new tab)"
          >
            Made by <strong>@jxkedevs</strong>
            <ArrowUpRight size={13} aria-hidden />
          </a>
          <button
            className="icon-button access-button"
            title="Accessibility settings"
            aria-label="Accessibility settings"
            aria-haspopup="dialog"
            onClick={() => setModal("accessibility")}
          >
            <Accessibility size={18} />
          </button>
          <button
            className="local-status"
            onClick={() => setModal("connect")}
            title="Control this studio from your chat"
          >
            <span className={s.connected ? "tiny-dot" : "tiny-dot offline"} />
            Local studio
            <PlugZap size={13} />
          </button>
          <button
            className="header-export"
            onClick={() => setModal("export")}
            disabled={!p}
          >
            <Download size={14} />
            Export
          </button>
        </div>
      </header>
      <main
        ref={bodyRef}
        id="workspace"
        tabIndex={-1}
        aria-labelledby={"workspace-" + view}
        role="tabpanel"
        className={"studio-body " + (!leftOpen ? "left-collapsed" : "")}
      >
        <Resizable
          className="studio-split"
          showReadouts={false}
          defaultSize={(304 / bodyWidth) * 100}
          min={(72 / bodyWidth) * 100}
          max={(maxRailWidth / bodyWidth) * 100}
          size={((leftOpen ? railWidth : 72) / bodyWidth) * 100}
          onSizeChange={(value) => {
            const pixels = (value * bodyWidth) / 100;
            if (pixels < 200) setLeftOpen(false);
            else {
              setLeftOpen(true);
              setRailWidth(Math.max(240, Math.min(720, pixels)));
            }
          }}
          onDividerDoubleClick={() => setLeftOpen((v) => !v)}
          dividerLabel="Resize styles and workspace"
          panes={[
            {
              label: "Styles",
              className: "style-pane",
              content: p ? (
                <StylesRail
                  s={s}
                  selected={selected}
                  onSelect={chooseStyle}
                  onAddEffect={addEffect}
                  flow={view === "Flow"}
                  onRecipes={() => setModal("recipe")}
                  compact={!leftOpen}
                  onExpand={() => {
                    setLeftOpen(true);
                    if (narrow) setRightOpen(false);
                  }}
                  onCollapse={() => setLeftOpen(false)}
                />
              ) : null,
            },
            {
              label: "Workspace",
              className: "workspace-pane",
              content: workspace,
            },
          ]}
        />
      </main>
      <footer className="status-bar">
        <button
          className="icon-button"
          aria-label="Toggle styles"
          aria-expanded={leftOpen}
          title="Toggle styles"
          onClick={() => {
            setLeftOpen(!leftOpen);
            if (narrow) setRightOpen(false);
          }}
        >
          <PanelLeftClose size={13} />
        </button>
        <span className="status-message" role="status" aria-atomic="true">
          {s.pending ? <span className="saving-dot" /> : <Check size={11} />}{" "}
          {status}
        </span>
        {p && (
          <>
            <span className="status-separator" />
            <span className="document-size">
              {outputSettings(p).width} × {outputSettings(p).height}
            </span>
          </>
        )}
        <span className="status-spacer" />
        {view === "Flow" &&
          selected &&
          !["source", "output"].includes(selected.type) && (
            <button className="reset-link" onClick={removeSelected}>
              Remove selected node
            </button>
          )}
        <button className="status-help" onClick={() => setModal("shortcuts")}>
          Keyboard shortcuts
          <HelpCircle size={12} />
        </button>
        <button
          className="icon-button"
          aria-label="Toggle properties"
          aria-expanded={rightOpen}
          title="Toggle properties"
          onClick={() => {
            setRightOpen(!rightOpen);
            if (narrow) setLeftOpen(false);
          }}
        >
          <PanelRightClose size={13} />
        </button>
      </footer>
      {s.toast && (
        <div className="toast" role="status">
          {s.toast}
          <button aria-label="Dismiss notice" onClick={() => s.notice("")}>
            <X size={13} />
          </button>
        </div>
      )}
      {dragging && (
        <div className="drop-overlay">
          <Upload size={30} />
          <h2>A new point of view.</h2>
          <p>Drop an image or video to start a new study.</p>
        </div>
      )}
      {modal === "export" && p && (
        <ExportDialog
          s={s}
          initialFormat={motionExport ? "mp4" : "png"}
          onClose={() => setModal("")}
          job={
            job?.projectId === p.id && job.revision === p.revision
              ? job
              : undefined
          }
          setJob={setJob}
        />
      )}{" "}
      {modal === "library" && p && (
        <LibraryDialog
          s={s}
          onClose={() => setModal("")}
          onImport={() => {
            setModal("");
            importClick();
          }}
        />
      )}
      {modal === "recipe" && p && (
        <RecipeDialog s={s} onClose={() => setModal("")} />
      )}{" "}
      {modal === "visualize" && p && (
        <Suspense fallback={null}>
          <VisualizeDialog s={s} onClose={() => setModal("")} />
        </Suspense>
      )}
      {modal === "accessibility" && (
        <Modal title="Accessibility" onClose={() => setModal("")}>
          <div className="access-settings">
            {(
              [
                [
                  "contrast",
                  "High contrast",
                  "Brighten text, panel outlines and focus indicators.",
                ],
                [
                  "largeText",
                  "Larger text",
                  "Increase text size in the catalog, settings and menus.",
                ],
                [
                  "reduceMotion",
                  "Reduce motion",
                  "Skip interface animations and animated zoom transitions.",
                ],
                [
                  "disableShortcuts",
                  "Disable single-key shortcuts",
                  "Keep typing and screen-reader shortcuts from triggering editor actions.",
                ],
              ] as const
            ).map(([key, label, description]) => (
              <label key={key} className="access-option">
                <span>
                  {label}
                  <small id={key + "-hint"}>{description}</small>
                </span>
                <input
                  type="checkbox"
                  aria-label={label}
                  aria-describedby={key + "-hint"}
                  checked={s.accessibility[key]}
                  onChange={() =>
                    s.setAccessibility((prev) => ({
                      ...prev,
                      [key]: !prev[key],
                    }))
                  }
                />
              </label>
            ))}
            <button
              className="soft-button"
              onClick={() => setModal("shortcuts")}
            >
              Keyboard shortcuts
            </button>
            <a
              className="maker mobile-maker"
              href="https://twitter.com/jxkedevs"
              target="_blank"
              rel="noopener noreferrer"
            >
              Made by <strong>@jxkedevs</strong>
              <ArrowUpRight size={13} aria-hidden />
            </a>
          </div>
        </Modal>
      )}
      {modal === "shortcuts" && (
        <Modal title="Keyboard shortcuts" onClose={() => setModal("")}>
          {s.accessibility.disableShortcuts && (
            <p className="empty-note">
              Single-key shortcuts are disabled in Accessibility.
            </p>
          )}
          <dl className="shortcuts">
            {[
              ["Search styles", "/"],
              ["Compare original and edit", "C"],
              ["Hide or restore panels", "F"],
              ["Reset zoom", "0"],
              ["Undo", "Ctrl / ⌘ Z"],
              ["Redo", "Ctrl / ⌘ Shift Z"],
              ["Return to editing", "Esc"],
              ["Keyboard shortcuts", "?"],
            ].map(([action, key]) => (
              <div key={key}>
                <dt>{action}</dt>
                <dd>
                  <kbd>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {modal === "connect" && (
        <Modal title="Your chat. Your studio." onClose={() => setModal("")}>
          <div className="connect-body">
            <div className="connection-illustration">
              <span>
                <Asterisk size={28} />
              </span>
              <i />
              <span>
                <PlugZap size={25} />
              </span>
            </div>
            <h3>Describe it. See it here.</h3>
            <p>
              Connect ASCII Studio through MCP in T3 Code or another compatible
              app. Give your agent the prompt below to work on this exact
              project.
            </p>
            <div className="example-prompt">{projectPrompt}</div>
            <button
              className="soft-button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(projectPrompt);
                  setModal("");
                  s.notice("Project prompt copied.");
                } catch {
                  s.notice("Select the prompt to copy it manually.");
                }
              }}
            >
              Copy project prompt
            </button>
            <p>
              To connect a compatible client, follow the optional MCP setup in
              the README. Restart the client after registration.
            </p>
            <p>
              Your original source stays in the project. Manual edits and chat
              refinements update the same artwork.
            </p>
            <button
              className="soft-button"
              onClick={() => {
                setModal("");
                importClick();
              }}
            >
              <Upload size={14} />
              Import directly instead
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
