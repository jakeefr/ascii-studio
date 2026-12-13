import { useRef, useState } from "react";
import type { StudioState } from "./state.js";
import { viewToSource } from "../shared/coordinates.js";
type Point = { x: number; y: number };
export function CropCanvasEditor({ s }: { s: StudioState }) {
  const start = useRef<Point | undefined>(undefined),
    [selection, setSelection] = useState<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(),
    [aspect, setAspect] = useState("free");
  const p = s.project!;
  if (s.propertyGroup !== "frame" || p.composition !== "none") return null;
  const rect = (a: Point, b: Point) => {
    let dx = b.x - a.x,
      dy = b.y - a.y;
    if (aspect !== "free") {
      const [w, h] = aspect.split(":").map(Number),
        ratio = ((w / h) * p.height) / p.width;
      const height = Math.min(Math.abs(dx) / ratio, Math.abs(dy));
      dx = Math.sign(dx) * height * ratio;
      dy = Math.sign(dy) * height;
    }
    return {
      x: Math.min(a.x, a.x + dx),
      y: Math.min(a.y, a.y + dy),
      w: Math.abs(dx),
      h: Math.abs(dy),
    };
  };
  const point = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  return (
    <div className="crop-editor-wrap">
      <svg
        data-testid="crop-canvas-editor"
        className="crop-canvas-editor"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-label="Draw a crop"
        onPointerDown={(e) => {
          e.preventDefault();
          start.current = point(e);
          setSelection(undefined);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (start.current) setSelection(rect(start.current, point(e)));
        }}
        onPointerUp={(e) => {
          if (start.current) {
            setSelection(rect(start.current, point(e)));
            start.current = undefined;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          start.current = undefined;
          setSelection(undefined);
        }}
      >
        {selection && (
          <>
            <path
              d={`M0 0H1V1H0Z M${selection.x} ${selection.y}v${selection.h}h${selection.w}v${-selection.h}Z`}
              fillRule="evenodd"
              fill="#0008"
            />
            <rect
              x={selection.x}
              y={selection.y}
              width={selection.w}
              height={selection.h}
              fill="none"
              stroke="white"
              strokeWidth=".002"
            />
            {[1 / 3, 2 / 3].map((t) => (
              <path
                key={t}
                d={`M${selection.x + selection.w * t} ${selection.y}v${selection.h} M${selection.x} ${selection.y + selection.h * t}h${selection.w}`}
                stroke="#fffa"
                strokeWidth=".001"
              />
            ))}
          </>
        )}
      </svg>
      <div className="crop-toolbar">
        <select
          aria-label="Crop aspect ratio"
          value={aspect}
          onChange={(e) => {
            setAspect(e.target.value);
            setSelection(undefined);
          }}
        >
          {["free", "1:1", "4:3", "3:4", "16:9", "9:16"].map((v) => (
            <option key={v} value={v}>
              {v === "free" ? "Free crop" : v}
            </option>
          ))}
        </select>
        <button
          disabled={!selection || selection.w < 0.01 || selection.h < 0.01}
          onClick={() => {
            if (!selection) return;
            const points = [
                { x: selection.x, y: selection.y },
                { x: selection.x + selection.w, y: selection.y + selection.h },
              ].map((q) => viewToSource(q, p.crop)),
              x = Math.min(...points.map((q) => q.x)),
              y = Math.min(...points.map((q) => q.y)),
              w = Math.abs(points[1].x - points[0].x),
              h = Math.abs(points[1].y - points[0].y);
            void s.send([
              {
                type: "set-crop",
                crop: { x, y, w, h, rotation: p.crop.rotation },
              },
            ]);
            setSelection(undefined);
          }}
        >
          Apply crop
        </button>
        <button
          onClick={() => {
            setSelection(undefined);
            s.setPropertyGroup("settings");
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}
