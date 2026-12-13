import type { GraphNode, Project } from "../shared/model.js";
import type { StudioState } from "./state.js";
import { Control } from "./Control.js";
import { FontPicker } from "./FontPicker.js";
import type { Control as Definition } from "../shared/catalog.js";
export function RichTextControls({
  s,
  node,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  const text =
    node.type === "text" ? node.text || s.project!.text : s.project!.text;
  const update = (patch: Partial<Project["text"]>) =>
    void s.send([
      node.type === "text"
        ? { type: "set-node-text", nodeId: node.id, text: patch }
        : { type: "set-text", text: patch },
    ]);
  const controls: Definition[] = [
    {
      key: "font",
      label: "Typeface",
      type: "select",
      default: "Geist Sans",
      options: [
        "Geist Sans",
        "Geist Mono",
        "Arial",
        "Georgia",
        "Times New Roman",
        "Courier New",
        "Segoe UI",
      ],
    },
    { key: "italic", label: "Italic", type: "toggle", default: false },
    {
      key: "tracking",
      label: "Tracking",
      type: "range",
      default: 0,
      min: -20,
      max: 100,
    },
    {
      key: "opacity",
      label: "Text opacity",
      type: "range",
      default: 100,
      min: 0,
      max: 100,
    },
    {
      key: "lineHeight",
      label: "Line spacing",
      type: "range",
      default: 1.2,
      min: 0.5,
      max: 4,
      step: 0.1,
    },
  ];
  const shadow = text.shadow || {};
  const shadowControls: Definition[] = [
    { key: "enabled", label: "Text shadow", type: "toggle", default: true },
    { key: "color", label: "Shadow colour", type: "color", default: "#000000" },
    {
      key: "opacity",
      label: "Shadow opacity",
      type: "range",
      default: 40,
      min: 0,
      max: 100,
    },
    {
      key: "blur",
      label: "Shadow softness",
      type: "range",
      default: 0.6,
      min: 0,
      max: 20,
      step: 0.1,
    },
    {
      key: "x",
      label: "Shadow X",
      type: "range",
      default: 0,
      min: -20,
      max: 20,
      step: 0.1,
    },
    {
      key: "y",
      label: "Shadow Y",
      type: "range",
      default: 0,
      min: -20,
      max: 20,
      step: 0.1,
    },
  ];
  return (
    <>
      <FontPicker
        s={s}
        value={text.font || "Geist Sans"}
        builtins={[
          "Geist Sans",
          "Geist Mono",
          "Arial",
          "Georgia",
          "Times New Roman",
          "Courier New",
          "Segoe UI",
        ]}
        onChange={(font) => update({ font: font as any })}
      />
      {controls
        .filter((c) => c.key !== "font")
        .map((c) => (
          <Control
            key={c.key}
            control={c}
            value={(text[c.key as keyof typeof text] as any) ?? c.default}
            onChange={(value) => update({ [c.key]: value })}
          />
        ))}
      <div className="control-group">
        {shadowControls
          .filter((c) => c.key === "enabled" || shadow.enabled !== false)
          .map((c) => (
            <Control
              key={c.key}
              control={c}
              value={shadow[c.key as keyof typeof shadow] ?? c.default}
              onChange={(value) =>
                update({ shadow: { ...shadow, [c.key]: value } })
              }
            />
          ))}
      </div>
    </>
  );
}
