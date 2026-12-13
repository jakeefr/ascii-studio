import { useState, type PointerEvent } from "react";
import type { StudioState } from "./state.js";
import type { GraphNode } from "../shared/model.js";
import type { ManualGeometry } from "../shared/manual.js";
import { viewToSource, sourceToView } from "../shared/coordinates.js";

type Region = ManualGeometry["regions"][number];
type Drag = {
  region: Region;
  index: number;
  start: { x: number; y: number };
  resize: boolean;
  draft: Region;
  pointerId: number;
};
const bound = (v: number, limit: number) => Math.max(0, Math.min(v, limit));

export function ManualRegions({
  s,
  node,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  const crop = s.project!.crop;
  const [drag, setDrag] = useState<Drag>();
  function point(e: PointerEvent<SVGElement>) {
    const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    return viewToSource(
      {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      },
      crop,
    );
  }
  function move(e: PointerEvent<SVGElement>, d: Drag) {
    const p = point(e),
      dx = p.x - d.start.x,
      dy = p.y - d.start.y,
      r = d.region;
    return d.resize
      ? {
          ...r,
          w: Math.min(1 - r.x, Math.max(0.002, r.w + dx)),
          h: Math.min(1 - r.y, Math.max(0.002, r.h + dy)),
        }
      : { ...r, x: bound(r.x + dx, 1 - r.w), y: bound(r.y + dy, 1 - r.h) };
  }
  const target = (region: Region, index: number) => ({
    nodeId: node.id,
    ...(region.id ? { regionId: region.id } : { index, expected: region }),
  });
  return (
    <g className="manual-regions">
      {node.manual?.regions.map((region, index) => {
        const current = drag?.index === index ? drag.draft : region;
        const a = sourceToView(current, crop),
          b = sourceToView(
            { x: current.x + current.w, y: current.y + current.h },
            crop,
          );
        const start = (e: PointerEvent<SVGElement>, resize: boolean) => {
          e.stopPropagation();
          if (drag || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({
            region,
            index,
            pointerId: e.pointerId,
            start: point(e),
            resize,
            draft: region,
          });
        };
        return (
          <g
            key={region.id ?? index}
            onPointerMove={(e) => {
              if (drag?.pointerId === e.pointerId)
                setDrag({ ...drag, draft: move(e, drag) });
            }}
            onPointerCancel={() => setDrag(undefined)}
            onPointerUp={(e) => {
              if (!drag || drag.pointerId !== e.pointerId) return;
              setDrag(undefined);
              const next = move(e, drag);
              if (
                next.x !== region.x ||
                next.y !== region.y ||
                next.w !== region.w ||
                next.h !== region.h
              )
                void s.send([
                  {
                    type: "edit-manual-region",
                    ...target(drag.region, drag.index),
                    region: next,
                  },
                ]);
            }}
          >
            <rect
              x={Math.min(a.x, b.x)}
              y={Math.min(a.y, b.y)}
              width={Math.abs(b.x - a.x)}
              height={Math.abs(b.y - a.y)}
              tabIndex={0}
              aria-label={"Manual region " + (index + 1)}
              fill="transparent"
              cursor="move"
              onPointerDown={(e) => start(e, false)}
              onKeyDown={(e) => {
                if (e.key === "Delete" || e.key === "Backspace") {
                  e.preventDefault();
                  void s.send([
                    { type: "remove-manual-region", ...target(region, index) },
                  ]);
                }
              }}
            >
              <title>
                Drag to move. Drag the corner to resize. Press Delete to remove.
              </title>
            </rect>
            <ellipse
              cx={b.x}
              cy={b.y}
              rx=".012"
              ry=".016"
              fill="white"
              cursor={crop.rotation % 180 ? "nesw-resize" : "nwse-resize"}
              onPointerDown={(e) => start(e, true)}
            />
          </g>
        );
      })}
    </g>
  );
}
