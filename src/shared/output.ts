import type { Project } from "./model.js";

// Render at the fitted size first so framing never changes the glyph grid.
export function fullHdFrame(source: { width: number; height: number }) {
  const portrait = source.height > source.width;
  const width = portrait ? 1080 : 1920;
  const height = portrait ? 1920 : 1080;
  const scale = Math.min(width / source.width, height / source.height);
  const contentWidth = Math.round(source.width * scale);
  const contentHeight = Math.round(source.height * scale);
  const x = Math.floor((width - contentWidth) / 2);
  const y = Math.floor((height - contentHeight) / 2);
  return {
    width,
    height,
    contentWidth,
    contentHeight,
    x,
    y,
    padded: contentWidth !== width || contentHeight !== height,
  };
}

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
