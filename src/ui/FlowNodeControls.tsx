import { useEffect, useRef, useState } from "react";
import type { GraphNode } from "../shared/model.js";
import type { StudioState } from "./state.js";
import {
  validateParams,
  controlIsVisible,
  type Control as ControlDefinition,
} from "../shared/catalog.js";
import { outputSettings } from "../shared/output.js";
import { Control } from "./Control.js";
import { DraftText } from "./DraftText.js";
import { ProcessingPanel } from "./ProcessingPanel.js";
import { ShapeControls } from "./ShapeControls.js";
import { RichTextControls } from "./RichTextControls.js";
import { ExpandedStyleExtras } from "./ExpandedStyleExtras.js";
import { BLEND_MODES } from "../shared/model.js";
import { STILL_MAX_EDGE } from "../shared/limits.js";
function Dimension({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value)),
    editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(String(value));
  }, [value]);
  return (
    <label>
      {label}
      <input
        type="number"
        aria-label={label}
        min={16}
        max={STILL_MAX_EDGE}
        value={draft}
        onFocus={() => {
          editing.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(event) => {
          editing.current = false;
          const n = Number(event.currentTarget.value);
          if (Number.isInteger(n) && n >= 16 && n <= STILL_MAX_EDGE)
            onCommit(n);
          else setDraft(String(value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
export function FlowNodeControls({
  s,
  node: n,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  const [tab, setTab] = useState("settings"),
    p = s.project!;
  const d = (n.type === "effect" ? s.catalog.effects : s.catalog.styles).find(
      (d) => d.id === n.mode,
    ),
    values = d ? validateParams(d, n.params) : n.params;
  const setParam = (key: string, value: string | number | boolean) =>
    void s.send([{ type: "set-param", nodeId: n.id, key, value }]);
  const controls = d?.controls.filter((c) => controlIsVisible(c, values)) || [];
  const field = (
    c: ControlDefinition,
    value = values[c.key] ?? c.default,
    change = (v: string | number | boolean) => setParam(c.key, v),
  ) => <Control key={c.key} control={c} value={value} onChange={change} />;
  const text = n.text || p.text,
    output = outputSettings(p, n.id);
  return (
    <div
      className="flow-inline nodrag nopan nowheel"
      onKeyDown={(e) => e.stopPropagation()}
    >
      {n.type === "style" && (
        <nav className="flow-options-tabs">
          {[
            ["settings", "Characters"],
            ["depth", "Depth"],
            ["intensity", "Intensity"],
            ["motion", "Animation"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {n.type === "style" && tab !== "settings" ? (
        <ProcessingPanel
          s={s}
          node={n}
          group={tab as "depth" | "intensity" | "motion"}
        />
      ) : (
        <>
          {d && (
            <>
              {d.versioned && values.renderVersion === "legacy" && (
                <button
                  className="reset-link"
                  onClick={() => setParam("renderVersion", "reference")}
                >
                  Use expanded controls
                </button>
              )}
              <ExpandedStyleExtras s={s} node={n} />
              {controls.map((c) => field(c))}
              {n.type === "effect" &&
                ["levels", "curves"].includes(n.mode!) && (
                  <ProcessingPanel
                    s={s}
                    node={n}
                    group={n.mode as "levels" | "curves"}
                  />
                )}
            </>
          )}
          {n.type === "color" && (
            <ProcessingPanel s={s} node={n} group="color" />
          )}
          {n.type === "blur" && <ProcessingPanel s={s} node={n} group="blur" />}
          {n.type === "shape" && <ShapeControls s={s} node={n} />}
          {n.type === "source" && (
            <>
              <label className="field">
                Source media
                <select
                  aria-label={"Source for " + n.id}
                  value={n.mode === "gradient" ? "gradient" : n.assetId || ""}
                  onChange={(e) =>
                    void s.send([
                      e.target.value === "gradient"
                        ? { type: "set-source-gradient", nodeId: n.id }
                        : {
                            type: "set-source",
                            nodeId: n.id,
                            assetId: e.target.value,
                          },
                    ])
                  }
                >
                  <option value="gradient">Gradient</option>
                  {s.assets
                    .filter((a) => a.role === "source")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              {n.mode === "gradient" && (
                <>
                  {field({
                    key: "color1",
                    label: "First colour",
                    type: "color",
                    default: "#e5d1a2",
                  })}
                  {field({
                    key: "color2",
                    label: "Second colour",
                    type: "color",
                    default: "#134547",
                  })}
                  {field({
                    key: "angle",
                    label: "Gradient angle",
                    type: "range",
                    min: 0,
                    max: 360,
                    default: 45,
                  })}
                </>
              )}
            </>
          )}
          {n.type === "blend" && (
            <>
              <label className="select-line">
                Blend
                <select
                  aria-label={"Blend for " + n.id}
                  value={n.mode || "over"}
                  onChange={(e) =>
                    void s.send([
                      { type: "set-blend", nodeId: n.id, mode: e.target.value },
                    ])
                  }
                >
                  {BLEND_MODES.map((mode) => (
                    <option key={mode}>{mode}</option>
                  ))}
                </select>
              </label>
              {field({
                key: "opacity",
                label: "Blend opacity",
                type: "range",
                min: 0,
                max: 100,
                default: 100,
              })}
            </>
          )}
          {n.type === "text" && (
            <>
              <RichTextControls s={s} node={n} />
              <label className="field">
                Your words
                <DraftText
                  key={p.id + ":" + n.id}
                  value={text.content}
                  onCommit={(content) =>
                    void s.send([
                      {
                        type: "set-node-text",
                        nodeId: n.id,
                        text: { content, enabled: true },
                      },
                    ])
                  }
                />
              </label>
              {[
                {
                  key: "enabled",
                  label: "Show text",
                  type: "toggle",
                  default: true,
                },
                {
                  key: "size",
                  label: "Text size",
                  type: "range",
                  min: 1,
                  max: 40,
                  default: 6,
                },
                {
                  key: "x",
                  label: "Horizontal position",
                  type: "range",
                  min: 0,
                  max: 100,
                  default: 50,
                },
                {
                  key: "y",
                  label: "Vertical position",
                  type: "range",
                  min: 0,
                  max: 100,
                  default: 84,
                },
                {
                  key: "color",
                  label: "Text colour",
                  type: "color",
                  default: "#ffffff",
                },
                {
                  key: "align",
                  label: "Alignment",
                  type: "select",
                  options: ["left", "center", "right"],
                  default: "center",
                },
                {
                  key: "weight",
                  label: "Weight",
                  type: "select",
                  options: ["400", "600", "800"],
                  default: "600",
                },
              ].map((c) =>
                field(
                  c as ControlDefinition,
                  text[c.key as keyof typeof text] as string | number | boolean,
                  (value) =>
                    void s.send([
                      {
                        type: "set-node-text",
                        nodeId: n.id,
                        text: { [c.key]: value },
                      },
                    ]),
                ),
              )}
            </>
          )}
          {n.type === "output" && (
            <>
              <div className="dimension-fields">
                <Dimension
                  label="Output width"
                  value={output.width}
                  onCommit={(width) =>
                    void s.send([
                      {
                        type: "set-output-settings",
                        nodeId: n.id,
                        settings: { width },
                      },
                    ])
                  }
                />
                <Dimension
                  label="Output height"
                  value={output.height}
                  onCommit={(height) =>
                    void s.send([
                      {
                        type: "set-output-settings",
                        nodeId: n.id,
                        settings: { height },
                      },
                    ])
                  }
                />
              </div>
              <label className="select-line">
                Source fit
                <select
                  aria-label="Output fit"
                  value={output.fit || "contain"}
                  onChange={(e) =>
                    void s.send([
                      {
                        type: "set-output-settings",
                        nodeId: n.id,
                        settings: { fit: e.target.value },
                      },
                    ])
                  }
                >
                  <option value="contain">Fit</option>
                  <option value="cover">Fill</option>
                  <option value="stretch">Stretch</option>
                </select>
              </label>
              <button
                className="soft-button"
                disabled={p.outputId === n.id}
                onClick={() =>
                  void s.send([{ type: "set-output", nodeId: n.id }])
                }
              >
                {p.outputId === n.id ? "Active output" : "Use this output"}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
