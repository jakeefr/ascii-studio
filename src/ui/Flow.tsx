import { useMemo, useState, useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  applyNodeChanges,
  type NodeProps,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import {
  Image as ImageIcon,
  SlidersHorizontal,
  Layers2,
  ArrowUpRight,
  Type,
  Blend,
  Power,
  Palette,
  Droplets,
  Shapes,
} from "lucide-react";
import type { GraphNode, Project } from "../shared/model.js";
import { GRAPH_NODE_TYPES } from "../shared/model.js";
import type { StudioState } from "./state.js";
import { FlowNodeControls } from "./FlowNodeControls.js";
import { outputSettings } from "../shared/output.js";
import { hasPreviewInput } from "../shared/source.js";
import { DisconnectedPreview, PreviewImage } from "./PreviewImage.js";
import "@xyflow/react/dist/style.css";
type Data = Record<string, unknown> & {
  node: GraphNode;
  project: Project;
  name: string;
  change: (mode: string) => void;
  styles: { id: string; name: string }[];
  studio: StudioState;
};
function StudioNode({ data, selected }: NodeProps<Node<Data>>) {
  const { node: n, project: p } = data;
  const [open, setOpen] = useState(false);
  const Icon =
    n.type === "source"
      ? ImageIcon
      : n.type === "style"
        ? SlidersHorizontal
        : n.type === "effect"
          ? Layers2
          : n.type === "blend"
            ? Blend
            : n.type === "text"
              ? Type
              : n.type === "color"
                ? Palette
                : n.type === "blur"
                  ? Droplets
                  : n.type === "shape"
                    ? Shapes
                    : ArrowUpRight;
  return (
    <div
      className={
        "flow-node " +
        (selected ? "selected" : "") +
        (!n.enabled ? " bypassed" : "")
      }
    >
      {n.type !== "source" && (
        <Handle
          type="target"
          id="a"
          position={Position.Left}
          className="node-handle"
        />
      )}
      {n.type === "blend" && (
        <Handle
          type="target"
          id="b"
          position={Position.Left}
          className="node-handle second"
        />
      )}
      <header>
        <Icon size={14} />
        <span>
          {n.type === "source"
            ? "Source media"
            : n.type === "output"
              ? "Output"
              : n.type === "style"
                ? "Style"
                : n.type === "effect"
                  ? "Post effect"
                  : n.type === "blend"
                    ? "Blend"
                    : n.type.charAt(0).toUpperCase() + n.type.slice(1)}
        </span>
        <span className="node-state" />
      </header>
      <div className="node-preview">
        {hasPreviewInput(p, n.id) ? (
          <PreviewImage
            alt={data.name}
            src={
              n.type === "source" && n.assetId
                ? `/api/assets/${n.assetId}/thumbnail`
                : `/api/projects/${p.id}/preview?width=240&node=${n.id}&v=${p.revision}`
            }
          />
        ) : n.id === p.outputId ? (
          <DisconnectedPreview
            key={p.id + ":" + p.revision}
            project={p}
            studio={data.studio}
          />
        ) : (
          <span className="preview-fallback">
            {n.type === "blend" ? "Connect both inputs" : "Connect an input"}
          </span>
        )}
      </div>
      <div className="node-details">
        {n.type === "style" ? (
          <select
            aria-label={`Style for ${n.id}`}
            className="nodrag"
            value={n.mode}
            onChange={(e) => data.change(e.target.value)}
          >
            {data.styles.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        ) : (
          <strong>{data.name}</strong>
        )}
        <small>
          {n.type === "source"
            ? n.assetId
              ? "Original bytes retained"
              : "Procedural gradient"
            : n.type === "output"
              ? `${outputSettings(p, n.id).width} × ${outputSettings(p, n.id).height} · ${p.outputId === n.id ? "active canvas" : "output canvas"}`
              : n.enabled
                ? "Select to adjust"
                : "Bypassed"}
        </small>
      </div>
      <button
        className="flow-options-toggle nodrag"
        aria-label="Node settings"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Options <span>{open ? "−" : "+"}</span>
      </button>
      {open && <FlowNodeControls s={data.studio} node={n} />}
      {n.type !== "output" && (
        <Handle
          type="source"
          position={Position.Right}
          className="node-handle"
        />
      )}
    </div>
  );
}
const nodeTypes = { studio: StudioNode };
export function Flow({
  s,
  selectedId,
  onSelect,
  onAdd,
}: {
  s: StudioState;
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: (type: GraphNode["type"]) => void;
}) {
  const p = s.project!;
  const duration = s.reduceMotion ? 0 : 160;
  const [instance, setInstance] = useState<ReactFlowInstance<Node<Data>>>();
  const mapped = useMemo(
    () =>
      p.nodes.map((n) => ({
        id: n.id,
        type: "studio",
        position: n.position,
        ariaLabel: n.type + " node, " + n.id,
        deletable: n.id !== p.outputId,
        selected: n.id === selectedId,
        data: {
          node: n,
          project: p,
          name:
            n.type === "source"
              ? s.assets.find((a) => a.id === n.assetId)?.name || "Gradient"
              : n.type === "style"
                ? s.catalog.styles.find((d) => d.id === n.mode)?.name || "Style"
                : n.type === "effect"
                  ? s.catalog.effects.find((d) => d.id === n.mode)?.name ||
                    "Effect"
                  : n.type === "blend"
                    ? n.mode || "over"
                    : n.type === "text"
                      ? (n.text || p.text).content.slice(0, 40)
                      : n.type === "shape"
                        ? n.shape?.kind || "Rectangle"
                        : n.type === "color"
                          ? "Colour adjustment"
                          : n.type === "blur"
                            ? "Blur"
                            : "Canvas",
          styles: s.catalog.styles,
          studio: s,
          change: (mode: string) => {
            void s.send([{ type: "set-style", nodeId: n.id, mode }]);
          },
        },
      })),
    [p, selectedId, s.assets, s.catalog, s.aiJobs, s.aiStatus],
  );
  const [nodes, setNodes] = useState<Node<Data>[]>(mapped);
  useEffect(() => setNodes(mapped), [mapped]);
  useEffect(() => {
    if (instance) void instance.fitView({ padding: 0.2, duration });
  }, [p.nodes.length, instance]);
  return (
    <div className="flow-stage" data-testid="flow-canvas">
      <ReactFlow
        nodes={nodes}
        edges={p.edges.map((e) => ({
          ...e,
          sourceHandle: null,
          targetHandle: e.port,
          type: "default",
          style: { stroke: "#6a726e", strokeWidth: 1.5 },
        }))}
        nodeTypes={nodeTypes}
        onNodesChange={(changes) =>
          setNodes((ns) => applyNodeChanges(changes, ns))
        }
        onNodeClick={(_, n) => onSelect(n.id)}
        onNodeDragStop={(_, n) =>
          void s.send([
            { type: "move-node", nodeId: n.id, position: n.position },
          ])
        }
        onConnect={(e) =>
          void s.send([
            {
              type: "connect",
              source: e.source,
              target: e.target,
              port: e.targetHandle === "b" ? "b" : "a",
            },
          ])
        }
        onEdgesDelete={(edges) =>
          void s.send(edges.map((e) => ({ type: "disconnect", edgeId: e.id })))
        }
        onNodesDelete={(nodes) =>
          void s.send(nodes.map((n) => ({ type: "remove-node", nodeId: n.id })))
        }
        onInit={setInstance}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.2}
        maxZoom={2}
        colorMode="dark"
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background color="#363d39" gap={24} size={1} />
        <Controls
          showInteractive={false}
          fitViewOptions={{ padding: 0.2, duration }}
        />
        <MiniMap
          style={{ width: 144, height: 96 }}
          ariaLabel="Flow overview"
          pannable
          zoomable
          nodeColor={(node) => (node.selected ? "#ccfa78" : "#82ac92")}
          maskColor="#080808b8"
        />
      </ReactFlow>
      <div className="flow-hint">Connect nodes from left to right</div>
      <div className="flow-toolbar">
        <select
          aria-label="Add node"
          value=""
          onChange={(e) => {
            if (e.target.value) onAdd(e.target.value as GraphNode["type"]);
          }}
        >
          <option value="">＋ Add node</option>
          {GRAPH_NODE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </option>
          ))}
        </select>
        <span className="toolbar-rule" />
        <button onClick={() => instance?.fitView({ padding: 0.2, duration })}>
          Fit content
        </button>
        <span className="graph-count">
          {p.nodes.length} {p.nodes.length === 1 ? "node" : "nodes"} ·{" "}
          {p.edges.length} {p.edges.length === 1 ? "connection" : "connections"}
        </span>
      </div>
    </div>
  );
}
