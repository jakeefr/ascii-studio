import { useState } from "react";
import type { StudioState } from "./state.js";
import type { GraphNode } from "../shared/model.js";
import {
  processingSchema,
  levelChannelSchema,
  type ProcessingSettings,
} from "../shared/processing.js";
import { Control } from "./Control.js";
import { DepthJobControls } from "./DepthJobControls.js";
import { sourceForNode } from "../shared/source.js";
import type {
  Control as ControlDefinition,
  ParamValue,
} from "../shared/catalog.js";
type Group = keyof ProcessingSettings;
const range = (
  key: string,
  label: string,
  value: number,
  min = 0,
  max = 100,
  step = 1,
): ControlDefinition => ({
  key,
  label,
  type: "range",
  default: value,
  min,
  max,
  step,
});
const select = (
  key: string,
  label: string,
  value: string,
  options: string[],
  optionLabels?: Record<string, string>,
): ControlDefinition => ({
  key,
  label,
  type: "select",
  default: value,
  options,
  optionLabels,
});
const toggle = (
  key: string,
  label: string,
  value = false,
): ControlDefinition => ({ key, label, type: "toggle", default: value });
const color = (
  key: string,
  label: string,
  value = "#ffffff",
): ControlDefinition => ({ key, label, type: "color", default: value });
const controls: Partial<Record<Group, ControlDefinition[]>> = {
  backdrop: [
    select("mode", "Mode", "none", ["blur", "solid", "original", "none"], {
      blur: "Blurred Image",
      solid: "Solid Colour",
      original: "Original Image",
      none: "None (Transparent)",
    }),
    range("softness", "Softness", 8, 0, 60),
    range("opacity", "Opacity", 100),
    color("color", "Backdrop colour", "#000000"),
  ],
  intensity: [
    range("coverage", "Coverage", 100),
    range("hideShadows", "Hide shadows", 0),
    range("brightness", "Brightness", 0, -100, 100),
    range("contrast", "Contrast", 0, -100, 100),
    range("opacity", "Style opacity", 100),
    select("blend", "Blend Mode", "source-over", [
      "source-over",
      "overlay",
      "color-dodge",
      "screen",
      "lighter",
      "multiply",
      "difference",
    ]),
  ],
  color: [
    select("photoFilter", "Photo Filter", "none", [
      "none",
      "warming85",
      "warming81",
      "cooling80",
      "cooling82",
      "red",
      "orange",
      "yellow",
      "green",
      "cyan",
      "blue",
      "violet",
      "magenta",
      "sepia",
      "deepRed",
      "deepBlue",
      "deepEmerald",
      "deepYellow",
      "underwater",
    ]),
    color("tint", "Tint", "#d2b67d"),
    range("tintOpacity", "Tint Opacity", 0),
    select("tintBlend", "Blend", "multiply", [
      "multiply",
      "overlay",
      "screen",
      "color",
      "hue",
      "saturation",
      "luminosity",
      "soft-light",
      "hard-light",
      "color-burn",
      "color-dodge",
    ]),
    range("saturation", "Saturation", 100, 0, 200),
    range("vibrance", "Vibrance", 0, -100, 100),
    range("hue", "Hue", 0, -180, 180),
    select("gradient", "Gradient Map", "none", [
      "none",
      "mono",
      "fire",
      "ice",
      "sepia",
      "viridis",
      "magma",
      "sunset",
      "custom",
    ]),
    range("grayscale", "Grayscale", 0),
    toggle("invert", "Invert Image"),
  ],
  blur: [
    select("type", "Type", "off", [
      "off",
      "gaussian",
      "lens",
      "tilt",
      "directional",
      "radial",
      "zoom",
      "glassy",
      "perspective",
      "progressive",
    ]),
    range("radius", "Radius", 8, 0, 100),
    range("angle", "Angle", 0, -180, 360),
    range("x", "Centre X", 0.5, 0, 1, 0.01),
    range("y", "Centre Y", 0.5, 0, 1, 0.01),
    range("focus", "Focus", 0.5, 0, 1, 0.01),
    range("width", "Focus width", 0.2, 0, 1, 0.01),
    range("strength", "Blur strength", 100),
  ],
  motion: [
    toggle("enabled", "Spatial animation"),
    select("type", "Animation type", "signature", ["signature", "shimmer"]),
    range("speed", "Motion speed", 1, 0, 5, 0.1),
    select(
      "pattern",
      "Pattern",
      "wave",
      [
        "wave",
        "ripple",
        "pulse",
        "left",
        "right",
        "top",
        "bottom",
        "diagonalDown",
        "diagonalUp",
      ],
      {
        wave: "Wave",
        ripple: "Ripple In",
        pulse: "Pulse",
        left: "Cascade Left → Right",
        right: "Cascade Right → Left",
        top: "Cascade Top → Bottom",
        bottom: "Cascade Bottom → Top",
        diagonalDown: "Diagonal ↘",
        diagonalUp: "Diagonal ↗",
      },
    ),
    range("intensity", "Motion intensity", 60),
    range("randomness", "Randomness", 50),
  ],
  mask: [
    toggle("enabled", "Enable Mask"),
    select("tool", "Mask tool", "freehand", [
      "freehand",
      "rectangle",
      "ellipse",
    ]),
    range("brushSize", "Brush Size", 30, 1, 200),
    toggle("showOverlay", "Show Overlay", true),
    toggle("invert", "Invert Mask"),
  ],
  lights: [toggle("enabled", "Enable Lights")],
  depth: [
    toggle("enabled", "Depth Effects"),
    range("parallax", "Parallax", 40),
    range("speed", "Depth speed", 50),
    range("fog", "Fog", 0),
    range("falloff", "Falloff", 0),
  ],
};
export function ProcessingPanel({
  s,
  node,
  group,
  title,
}: {
  s: StudioState;
  node: GraphNode;
  group: Group;
  title?: string;
}) {
  const settings = processingSchema.parse({
      [group]: node.processing?.[group] || {},
    }),
    v = settings[group] as any;
  const [activeLight, setActiveLight] = useState(0),
    [channel, setChannel] = useState<"rgb" | "r" | "g" | "b">("rgb");
  const update = (key: string, value: ParamValue) =>
    s.send([
      { type: "set-processing-field", nodeId: node.id, group, key, value },
    ]);
  const replace = (value: any) =>
    s.send([
      { type: "set-processing", nodeId: node.id, settings: { [group]: value } },
    ]);
  const field = (
    c: ControlDefinition,
    value: any,
    change: (value: ParamValue) => void = (value) => {
      void update(c.key, value);
    },
  ) => (
    <Control
      key={c.key}
      control={c}
      value={value ?? c.default}
      onChange={change}
    />
  );
  const visible = (c: ControlDefinition) => {
    if (
      group === "depth" &&
      (!v.assetId ||
        (v.sourceAssetId &&
          sourceForNode(s.project!, node.id)?.assetId !== v.sourceAssetId))
    )
      return false;
    if (group === "backdrop")
      return (
        c.key === "mode" ||
        (c.key === "softness"
          ? v.mode === "blur"
          : c.key === "color"
            ? v.mode === "solid"
            : v.mode !== "none")
      );
    if (group === "blur") {
      if (c.key === "type") return true;
      if (v.type === "off") return false;
      if (["x", "y"].includes(c.key))
        return ["radial", "zoom", "perspective"].includes(v.type);
      if (["focus", "width"].includes(c.key))
        return (
          v.type === "tilt" || (c.key === "focus" && v.type === "progressive")
        );
      if (c.key === "angle")
        return ["tilt", "directional", "progressive", "perspective"].includes(
          v.type,
        );
      return true;
    }
    if (
      ["mask", "motion", "lights", "depth"].includes(group) &&
      c.key !== "enabled"
    )
      return v.enabled;
    return true;
  };
  return (
    <section className="processing-group" data-group={group}>
      <h3>/ {title || group}</h3>
      {group === "depth" && <DepthJobControls s={s} node={node} />}
      {group === "color" && (
        <div className="color-presets">
          {[
            "none",
            "bw",
            "sepia",
            "warm",
            "cool",
            "vintage",
            "fade",
            "cyber",
          ].map((preset) => (
            <button
              key={preset}
              className={v.preset === preset ? "active" : ""}
              onClick={() => update("preset", preset)}
            >
              {preset === "bw" ? "B&W" : preset}
            </button>
          ))}
        </div>
      )}
      {(controls[group] || []).filter(visible).map((c) => field(c, v[c.key]))}
      {group === "color" && v.gradient === "custom" && (
        <div className="gradient-stops">
          {(
            v.stops || [
              { at: 0, color: "#13213c" },
              { at: 1, color: "#f0d4a5" },
            ]
          ).map((stop: any, index: number, stops: any[]) => (
            <div key={index}>
              <input
                aria-label={`Gradient stop ${index + 1} colour`}
                type="color"
                value={stop.color}
                onChange={(e) =>
                  replace({
                    ...v,
                    stops: stops.map((p, i) =>
                      i === index ? { ...p, color: e.target.value } : p,
                    ),
                  })
                }
              />
              <input
                aria-label={`Gradient stop ${index + 1} position`}
                type="number"
                step=".01"
                min={index === 0 ? 0 : stops[index - 1].at + 0.01}
                max={
                  index === stops.length - 1 ? 1 : stops[index + 1].at - 0.01
                }
                value={stop.at}
                onChange={(e) => {
                  const at = Number(e.target.value);
                  if (at >= 0 && at <= 1)
                    replace({
                      ...v,
                      stops: stops.map((p, i) =>
                        i === index ? { ...p, at } : p,
                      ),
                    });
                }}
              />
              <button
                aria-label={`Remove gradient stop ${index + 1}`}
                disabled={stops.length <= 2}
                onClick={() =>
                  replace({ ...v, stops: stops.filter((_, i) => i !== index) })
                }
              >
                −
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              const stops = v.stops || [
                { at: 0, color: "#13213c" },
                { at: 1, color: "#f0d4a5" },
              ];
              if (stops.length < 16) {
                const gap = stops
                  .slice(1)
                  .map((p: any, i: number) => ({ i, gap: p.at - stops[i].at }))
                  .sort((a: any, b: any) => b.gap - a.gap)[0].i;
                replace({
                  ...v,
                  stops: [
                    ...stops.slice(0, gap + 1),
                    {
                      at: (stops[gap].at + stops[gap + 1].at) / 2,
                      color: "#a1b9b6",
                    },
                    ...stops.slice(gap + 1),
                  ],
                });
              }
            }}
          >
            Add colour stop
          </button>
        </div>
      )}
      {group === "lights" && v.enabled && (
        <>
          <p className="fine-print">
            Click the artwork to add a light. Drag a light to move it.
          </p>
          <div className="light-list">
            <span>{v.items.length} / 4 lights</span>
            {v.items.map((_: any, i: number) => (
              <button
                key={i}
                className={i === activeLight ? "active" : ""}
                onClick={() => setActiveLight(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {v.items[activeLight] && (
            <>
              {[
                range("radius", "Light radius", 0.3, 0.05, 1, 0.01),
                range("intensity", "Light intensity", 0.8, 0, 1, 0.01),
                color("color", "Light colour"),
              ].map((c) =>
                field(c, v.items[activeLight][c.key], (value) => {
                  void s.send([
                    {
                      type: "edit-light",
                      nodeId: node.id,
                      index: activeLight,
                      patch: { [c.key]: value },
                    },
                  ]);
                }),
              )}
              <button
                className="soft-button"
                onClick={() =>
                  replace({
                    ...v,
                    items: v.items.filter(
                      (_: any, i: number) => i !== activeLight,
                    ),
                  })
                }
              >
                Delete selected light
              </button>
            </>
          )}
        </>
      )}
      {group === "mask" && v.enabled && (
        <>
          <p className="fine-print">
            Draw directly on the artwork to choose where the treatment appears.
          </p>
          <p className="fine-print">
            <span>{v.shapes.length} mask shapes</span> ·{" "}
            <span>{v.strokes.length} brush strokes</span>
          </p>
          <button
            className="soft-button"
            onClick={() => replace({ ...v, shapes: [], strokes: [] })}
          >
            Clear Mask
          </button>
        </>
      )}
      {group === "depth" && (
        <p className="fine-print">
          {v.assetId
            ? "A saved AI depth map is connected."
            : "Estimate depth locally before enabling the effect."}
        </p>
      )}
      {(group === "levels" || group === "curves") && (
        <>
          {field(
            toggle(
              "enabled",
              group === "levels" ? "Enable Levels" : "Enable Curves",
            ),
            v.enabled,
          )}
          <div className="channel-tabs" role="group" aria-label="Channel">
            {(["rgb", "r", "g", "b"] as const).map((c) => (
              <button
                className={c === channel ? "active" : ""}
                onClick={() => setChannel(c)}
                key={c}
              >
                {c.toUpperCase()}
              </button>
            ))}
          </div>
          {group === "levels" ? (
            (() => {
              const level = levelChannelSchema.parse(v.channels[channel] || {});
              return [
                range("inputBlack", "Input black point", 0, 0, 254),
                range("gamma", "Midtone gamma", 1, 0.1, 10, 0.01),
                range("inputWhite", "Input white point", 255, 1, 255),
                range("outputBlack", "Output black point", 0, 0, 255),
                range("outputWhite", "Output white point", 255, 0, 255),
              ].map((c) =>
                field(c, level[c.key as keyof typeof level], (value) => {
                  const next = { ...level, [c.key]: value };
                  if (next.inputBlack < next.inputWhite)
                    replace({
                      ...v,
                      enabled: true,
                      channels: { ...v.channels, [channel]: next },
                    });
                }),
              );
            })()
          ) : (
            <>
              <svg
                className="curve-editor"
                viewBox="0 0 100 100"
                aria-label="Edit tone curve"
                role="img"
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect(),
                    point = {
                      x:
                        Math.round(((e.clientX - box.left) / box.width) * 100) /
                        100,
                      y:
                        Math.round(
                          (1 - (e.clientY - box.top) / box.height) * 100,
                        ) / 100,
                    },
                    points = v.channels[channel] || [
                      { x: 0, y: 0 },
                      { x: 1, y: 1 },
                    ];
                  if (point.x > 0.01 && point.x < 0.99 && points.length < 32) {
                    const next = [
                      ...points.filter(
                        (p: any) => Math.abs(p.x - point.x) > 0.02,
                      ),
                      point,
                    ].sort((a: any, b: any) => a.x - b.x);
                    replace({
                      ...v,
                      enabled: true,
                      channels: { ...v.channels, [channel]: next },
                    });
                  }
                }}
              >
                <path
                  d="M 0 0 H 100 V 100 H 0 Z M 25 0 V 100 M 50 0 V 100 M 75 0 V 100 M 0 25 H 100 M 0 50 H 100 M 0 75 H 100"
                  fill="none"
                  stroke="#292929"
                  strokeWidth=".5"
                />
                <polyline
                  points={(
                    v.channels[channel] || [
                      { x: 0, y: 0 },
                      { x: 1, y: 1 },
                    ]
                  )
                    .map((p: any) => `${p.x * 100},${(1 - p.y) * 100}`)
                    .join(" ")}
                  fill="none"
                  stroke="#d7e4d6"
                  strokeWidth="1"
                />
                {(v.channels[channel] || []).map((p: any, i: number) => (
                  <circle
                    key={i}
                    cx={p.x * 100}
                    cy={(1 - p.y) * 100}
                    r="1.6"
                    fill="#fff"
                  />
                ))}
              </svg>
              <p className="fine-print">
                Click to add a point. The curve is saved for this channel.
              </p>
            </>
          )}
          <button
            className="reset-link"
            onClick={() =>
              replace({
                ...v,
                channels: {
                  ...v.channels,
                  [channel]:
                    group === "levels"
                      ? levelChannelSchema.parse({})
                      : [
                          { x: 0, y: 0 },
                          { x: 1, y: 1 },
                        ],
                },
              })
            }
          >
            Reset channel
          </button>
        </>
      )}
    </section>
  );
}
