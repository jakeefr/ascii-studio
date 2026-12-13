import type { Project } from "./model.js";
export function imagePlacement(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  fit = "contain",
): [number, number, number, number] {
  if (fit === "stretch") return [0, 0, width, height];
  const ratio =
    fit === "cover"
      ? Math.max(width / sourceWidth, height / sourceHeight)
      : Math.min(width / sourceWidth, height / sourceHeight);
  return [
    (width - sourceWidth * ratio) / 2,
    (height - sourceHeight * ratio) / 2,
    sourceWidth * ratio,
    sourceHeight * ratio,
  ];
}
export function outputSettings(project: Project, targetId = project.outputId) {
  const target = project.nodes.find((n) => n.id === targetId),
    active = project.nodes.find((n) => n.id === project.outputId);
  return (
    (target?.type === "output" ? target.output : active?.output) || {
      width: project.width,
      height: project.height,
    }
  );
}
