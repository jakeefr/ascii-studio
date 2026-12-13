import { it, expect } from "vitest";
import {
  viewToSource,
  sourceToView,
  ellipseToView,
  tiltGuide,
} from "../src/shared/coordinates.js";
it("keeps a source circle visible with the right radii after quarter-turn cropping", () => {
  const e = ellipseToView({ x: 0.5, y: 0.5 }, 0.2, 0.1, {
    x: 0.1,
    y: 0.2,
    w: 0.8,
    h: 0.6,
    rotation: 90,
  });
  expect(e.rx).toBeCloseTo(1 / 6);
  expect(e.ry).toBeCloseTo(0.25);
  expect(e.cx).toBeCloseTo(0.5);
  expect(e.cy).toBeCloseTo(0.5);
});
it("places tilted focus and width handles on their actual focus band", () => {
  const g = tiltGuide(45, Math.SQRT1_2, 0.2),
    u = (q: { x: number; y: number }) => (q.x + q.y) * Math.SQRT1_2;
  expect(g.center.x).toBeCloseTo(0.5);
  expect(g.center.y).toBeCloseTo(0.5);
  expect(u(g.width) - u(g.center)).toBeCloseTo(0.1);
  expect(u(g.angle) - u(g.center)).toBeCloseTo(0);
});
it.each([0, 90, 180, 270] as const)(
  "preserves source-relative editor positions through a %s-degree cropped view",
  (rotation) => {
    const crop = { x: 0.1, y: 0.2, w: 0.6, h: 0.5, rotation },
      source = { x: 0.25, y: 0.4 };
    const result = viewToSource(sourceToView(source, crop), crop);
    expect(result.x).toBeCloseTo(source.x);
    expect(result.y).toBeCloseTo(source.y);
  },
);
it("maps a quarter-turned crop corner to the correct source corner", () => {
  expect(
    viewToSource(
      { x: 0, y: 0 },
      { x: 0.1, y: 0.2, w: 0.6, h: 0.5, rotation: 90 },
    ),
  ).toEqual({ x: 0.1, y: 0.7 });
});
