import type { Project } from "./model.js";
type Point = { x: number; y: number };
export function ellipseToView(
  center: Point,
  rx: number,
  ry: number,
  crop: Project["crop"],
) {
  const c = sourceToView(center, crop),
    points = [
      sourceToView({ x: center.x + rx, y: center.y }, crop),
      sourceToView({ x: center.x, y: center.y + ry }, crop),
    ];
  return {
    cx: c.x,
    cy: c.y,
    rx: Math.max(...points.map((p) => Math.abs(p.x - c.x))),
    ry: Math.max(...points.map((p) => Math.abs(p.y - c.y))),
  };
}
export function tiltGuide(degrees: number, focus: number, width: number) {
  const angle = (degrees * Math.PI) / 180,
    sn = Math.sin(angle),
    cs = Math.cos(angle),
    distance = focus - 0.5 * (sn + cs),
    center = { x: 0.5 + sn * distance, y: 0.5 + cs * distance };
  return {
    center,
    width: { x: center.x + (sn * width) / 2, y: center.y + (cs * width) / 2 },
    angle: { x: center.x + 0.25 * cs, y: center.y - 0.25 * sn },
  };
}
export function viewToSource(point: Point, crop: Project["crop"]): Point {
  let { x, y } = point;
  switch (crop.rotation) {
    case 90:
      [x, y] = [y, 1 - x];
      break;
    case 180:
      [x, y] = [1 - x, 1 - y];
      break;
    case 270:
      [x, y] = [1 - y, x];
  }
  return { x: crop.x + x * crop.w, y: crop.y + y * crop.h };
}
export function sourceToView(point: Point, crop: Project["crop"]): Point {
  let x = (point.x - crop.x) / crop.w,
    y = (point.y - crop.y) / crop.h;
  switch (crop.rotation) {
    case 90:
      [x, y] = [1 - y, x];
      break;
    case 180:
      [x, y] = [1 - x, 1 - y];
      break;
    case 270:
      [x, y] = [y, 1 - x];
  }
  return { x, y };
}
