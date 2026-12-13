import type { GraphNode } from "../shared/model.js";
import type { Control as ControlDefinition } from "../shared/catalog.js";
import { baseShape } from "../shared/shapes.js";
import type { StudioState } from "./state.js";
import { Control } from "./Control.js";
export function ShapeControls({
  s,
  node,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  const shape = node.shape || baseShape;
  const controls: ControlDefinition[] = [
    {
      key: "kind",
      label: "Shape kind",
      type: "select",
      options: ["rectangle", "ellipse", "triangle", "star", "polygon", "line"],
      default: "rectangle",
    },
    {
      key: "x",
      label: "Shape X",
      type: "range",
      min: 0,
      max: 1,
      step: 0.01,
      default: 0.5,
    },
    {
      key: "y",
      label: "Shape Y",
      type: "range",
      min: 0,
      max: 1,
      step: 0.01,
      default: 0.5,
    },
    {
      key: "width",
      label: "Shape width",
      type: "range",
      min: 0.01,
      max: 2,
      step: 0.01,
      default: 0.6,
    },
    {
      key: "height",
      label: "Shape height",
      type: "range",
      min: 0.01,
      max: 2,
      step: 0.01,
      default: 0.6,
    },
    {
      key: "rotation",
      label: "Rotation",
      type: "range",
      min: -360,
      max: 360,
      step: 1,
      default: 0,
    },
    {
      key: "fill",
      label: "Fill colour",
      type: "color",
      default: baseShape.fill,
    },
    {
      key: "stroke",
      label: "Outline colour",
      type: "color",
      default: baseShape.stroke,
    },
    {
      key: "strokeWidth",
      label: "Outline width",
      type: "range",
      min: 0,
      max: 100,
      step: 1,
      default: 2,
    },
    {
      key: "opacity",
      label: "Shape opacity",
      type: "range",
      min: 0,
      max: 100,
      step: 1,
      default: 100,
    },
    {
      key: "roundness",
      label: "Corner radius",
      type: "range",
      min: 0,
      max: 0.5,
      step: 0.01,
      default: 0,
    },
    {
      key: "sides",
      label: "Sides / points",
      type: "range",
      min: 3,
      max: 12,
      step: 1,
      default: 5,
    },
  ];
  return (
    <div className="shape-controls">
      {controls
        .filter(
          (c) =>
            (c.key !== "roundness" || shape.kind === "rectangle") &&
            (c.key !== "sides" || ["star", "polygon"].includes(shape.kind)) &&
            (c.key !== "fill" || shape.kind !== "line"),
        )
        .map((c) => (
          <Control
            key={c.key}
            control={c}
            value={shape[c.key as keyof typeof shape]}
            onChange={(value) =>
              void s.send([
                {
                  type: "set-shape",
                  nodeId: node.id,
                  shape: { [c.key]: value },
                },
              ])
            }
          />
        ))}
      <p className="fine-print">
        Connect a background to place this shape over an image, or use it on its
        own.
      </p>
    </div>
  );
}
