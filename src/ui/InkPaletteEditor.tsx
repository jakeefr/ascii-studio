import type { GraphNode } from "../shared/model.js";
import type { StudioState } from "./state.js";
export function InkPaletteEditor({
  s,
  node,
  values,
}: {
  s: StudioState;
  node: GraphNode;
  values: Record<string, string | number | boolean>;
}) {
  const id = node.mode!,
    active =
      id === "datamosh" ||
      (id === "crosshatch" && values.hatchPalette === "custom") ||
      (id === "schematic" && values.schematicPalette === "custom") ||
      (id === "neongrid" && values.gridPalette === "custom") ||
      (id === "molten" && values.moltenPalette === "custom");
  if (!active) return null;
  const defaults: Record<string, string[]> = {
      datamosh: [String(values.inkA), String(values.inkB)],
      crosshatch: [String(values.hatchPaper), String(values.hatchInk)],
      schematic: ["#08111c", String(values.schematicInk)],
      neongrid: ["#020608", "#72f8dc"],
      molten: [String(values.moltenTint), String(values.moltenTint)],
    },
    colors = node.processing?.palette?.colors || defaults[id];
  const update = (colors: string[]) =>
    void s.send([
      {
        type: "set-processing",
        nodeId: node.id,
        settings: { palette: { colors } },
      },
    ]);
  return (
    <section className="ink-palette-editor" aria-label="Custom ink palette">
      <h3>/ Custom inks</h3>
      {colors.map((color, i) => (
        <div key={i}>
          <input
            type="color"
            aria-label={`Ink ${i + 1} colour`}
            value={color}
            onChange={(e) =>
              update(colors.map((c, j) => (j === i ? e.target.value : c)))
            }
          />
          <span>{color.toUpperCase()}</span>
          <button
            aria-label={`Remove ink ${i + 1}`}
            disabled={colors.length <= 2}
            onClick={() => update(colors.filter((_, j) => j !== i))}
          >
            −
          </button>
        </div>
      ))}
      <button
        disabled={colors.length >= 16}
        onClick={() =>
          update([...colors.slice(0, -1), "#e09a72", colors.at(-1)!])
        }
      >
        Add an ink
      </button>
    </section>
  );
}
