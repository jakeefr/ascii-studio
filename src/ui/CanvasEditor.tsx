import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { GraphNode } from "../shared/model.js";
import type { StudioState } from "./state.js";
import { processingSchema } from "../shared/processing.js";
import { viewToSource, sourceToView } from "../shared/coordinates.js";
import { ManualRegions } from "./ManualRegions.js";
type Point = { x: number; y: number };
export function CanvasEditor({
  s,
  node,
  guides = true,
}: {
  s: StudioState;
  node: GraphNode;
  guides?: boolean;
}) {
  const project = s.project!,
    group = s.propertyGroup,
    processing = processingSchema.parse(node.processing || {}),
    mask = processing.mask,
    lights = processing.lights;
  const start = useRef<Point | null>(null),
    points = useRef<Point[]>([]),
    moving = useRef<number | null>(null),
    [draft, setDraft] = useState<Point[]>([]);
  const maskOn = group === "mask" && mask?.enabled,
    lightOn = guides && group === "lights" && lights?.enabled,
    smudgeOn = group === "settings" && node.mode === "smudge",
    pathOn = group === "settings" && node.mode === "motionblur",
    regionsOn =
      group === "settings" &&
      ((node.mode === "specimen" && node.params.specimenManualToggle) ||
        (node.mode === "forensics" && node.params.forensicsManualToggle));
  const centreOn =
      guides &&
      group === "settings" &&
      node.type === "style" &&
      s.catalog.styles
        .find((d) => d.id === node.mode)
        ?.controls.some((c) => c.key === "centerX"),
    blurOn =
      guides &&
      group === "settings" &&
      ["radial", "zoom", "perspective"].includes(processing.blur?.type || "");
  if (
    project.composition !== "none" ||
    (!maskOn &&
      !lightOn &&
      !smudgeOn &&
      !regionsOn &&
      !centreOn &&
      !blurOn &&
      !pathOn)
  )
    return null;
  const toView = (p: Point) => sourceToView(p, project.crop),
    toSource = (e: PointerEvent<SVGSVGElement>) => {
      const r = e.currentTarget.getBoundingClientRect(),
        point = viewToSource(
          {
            x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
            y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
          },
          project.crop,
        );
      return {
        x: Math.max(0, Math.min(1, point.x)),
        y: Math.max(0, Math.min(1, point.y)),
      };
    };
  const up = (e: PointerEvent<SVGSVGElement>) => {
    if (!start.current) return;
    const a = start.current,
      b = toSource(e),
      latest = s.ref.current?.nodes.find((n) => n.id === node.id) || node,
      p = processingSchema.parse(latest.processing || {});
    start.current = null;
    setDraft([]);
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (pathOn) {
      const all = [...points.current, b],
        path =
          all.length > 64
            ? Array.from(
                { length: 64 },
                (_, i) => all[Math.round((i / 63) * (all.length - 1))],
              )
            : all;
      void s.send([
        {
          type: "set-processing",
          nodeId: node.id,
          settings: { motionPath: { points: path } },
        },
      ]);
      return;
    }
    if (lightOn && p.lights) {
      const index = moving.current;
      moving.current = null;
      if (index !== null)
        void s.send([{ type: "edit-light", nodeId: node.id, index, patch: b }]);
      else if (p.lights.items.length < 4)
        void s.send([{ type: "add-light", nodeId: node.id, point: b }]);
      return;
    }
    if (centreOn && !maskOn && !smudgeOn && !regionsOn && !blurOn) {
      void s.send([
        {
          type: "set-param",
          nodeId: node.id,
          key: "centerX",
          value: b.x * 100,
        },
        {
          type: "set-param",
          nodeId: node.id,
          key: "centerY",
          value: b.y * 100,
        },
      ]);
      return;
    }
    if (blurOn && !maskOn && !smudgeOn && !regionsOn) {
      void s.send([
        {
          type: "set-processing-field",
          nodeId: node.id,
          group: "blur",
          key: "x",
          value: b.x,
        },
        {
          type: "set-processing-field",
          nodeId: node.id,
          group: "blur",
          key: "y",
          value: b.y,
        },
      ]);
      return;
    }
    const isStroke = smudgeOn || (maskOn && p.mask?.tool === "freehand");
    if (isStroke) {
      const stroke = {
        points:
          points.current.length > 1
            ? points.current
            : [a, { x: a.x < 0.9999 ? a.x + 0.0001 : a.x - 0.0001, y: a.y }],
        radius: smudgeOn
          ? 0.035
          : Math.max(
              1 / 8192,
              Math.min(
                0.5,
                (mask?.brushSize || 30) /
                  Math.min(project.width, project.height) /
                  2,
              ),
            ),
        strength: 1,
      };
      void s.send([
        {
          type: "append-stroke",
          nodeId: node.id,
          target: smudgeOn ? "manual" : "mask",
          stroke,
        },
      ]);
    } else {
      const region = {
        ...(regionsOn ? { id: crypto.randomUUID() } : {}),
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(a.x - b.x),
        h: Math.abs(a.y - b.y),
      };
      if (region.w < 0.002 || region.h < 0.002) return;
      void s.send([
        {
          type: "append-region",
          nodeId: node.id,
          target: regionsOn ? "manual" : "mask",
          region: {
            ...region,
            ...(!regionsOn
              ? {
                  kind:
                    p.mask?.tool === "ellipse"
                      ? ("ellipse" as const)
                      : ("rectangle" as const),
                }
              : {}),
          },
        },
      ]);
    }
  };
  const shape = (
    r: { x: number; y: number; w: number; h: number; kind?: string },
    i: number,
  ) => {
    const a = toView(r),
      b = toView({ x: r.x + r.w, y: r.y + r.h }),
      x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y),
      w = Math.abs(a.x - b.x),
      h = Math.abs(a.y - b.y);
    return r.kind === "ellipse" ? (
      <ellipse key={i} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />
    ) : (
      <rect key={i} x={x} y={y} width={w} height={h} />
    );
  };
  return (
    <svg
      data-testid="canvas-editor"
      className={"canvas-editor " + (lightOn ? "light-editor" : "")}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-label={
        maskOn
          ? "Draw mask"
          : lightOn
            ? "Place lights"
            : smudgeOn
              ? "Paint smudge"
              : "Edit source geometry"
      }
      onPointerDown={(e) => {
        e.preventDefault();
        const point = toSource(e);
        start.current = point;
        points.current = [point];
        setDraft([point]);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current) {
          const p = toSource(e);
          if (points.current.length < 2048) points.current.push(p);
          setDraft([...points.current]);
        }
      }}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        moving.current = null;
        setDraft([]);
      }}
    >
      {maskOn && mask?.showOverlay && (
        <g className="mask-marks">
          {mask.shapes.map(shape)}
          {mask.strokes.map((stroke, i) => (
            <polyline
              key={i}
              points={stroke.points
                .map((p) => {
                  const v = toView(p);
                  return `${v.x},${v.y}`;
                })
                .join(" ")}
              fill="none"
              strokeWidth={stroke.radius * 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>
      )}
      {regionsOn && guides && <ManualRegions s={s} node={node} />}
      {pathOn && guides && !!processing.motionPath?.points.length && (
        <polyline
          className="motion-path-guide"
          points={processing.motionPath.points
            .map((p) => {
              const v = toView(p);
              return `${v.x},${v.y}`;
            })
            .join(" ")}
          fill="none"
        />
      )}
      {lightOn &&
        lights?.items.map((light, i) => {
          const point =
            draft.length && moving.current === i
              ? toView(draft.at(-1)!)
              : toView(light);
          return (
            <g
              className="light-handle"
              key={i}
              onPointerDown={() => {
                moving.current = i;
              }}
            >
              <ellipse cx={point.x} cy={point.y} rx=".012" ry=".018" />
              <text
                x={point.x}
                y={point.y + 0.006}
                fontSize=".016"
                textAnchor="middle"
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      {(centreOn || blurOn) &&
        !maskOn &&
        !lightOn &&
        !smudgeOn &&
        !regionsOn &&
        (() => {
          const p = toView(
            blurOn
              ? { x: processing.blur!.x, y: processing.blur!.y }
              : {
                  x: Number(node.params.centerX ?? 50) / 100,
                  y: Number(node.params.centerY ?? 50) / 100,
                },
          );
          return (
            <g className="centre-handle">
              <path
                d={`M ${p.x - 0.02} ${p.y} H ${p.x + 0.02} M ${p.x} ${p.y - 0.025} V ${p.y + 0.025}`}
              />
              <ellipse cx={p.x} cy={p.y} rx=".012" ry=".017" />
            </g>
          );
        })()}
      {draft.length > 1 && (maskOn || regionsOn || smudgeOn || pathOn) && (
        <g className="draft-marks">
          {smudgeOn || pathOn || (maskOn && mask?.tool === "freehand") ? (
            <polyline
              points={draft
                .map((p) => {
                  const q = toView(p);
                  return `${q.x},${q.y}`;
                })
                .join(" ")}
              fill="none"
            />
          ) : (
            shape(
              {
                x: Math.min(draft[0].x, draft.at(-1)!.x),
                y: Math.min(draft[0].y, draft.at(-1)!.y),
                w: Math.abs(draft[0].x - draft.at(-1)!.x),
                h: Math.abs(draft[0].y - draft.at(-1)!.y),
                kind: mask?.tool,
              },
              0,
            )
          )}
        </g>
      )}
    </svg>
  );
}
