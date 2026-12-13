import { useState } from "react";
import {
  SlidersHorizontal,
  Layers2,
  Play,
  Type,
  Crop,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  PanelRightClose,
  RotateCw,
  Sun,
  Palette,
  BoxSelect,
  Layers3,
} from "lucide-react";
import { Control } from "./Control.js";
import { DraftText } from "./DraftText.js";
import type { StudioState } from "./state.js";
import type { GraphNode } from "../shared/model.js";
import { baseCrop, BLEND_MODES } from "../shared/model.js";
import { ShapeControls } from "./ShapeControls.js";
import { RichTextControls } from "./RichTextControls.js";
import { ExpandedStyleExtras } from "./ExpandedStyleExtras.js";
import type { Control as ControlDefinition } from "../shared/catalog.js";
import { validateParams, controlIsVisible } from "../shared/catalog.js";
import { ProcessingPanel } from "./ProcessingPanel.js";
import { outputSettings } from "../shared/output.js";
import { STILL_MAX_EDGE } from "../shared/limits.js";
export function Inspector({
  s,
  selected,
  onAddEffect,
  onSelect,
  onReorder,
  onCollapse,
}: {
  s: StudioState;
  selected: GraphNode;
  onAddEffect: (id: string) => void;
  onSelect: (id: string) => void;
  onCollapse: () => void;
  onReorder: (id: string, d: number) => void;
}) {
  const tab = s.propertyGroup,
    setTab = s.setPropertyGroup;
  const p = s.project!,
    definition =
      selected.type === "effect"
        ? s.catalog.effects.find((d) => d.id === selected.mode)
        : s.catalog.styles.find((d) => d.id === selected.mode);
  const effects = p.nodes.filter((n) => n.type === "effect");
  const textSettings =
    selected.type === "text" ? selected.text || p.text : p.text;
  const setText = (text: Partial<typeof p.text>) =>
    void s.send([
      selected.type === "text"
        ? { type: "set-node-text", nodeId: selected.id, text }
        : { type: "set-text", text },
    ]);
  const native = outputSettings(p);
  const processingNode =
    selected.type === "style" && !selected.enabled
      ? p.nodes.find((n) => n.id === p.outputId) || selected
      : selected;
  const values = definition
    ? validateParams(definition, selected.params)
    : selected.params;
  const field = (
    c: ControlDefinition,
    value: any,
    onChange: (v: any) => void,
  ) => (
    <Control
      key={c.key}
      control={c}
      value={value ?? c.default}
      onChange={onChange}
    />
  );
  const tabs = [
    ["settings", "Style settings", SlidersHorizontal],
    ["depth", "Depth", Layers3],
    ["lights", "Lights", Sun],
    ["color", "Color", Palette],
    ["mask", "Mask", BoxSelect],
    ["effects", "Effect stack", Layers2],
    ["motion", "Animation", Play],
    ["text", "Text overlay", Type],
    ["frame", "Canvas and crop", Crop],
  ] as const;
  return (
    <aside className="inspector">
      <nav className="inspector-nav" aria-label="Property sections">
        {tabs.map(([id, name, Icon]) => (
          <button
            title={name}
            aria-label={name}
            aria-pressed={tab === id}
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
          </button>
        ))}
      </nav>
      <div className="inspector-content">
        <div className="inspector-heading">
          <span>{tabs.find((t) => t[0] === tab)?.[1]}</span>
          <button
            className="icon-button"
            onClick={onCollapse}
            aria-label="Collapse properties"
            title="Collapse properties"
          >
            <PanelRightClose size={16} />
          </button>
        </div>
        {["depth", "lights", "color", "mask"].includes(tab) && (
          <ProcessingPanel
            s={s}
            node={processingNode}
            group={tab as "depth" | "lights" | "color" | "mask"}
          />
        )}
        {tab === "settings" && (
          <>
            <div className="selected-look">
              <small>
                {selected.type === "effect"
                  ? "Post effect"
                  : selected.type === "source"
                    ? "Source"
                    : selected.type === "output"
                      ? "Final canvas"
                      : selected.type === "blend"
                        ? "Composite"
                        : ["color", "blur", "shape"].includes(selected.type)
                          ? "Flow processor"
                          : "Render style"}
              </small>
              <h2 data-testid="selected-style">
                {(selected.type === "style" && !selected.enabled
                  ? "Original image"
                  : definition?.name) ||
                  selected.type.charAt(0).toUpperCase() +
                    selected.type.slice(1)}
              </h2>
              <p>
                {definition?.description ||
                  (selected.type === "source"
                    ? "Your original media, retained on this device."
                    : selected.type === "blend"
                      ? "Combine two connected inputs. Each port takes one frame."
                      : selected.type === "color"
                        ? "Adjust the connected frame’s colour."
                        : selected.type === "blur"
                          ? "Soften or distort the connected frame."
                          : selected.type === "shape"
                            ? "Draw on a transparent canvas or over an optional connected background."
                            : "Select a style or effect node to adjust its look.")}
              </p>
            </div>
            {definition && (
              <div className="control-group">
                {definition.versioned && values.renderVersion === "legacy" && (
                  <div className="legacy-treatment">
                    <p className="fine-print">
                      This saved look uses the original treatment.
                    </p>
                    <button
                      className="soft-button"
                      onClick={() =>
                        s.send([
                          {
                            type: "set-param",
                            nodeId: selected.id,
                            key: "renderVersion",
                            value: "reference",
                          },
                        ])
                      }
                    >
                      Use expanded treatment
                    </button>
                  </div>
                )}
                {selected.type === "style" && (
                  <ProcessingPanel
                    s={s}
                    node={processingNode}
                    group="backdrop"
                  />
                )}
                <ExpandedStyleExtras s={s} node={selected} />
                {definition.controls
                  .filter(
                    (c) =>
                      (selected.enabled || selected.type !== "style") &&
                      controlIsVisible(c, values),
                  )
                  .map((c) =>
                    field(
                      c,
                      values[c.key],
                      (v) =>
                        void s.send([
                          {
                            type: "set-param",
                            nodeId: selected.id,
                            key: c.key,
                            value: v,
                          },
                        ]),
                    ),
                  )}
                <button
                  className="reset-link"
                  onClick={() =>
                    s.send(
                      values.renderVersion === "reference"
                        ? [
                            {
                              type: "set-style",
                              nodeId: selected.id,
                              mode: definition.id,
                            },
                          ]
                        : definition.controls
                            .filter(
                              (c) =>
                                !c.hidden &&
                                (!c.version ||
                                  c.version === values.renderVersion),
                            )
                            .map((c) => ({
                              type: "set-param",
                              nodeId: selected.id,
                              key: c.key,
                              value: c.default,
                            })),
                    )
                  }
                >
                  Reset this look
                </button>
                {selected.type === "style" && (
                  <>
                    <ProcessingPanel
                      s={s}
                      node={processingNode}
                      group="intensity"
                    />
                    <ProcessingPanel s={s} node={processingNode} group="blur" />
                  </>
                )}
                {selected.type === "effect" &&
                  ["levels", "curves"].includes(selected.mode!) && (
                    <ProcessingPanel
                      s={s}
                      node={selected}
                      group={selected.mode as "levels" | "curves"}
                    />
                  )}
                {selected.type === "style" &&
                  ["specimen", "forensics", "smudge"].includes(
                    selected.mode!,
                  ) && (
                    <>
                      <p className="fine-print">
                        {selected.mode === "smudge"
                          ? "Drag across the artwork to smudge the original pixels."
                          : "Enable manual mode, then draw regions on the artwork."}
                      </p>
                      <button
                        className="soft-button"
                        onClick={() =>
                          s.send([
                            {
                              type: "set-manual",
                              nodeId: selected.id,
                              manual: { regions: [], strokes: [] },
                            },
                          ])
                        }
                      >
                        Clear manual marks
                      </button>
                    </>
                  )}
              </div>
            )}
            {selected.type === "color" && (
              <ProcessingPanel s={s} node={selected} group="color" />
            )}
            {selected.type === "blur" && (
              <ProcessingPanel s={s} node={selected} group="blur" />
            )}
            {selected.type === "shape" && (
              <ShapeControls s={s} node={selected} />
            )}
            {selected.type === "blend" && (
              <>
                <label className="field">
                  Blend mode
                  <select
                    aria-label="Blend mode"
                    value={selected.mode || "over"}
                    onChange={(e) =>
                      s.send([
                        {
                          type: "set-blend",
                          nodeId: selected.id,
                          mode: e.target.value,
                        },
                      ])
                    }
                  >
                    {BLEND_MODES.map((mode) => (
                      <option key={mode}>{mode}</option>
                    ))}
                  </select>
                </label>
                {field(
                  {
                    key: "opacity",
                    label: "Opacity",
                    type: "range",
                    min: 0,
                    max: 100,
                    default: 100,
                  },
                  selected.params.opacity ?? 100,
                  (v) =>
                    void s.send([
                      {
                        type: "set-param",
                        nodeId: selected.id,
                        key: "opacity",
                        value: v,
                      },
                    ]),
                )}
              </>
            )}
            {selected.type === "source" && (
              <div className="source-info">
                <label className="field">
                  Source media
                  <select
                    aria-label="Source media"
                    value={selected.assetId || ""}
                    onChange={(e) =>
                      s.send([
                        {
                          type: "set-source",
                          nodeId: selected.id,
                          assetId: e.target.value,
                        },
                      ])
                    }
                  >
                    <option value="" disabled>
                      Choose retained media
                    </option>
                    {s.assets
                      .filter((a) => a.role === "source")
                      .map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </label>
                {s.assets
                  .filter((a) => a.id === selected.assetId)
                  .map((a) => (
                    <div key={a.id}>
                      <img alt={a.name} src={`/api/assets/${a.id}/thumbnail`} />
                      <strong>{a.name}</strong>
                      <small>
                        {a.width} × {a.height} · {a.kind}
                      </small>
                      <span className="retained">
                        <span className="tiny-dot" />
                        Original retained
                      </span>
                    </div>
                  ))}
                {selected.mode === "gradient" &&
                  ["color1", "color2"].map((key, i) =>
                    field(
                      {
                        key,
                        label: i ? "Second colour" : "First colour",
                        type: "color",
                        default: i ? "#134547" : "#e5d1a2",
                      },
                      selected.params[key],
                      (v) =>
                        void s.send([
                          {
                            type: "set-param",
                            nodeId: selected.id,
                            key,
                            value: v,
                          },
                        ]),
                    ),
                  )}
              </div>
            )}
            {selected.type === "output" && (
              <>
                <button
                  className="soft-button"
                  disabled={p.outputId === selected.id}
                  onClick={() =>
                    s.send([{ type: "set-output", nodeId: selected.id }])
                  }
                >
                  {p.outputId === selected.id
                    ? "Active output"
                    : "Use this output"}
                </button>
                <button className="soft-button" onClick={() => setTab("frame")}>
                  Canvas dimensions <ArrowUp size={13} />
                </button>
              </>
            )}
            {!["source", "output"].includes(selected.type) && (
              <label className="toggle-line bottom-toggle">
                <span>Enabled</span>
                <input
                  type="checkbox"
                  checked={selected.enabled}
                  onChange={(e) =>
                    s.send([
                      {
                        type: "set-enabled",
                        nodeId: selected.id,
                        enabled: e.target.checked,
                      },
                    ])
                  }
                />
                <span className="toggle-visual" />
              </label>
            )}
          </>
        )}
        {tab === "effects" && (
          <>
            <div className="selected-look">
              <h2>One more layer.</h2>
              <p>Stack finishing touches in the order they should render.</p>
            </div>
            <div className="effect-stack">
              {effects.map((n) => (
                <div
                  key={n.id}
                  className={
                    "stack-row " + (n.id === selected.id ? "selected" : "")
                  }
                >
                  <input
                    aria-label={`Enable ${n.mode}`}
                    type="checkbox"
                    checked={n.enabled}
                    onChange={(e) =>
                      s.send([
                        {
                          type: "set-enabled",
                          nodeId: n.id,
                          enabled: e.target.checked,
                        },
                      ])
                    }
                  />
                  <button
                    onClick={() => {
                      onSelect(n.id);
                      setTab("settings");
                    }}
                  >
                    {s.catalog.effects.find((d) => d.id === n.mode)?.name}
                  </button>
                  <button
                    aria-label="Move effect up"
                    title="Move effect up"
                    onClick={() => onReorder(n.id, -1)}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    aria-label="Move effect down"
                    title="Move effect down"
                    onClick={() => onReorder(n.id, 1)}
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    aria-label="Remove effect"
                    onClick={() => {
                      const incoming = p.edges.filter((e) => e.target === n.id),
                        outgoing = p.edges.filter((e) => e.source === n.id);
                      s.send([
                        { type: "remove-node", nodeId: n.id },
                        ...(incoming.length === 1
                          ? outgoing.map((e) => ({
                              type: "connect",
                              source: incoming[0].source,
                              target: e.target,
                              port: e.port,
                            }))
                          : []),
                      ]);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
            <label className="field add-effect">
              <span>Add a finishing touch</span>
              <select
                aria-label="Add effect"
                value=""
                onChange={(e) => {
                  if (e.target.value) onAddEffect(e.target.value);
                }}
              >
                <option value="">Choose an effect…</option>
                {s.catalog.effects.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="fine-print">
              Use Flow to branch, blend and connect effects freely.
            </p>
          </>
        )}
        {tab === "motion" && (
          <>
            <ProcessingPanel s={s} node={processingNode} group="motion" />
            <div className="selected-look">
              <h2>A little movement.</h2>
              <p>Animate the treatment while keeping the original picture.</p>
            </div>
            <label className="toggle-line">
              <span>Animate look</span>
              <input
                type="checkbox"
                checked={p.animation.enabled}
                onChange={(e) =>
                  s.send([
                    {
                      type: "set-animation",
                      animation: { enabled: e.target.checked },
                    },
                  ])
                }
              />
              <span className="toggle-visual" />
            </label>
            {[
              {
                key: "speed",
                label: "Speed",
                type: "range",
                min: 0,
                max: 5,
                step: 0.1,
                default: 1,
              },
              {
                key: "amount",
                label: "Intensity",
                type: "range",
                min: 0,
                max: 100,
                default: 30,
              },
              {
                key: "duration",
                label: "Loop length · seconds",
                type: "range",
                min: 1,
                max: 30,
                default: 5,
              },
              {
                key: "fps",
                label: "Animation frame rate",
                type: "range",
                min: 1,
                max: 60,
                default: 24,
              },
            ].map((c) =>
              field(
                c as ControlDefinition,
                p.animation[c.key as keyof typeof p.animation],
                (v) =>
                  void s.send([
                    { type: "set-animation", animation: { [c.key]: v } },
                  ]),
              ),
            )}
            {s.assets.some(
              (a) =>
                a.kind === "video" && p.nodes.some((n) => n.assetId === a.id),
            ) && (
              <label className="field">
                Primary video
                <select
                  aria-label="Primary video"
                  value={p.primaryVideoId}
                  onChange={(e) =>
                    s.send([
                      { type: "set-primary-video", assetId: e.target.value },
                    ])
                  }
                >
                  {s.assets
                    .filter(
                      (a) =>
                        a.kind === "video" &&
                        p.nodes.some((n) => n.assetId === a.id),
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
                <small>
                  Sets output duration and audio. Secondary clips start at zero
                  and hold their final frame.
                </small>
              </label>
            )}
          </>
        )}
        {tab === "text" && (
          <>
            <div className="selected-look">
              <h2>Say something.</h2>
              <p>Text stays crisp above the finished image.</p>
            </div>
            <label className="toggle-line">
              <span>Show text</span>
              <input
                type="checkbox"
                checked={textSettings.enabled}
                onChange={(e) => setText({ enabled: e.target.checked })}
              />
              <span className="toggle-visual" />
            </label>
            <label className="field">
              Your words
              <DraftText
                key={
                  p.id +
                  ":" +
                  (selected.type === "text" ? selected.id : "overlay")
                }
                value={textSettings.content}
                onCommit={(content) => setText({ content })}
              />
            </label>
            <RichTextControls s={s} node={selected} />
            {[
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
                textSettings[c.key as keyof typeof textSettings],
                (v) => setText({ [c.key]: v }),
              ),
            )}
          </>
        )}
        {tab === "frame" && (
          <>
            <div className="selected-look">
              <h2>Make room.</h2>
              <p>Canvas size is independent of the zoom.</p>
            </div>
            <div className="dimension-fields">
              {(["width", "height"] as const).map((key) => (
                <label key={key}>
                  {key === "width" ? "Width" : "Height"}
                  <input
                    aria-label={"Canvas " + key}
                    type="number"
                    min={16}
                    max={STILL_MAX_EDGE}
                    value={native[key]}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (value >= 16 && value <= STILL_MAX_EDGE)
                        s.send([{ type: "set-output", [key]: value }]);
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="aspect-presets">
              {[
                [1, 1],
                [4, 5],
                [16, 9],
                [9, 16],
              ].map(([w, h]) => (
                <button
                  key={w + ":" + h}
                  onClick={() => {
                    const width = Math.min(
                      native.width,
                      Math.floor((STILL_MAX_EDGE * w) / h),
                    );
                    s.send([
                      {
                        type: "set-output",
                        width,
                        height: Math.round((width * h) / w),
                      },
                    ]);
                  }}
                >
                  {w}:{h}
                </button>
              ))}
            </div>
            <h3 className="property-section">Crop</h3>
            <div className="dimension-fields">
              {(["x", "y", "w", "h"] as const).map((key, i) => (
                <label key={key}>
                  {["Left %", "Top %", "Width %", "Height %"][i]}
                  <input
                    type="number"
                    aria-label={"Crop " + key}
                    min={key === "w" || key === "h" ? 1 : 0}
                    max={100}
                    value={Math.round(p.crop[key] * 100)}
                    onChange={(e) => {
                      const crop = {
                        ...p.crop,
                        [key]: Number(e.target.value) / 100,
                      };
                      if (
                        crop.w > 0 &&
                        crop.h > 0 &&
                        crop.x >= 0 &&
                        crop.y >= 0 &&
                        crop.x + crop.w <= 1 &&
                        crop.y + crop.h <= 1
                      )
                        s.send([{ type: "set-crop", crop }]);
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="row-actions">
              <button
                onClick={() =>
                  s.send([
                    {
                      type: "set-crop",
                      crop: {
                        ...p.crop,
                        rotation: ((p.crop.rotation + 90) % 360) as
                          0 | 90 | 180 | 270,
                      },
                    },
                  ])
                }
              >
                <RotateCw size={13} />
                Rotate
              </button>
              <button
                onClick={() => s.send([{ type: "set-crop", crop: baseCrop }])}
              >
                Reset crop
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
