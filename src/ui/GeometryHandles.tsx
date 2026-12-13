import { useRef, useState } from "react";
import type { GraphNode } from "../shared/model.js";
import type { StudioState } from "./state.js";
import {
  sourceToView,
  viewToSource,
  ellipseToView,
  tiltGuide,
} from "../shared/coordinates.js";
import { validateParams } from "../shared/catalog.js";
type Point = { x: number; y: number };
export function GeometryHandles({
  s,
  node,
  guides,
}: {
  s: StudioState;
  node: GraphNode;
  guides: boolean;
}) {
  const active = useRef<string | undefined>(undefined),
    [draft, setDraft] = useState<Point>();
  const p = s.project!,
    d = (node.type === "effect" ? s.catalog.effects : s.catalog.styles).find(
      (d) => d.id === node.mode,
    );
  if (
    !guides ||
    s.propertyGroup !== "settings" ||
    p.composition !== "none" ||
    !d ||
    !node.enabled
  )
    return null;
  const params = validateParams(d, node.params),
    radiusKey = d.controls.some((c) => c.key === "distort-radius")
      ? "distort-radius"
      : node.mode === "vignette"
        ? "size"
        : node.mode === "bloom"
          ? "radius"
          : undefined,
    tilt = node.mode === "tiltshift",
    iso = node.mode === "isoextrude";
  if (!radiusKey && !tilt && !iso) return null;
  const tiltGeometry = tiltGuide(
    Number(params["ts-angle"] ?? 0),
    Number(params["ts-focus"] ?? 50) / 100,
    Number(params["ts-width"] ?? 28) / 100,
  );
  const center = tilt
      ? tiltGeometry.center
      : {
          x: Number(params.centerX ?? 50) / 100,
          y: tilt
            ? Number(params["ts-focus"] ?? 50) / 100
            : Number(params.centerY ?? 50) / 100,
        },
    min = Math.min(p.width, p.height),
    r =
      radiusKey === "radius"
        ? Number(params.radius ?? 12)
        : (Number(params[radiusKey || ""] ?? 100) * min) / 200,
    angle =
      (Number(params[iso ? "ce-rotate" : "ts-angle"] ?? 0) * Math.PI) / 180;
  const toView = (q: Point) => sourceToView(q, p.crop),
    value = (key: string) => Number(params[key]),
    commit = (key: string, v: number) => {
      const c = d.controls.find((c) => c.key === key);
      void s.send([
        {
          type: "set-param",
          nodeId: node.id,
          key,
          value:
            Math.round(
              Math.max(c?.min ?? 0, Math.min(c?.max ?? 100, v)) * 100,
            ) / 100,
        },
      ]);
    };
  const handle = (key: string, q: Point, label: string) => {
    const v = toView(active.current === key && draft ? draft : q);
    return (
      <ellipse
        key={key}
        role="slider"
        aria-label={label}
        aria-valuenow={value(key)}
        tabIndex={0}
        className="geometry-knob"
        cx={v.x}
        cy={v.y}
        rx=".012"
        ry=".017"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          active.current = key;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (active.current !== key) return;
          const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
          setDraft(
            viewToSource(
              {
                x: Math.max(
                  0,
                  Math.min(1, (e.clientX - rect.left) / rect.width),
                ),
                y: Math.max(
                  0,
                  Math.min(1, (e.clientY - rect.top) / rect.height),
                ),
              },
              p.crop,
            ),
          );
        }}
        onPointerUp={(e) => {
          if (active.current !== key) return;
          const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect(),
            q = viewToSource(
              {
                x: (e.clientX - rect.left) / rect.width,
                y: (e.clientY - rect.top) / rect.height,
              },
              p.crop,
            ),
            dx = (q.x - center.x) * p.width,
            dy = (q.y - center.y) * p.height;
          active.current = undefined;
          setDraft(undefined);
          e.currentTarget.releasePointerCapture(e.pointerId);
          commit(
            key,
            key === "ts-focus"
              ? (q.x * Math.sin(angle) + q.y * Math.cos(angle)) * 100
              : key === "ts-width"
                ? Math.abs(
                    q.x * Math.sin(angle) +
                      q.y * Math.cos(angle) -
                      Number(params["ts-focus"]) / 100,
                  ) * 200
                : key === "ts-angle"
                  ? (-Math.atan2(q.y - center.y, q.x - center.x) * 180) /
                    Math.PI
                  : key === "ce-rotate"
                    ? (Math.atan2(dy, dx) * 180) / Math.PI
                    : Math.hypot(dx, dy) * (key === "radius" ? 1 : 200 / min),
          );
        }}
        onPointerCancel={() => {
          active.current = undefined;
          setDraft(undefined);
        }}
        onKeyDown={(e) => {
          if (
            ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(e.key)
          ) {
            e.preventDefault();
            e.stopPropagation();
            commit(
              key,
              value(key) +
                (["ArrowLeft", "ArrowDown"].includes(e.key) ? -1 : 1) *
                  (e.shiftKey ? 10 : 1),
            );
          }
        }}
      />
    );
  };
  const c = toView(center),
    ring = ellipseToView(center, r / p.width, r / p.height, p.crop),
    anglePoint = tilt
      ? tiltGeometry.angle
      : {
          x: center.x + 0.25 * Math.cos(angle),
          y: center.y + (0.25 * Math.sin(angle) * p.width) / p.height,
        },
    a = toView(anglePoint);
  return (
    <svg
      className="geometry-handles"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-label="Style handles"
    >
      {radiusKey && (
        <>
          <ellipse className="geometry-ring" {...ring} />
          {handle(
            radiusKey,
            { x: center.x + r / p.width, y: center.y },
            radiusKey === "distort-radius"
              ? "Distortion radius handle"
              : node.mode + " radius handle",
          )}
        </>
      )}
      {tilt && (
        <>
          <path
            className="geometry-line"
            d={`M${c.x - (a.x - c.x) * 4} ${c.y - (a.y - c.y) * 4}L${c.x + (a.x - c.x) * 4} ${c.y + (a.y - c.y) * 4}`}
          />
          {handle("ts-focus", center, "Focus band handle")}
          {handle("ts-width", tiltGeometry.width, "Focus width handle")}
        </>
      )}
      {(tilt || iso) && (
        <>
          <path className="geometry-line" d={`M${c.x} ${c.y}L${a.x} ${a.y}`} />
          {handle(
            iso ? "ce-rotate" : "ts-angle",
            anglePoint,
            "Rotation handle",
          )}
        </>
      )}
    </svg>
  );
}
