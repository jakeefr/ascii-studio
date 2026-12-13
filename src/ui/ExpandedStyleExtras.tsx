import type { GraphNode } from "../shared/model.js";
import { styleById, validateParams } from "../shared/catalog.js";
import type { StudioState } from "./state.js";
import { FontPicker } from "./FontPicker.js";
import { InkPaletteEditor } from "./InkPaletteEditor.js";
import { MOTION_PATH_PRESETS } from "../shared/motion-path.js";
type Stop = { at: number; color: string };
export function GradientStops({
  stops,
  onChange,
}: {
  stops: Stop[];
  onChange: (stops: Stop[]) => void;
}) {
  return (
    <div className="gradient-stops" aria-label="Custom gradient stops">
      {stops.map((stop, index) => (
        <div key={index}>
          <input
            aria-label={`Gradient stop ${index + 1} colour`}
            type="color"
            value={stop.color}
            onChange={(e) =>
              onChange(
                stops.map((s, i) =>
                  i === index ? { ...s, color: e.target.value } : s,
                ),
              )
            }
          />
          <input
            aria-label={`Gradient stop ${index + 1} position`}
            type="range"
            step=".01"
            min={index ? stops[index - 1].at + 0.01 : 0}
            max={index === stops.length - 1 ? 1 : stops[index + 1].at - 0.01}
            value={stop.at}
            onChange={(e) =>
              onChange(
                stops.map((s, i) =>
                  i === index ? { ...s, at: Number(e.target.value) } : s,
                ),
              )
            }
          />
          <button
            aria-label={`Remove gradient stop ${index + 1}`}
            disabled={stops.length <= 2}
            onClick={() => onChange(stops.filter((_, i) => i !== index))}
          >
            −
          </button>
        </div>
      ))}
      <button
        disabled={stops.length >= 16}
        onClick={() => {
          const gaps = stops
              .slice(1)
              .map((s, i) => ({ i, gap: s.at - stops[i].at }))
              .sort((a, b) => b.gap - a.gap),
            i = gaps[0].i;
          onChange([
            ...stops.slice(0, i + 1),
            { at: (stops[i].at + stops[i + 1].at) / 2, color: "#a1b9b6" },
            ...stops.slice(i + 1),
          ]);
        }}
      >
        Add colour stop
      </button>
    </div>
  );
}
export function ExpandedStyleExtras({
  s,
  node,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  if (node.type !== "style") return null;
  const d = styleById(node.mode!),
    values = validateParams(d, node.params);
  if (d.versioned && values.renderVersion !== "reference") return null;
  return (
    <>
      <InkPaletteEditor s={s} node={node} values={values} />
      {node.mode === "motionblur" && (
        <div className="motion-path-actions">
          <p className="fine-print">
            Draw a blur path directly on the artwork.
          </p>
          {Object.entries(MOTION_PATH_PRESETS).map(([name, points]) => (
            <button
              key={name}
              onClick={() =>
                void s.send([
                  {
                    type: "set-processing",
                    nodeId: node.id,
                    settings: { motionPath: { points } },
                  },
                ])
              }
            >
              {name}
            </button>
          ))}
          <button
            onClick={() =>
              void s.send([
                {
                  type: "set-processing",
                  nodeId: node.id,
                  settings: { motionPath: { points: [] } },
                },
              ])
            }
          >
            Clear path
          </button>
        </div>
      )}
      {node.mode === "keycap" && values.kcFont === "__upload" && (
        <FontPicker
          s={s}
          label="Uploaded keycap font"
          value={String(values.kcCustomFont || "none")}
          onChange={(family) =>
            void s.send([
              {
                type: "set-param",
                nodeId: node.id,
                key: "kcCustomFont",
                value: family,
              },
            ])
          }
        />
      )}
      {!!d.presets?.length && (
        <div
          className="color-presets style-presets"
          aria-label={`${d.name} presets`}
        >
          {d.presets.map((preset) => (
            <button
              key={preset.name}
              onClick={() =>
                void s.send(
                  Object.entries(preset.params).map(([key, value]) => ({
                    type: "set-param" as const,
                    nodeId: node.id,
                    key,
                    value,
                  })),
                )
              }
            >
              {preset.name}
            </button>
          ))}
        </div>
      )}
      {node.mode === "gradient" && values.gmPalette === "custom" && (
        <GradientStops
          stops={
            node.processing?.color?.stops || [
              { at: 0, color: "#13213c" },
              { at: 1, color: "#f0d4a5" },
            ]
          }
          onChange={(stops) =>
            void s.send([
              {
                type: "set-processing",
                nodeId: node.id,
                settings: {
                  color: { ...node.processing?.color, gradient: "none", stops },
                },
              },
            ])
          }
        />
      )}
    </>
  );
}
