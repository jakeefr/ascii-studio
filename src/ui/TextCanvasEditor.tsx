import { useRef, useState } from "react";
import type { GraphNode } from "../shared/model.js";
import type { StudioState } from "./state.js";
import { sourceToView, viewToSource } from "../shared/coordinates.js";
export function TextCanvasEditor({
  s,
  node,
  guides = true,
}: {
  s: StudioState;
  node: GraphNode;
  guides?: boolean;
}) {
  const p = s.project!,
    local = node.type === "text",
    text = local ? node.text || p.text : p.text,
    initial = local
      ? sourceToView({ x: text.x / 100, y: text.y / 100 }, p.crop)
      : { x: text.x / 100, y: text.y / 100 };
  const [draft, setDraft] = useState<{ x: number; y: number }>(),
    start = useRef<
      | {
          x: number;
          y: number;
          left: number;
          top: number;
          width: number;
          height: number;
        }
      | undefined
    >(undefined),
    last = useRef(0);
  const latestDraft = useRef<{ x: number; y: number } | undefined>(undefined);
  if (!text.enabled || p.composition !== "none") return null;
  const point = draft || initial,
    lines = text.content.split("\n"),
    height = Math.max(
      text.size,
      lines.length * text.size * (text.lineHeight ?? 1.2),
    ),
    width = Math.min(
      92,
      Math.max(
        12,
        (Math.max(...lines.map((l) => [...l].length)) *
          text.size *
          0.62 *
          p.height) /
          p.width,
      ),
    );
  const commit = (point: { x: number; y: number }) => {
    const q = local ? viewToSource(point, p.crop) : point;
    s.send([
      local
        ? {
            type: "set-node-text",
            nodeId: node.id,
            text: {
              x: Math.max(0, Math.min(100, q.x * 100)),
              y: Math.max(0, Math.min(100, q.y * 100)),
            },
          }
        : { type: "set-text", text: { x: q.x * 100, y: q.y * 100 } },
    ]);
  };
  return (
    <div className="text-canvas-overlay">
      <button
        aria-label="Move text"
        className={"text-canvas-hitbox" + (guides ? " with-guides" : "")}
        style={{
          left: point.x * 100 + "%",
          top: point.y * 100 + "%",
          width: width + "%",
          height: height + "%",
          transform: `translate(${text.align === "left" ? 0 : text.align === "right" ? -100 : -50}%,-${50 / Math.max(1, lines.length)}%)`,
        }}
        onClick={() => s.setPropertyGroup("text")}
        onPointerDown={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.parentElement!.getBoundingClientRect();
          start.current = {
            x: e.clientX,
            y: e.clientY,
            left: initial.x,
            top: initial.y,
            width: r.width,
            height: r.height,
          };
          latestDraft.current = undefined;
          e.currentTarget.setPointerCapture(e.pointerId);
          s.setPropertyGroup("text");
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const a = start.current,
            q = {
              x: Math.max(0, Math.min(1, a.left + (e.clientX - a.x) / a.width)),
              y: Math.max(0, Math.min(1, a.top + (e.clientY - a.y) / a.height)),
            };
          if (e.shiftKey)
            for (const key of ["x", "y"] as const)
              for (const guide of [1 / 3, 0.5, 2 / 3])
                if (Math.abs(q[key] - guide) < 0.02) q[key] = guide;
          setDraft(q);
          latestDraft.current = q;
          if (Date.now() - last.current > 100) {
            last.current = Date.now();
            commit(q);
          }
        }}
        onPointerUp={(e) => {
          if (!start.current) return;
          start.current = undefined;
          e.currentTarget.releasePointerCapture(e.pointerId);
          if (latestDraft.current) commit(latestDraft.current);
          latestDraft.current = undefined;
          setDraft(undefined);
        }}
        onPointerCancel={() => {
          start.current = undefined;
          setDraft(undefined);
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.05 : 0.01,
            q = { ...initial };
          if (e.key === "ArrowLeft") q.x -= step;
          else if (e.key === "ArrowRight") q.x += step;
          else if (e.key === "ArrowUp") q.y -= step;
          else if (e.key === "ArrowDown") q.y += step;
          else if (e.key === "Escape") {
            s.setPropertyGroup("settings");
            return;
          } else return;
          e.preventDefault();
          commit({
            x: Math.max(0, Math.min(1, q.x)),
            y: Math.max(0, Math.min(1, q.y)),
          });
        }}
      />
      {guides && draft && (
        <>
          <i className="text-guide vertical" />
          <i className="text-guide horizontal" />
        </>
      )}
    </div>
  );
}
