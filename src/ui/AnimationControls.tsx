import { useState } from "react";
import { Waves, Orbit, CloudRain, AudioLines, Plus, Film } from "lucide-react";
import { Control } from "./Control.js";
import type { StudioState } from "./state.js";
import { api } from "./api.js";
import { connectedNodes } from "../shared/source.js";
import { glyphStyles, type Project } from "../shared/model.js";

const patterns = [
  [
    "aurora",
    "Aurora",
    AudioLines,
    "Soft curtains of light drift across the grid.",
  ],
  ["wave", "Wave", Waves, "Bands of characters move in a rolling wave."],
  ["ripple", "Ripple", Orbit, "Concentric rings spread from the center."],
  [
    "rain",
    "Rain",
    CloudRain,
    "Columns fall at different speeds with fading trails.",
  ],
] as const;

export function AnimationControls({
  s,
  onExport,
}: {
  s: StudioState;
  onExport: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const project = s.project!,
    a = project.animation;
  const glyphs = connectedNodes(project).some(
    (n) => n.type === "style" && n.enabled && glyphStyles.includes(n.mode!),
  );
  const pattern = glyphs ? (a.pattern ?? "pulse") : "pulse";
  const loop = pattern !== "pulse";
  const update = (animation: Partial<Project["animation"]>) =>
    void s.send([{ type: "set-animation", animation }]);
  const start = async () => {
    setCreating(true);
    try {
      const p = await api<Project>("/projects", {
        background: loop ? pattern : "aurora",
      });
      s.accept(p, true);
      s.setPropertyGroup("motion");
    } catch (e) {
      s.notice((e as Error).message);
    } finally {
      setCreating(false);
    }
  };
  return (
    <>
      <div className="selected-look loop-intro">
        <small>Motion studio</small>
        <h2>ASCII loops</h2>
        <p>
          {glyphs
            ? "Choose a pattern, then press Play on the canvas."
            : "Choose a character style to animate this image, or start with a gradient."}
        </p>
        <button className="soft-button" disabled={creating} onClick={start}>
          <Plus size={14} />
          New ASCII background
        </button>
        <p>Starts a separate 1280 × 720 project. No upload needed.</p>
      </div>
      {glyphs && (
        <>
          <div
            className="loop-patterns"
            role="group"
            aria-label="ASCII motion patterns"
          >
            {patterns.map(([id, name, Icon]) => (
              <button
                key={id}
                aria-pressed={pattern === id}
                onClick={() => update({ enabled: true, pattern: id })}
              >
                <Icon size={16} />
                {name}
              </button>
            ))}
            <button
              aria-pressed={!loop}
              onClick={() => update({ enabled: true, pattern: "pulse" })}
            >
              Brightness pulse
            </button>
          </div>
          <p className="fine-print">
            {patterns.find(([id]) => pattern === id)?.[3] ??
              "Pulse brightness across the whole style."}
          </p>
        </>
      )}
      <Control
        control={{
          key: "enabled",
          type: "toggle",
          label: "Animate look",
          default: false,
        }}
        value={a.enabled}
        onChange={(v) => update({ enabled: !!v })}
      />
      {a.enabled && (
        <button className="soft-button loop-export" onClick={onExport}>
          <Film size={14} />
          Export animation
        </button>
      )}
      {loop && (
        <Control
          control={{
            key: "reverse",
            type: "toggle",
            label: "Reverse direction",
            default: false,
          }}
          value={a.reverse ?? false}
          onChange={(v) => update({ reverse: !!v })}
        />
      )}
      {[
        ...(loop
          ? [
              {
                key: "cycles",
                label: "Cycles per loop",
                min: 1,
                max: 8,
                default: 1,
              },
              {
                key: "density",
                label: "Pattern density",
                min: 1,
                max: 12,
                default: 4,
              },
            ]
          : [
              {
                key: "speed",
                label: "Speed",
                min: 0,
                max: 5,
                step: 0.1,
                default: 1,
              },
            ]),
        { key: "amount", label: "Intensity", min: 0, max: 100, default: 30 },
        {
          key: "duration",
          label: "Loop length · seconds",
          min: 1,
          max: 30,
          default: 5,
        },
        {
          key: "fps",
          label: "Animation frame rate",
          min: 1,
          max: 60,
          default: 24,
        },
      ].map((c) => (
        <Control
          key={c.key}
          control={{ type: "range", step: 1, ...c }}
          value={a[c.key as keyof typeof a] ?? c.default}
          onChange={(v) => update({ [c.key]: v })}
        />
      ))}
      <p className="fine-print">
        MP4 and GIF use the project timing for stills. A video source sets the
        clip length and frame rate.
      </p>
    </>
  );
}
