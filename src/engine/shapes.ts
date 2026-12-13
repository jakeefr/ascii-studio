import type { Canvas } from "@napi-rs/canvas";
import type { ShapeSettings } from "../shared/shapes.js";
import { copy } from "./utils.js";
export function drawShape(input: Canvas, s: ShapeSettings, scale: number) {
  const c = copy(input),
    x = c.getContext("2d"),
    w = s.width * c.width,
    h = s.height * c.height;
  x.save();
  x.translate(s.x * c.width, s.y * c.height);
  x.rotate((s.rotation * Math.PI) / 180);
  x.globalAlpha = s.opacity / 100;
  x.fillStyle = s.fill;
  x.strokeStyle = s.stroke;
  x.lineWidth = s.strokeWidth * scale;
  x.lineJoin = "round";
  x.lineCap = "round";
  x.beginPath();
  if (s.kind === "rectangle")
    x.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * s.roundness);
  else if (s.kind === "ellipse")
    x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (s.kind === "line") {
    x.moveTo(-w / 2, -h / 2);
    x.lineTo(w / 2, h / 2);
  } else {
    const count = s.kind === "triangle" ? 3 : s.sides,
      star = s.kind === "star",
      points = count * (star ? 2 : 1);
    for (let i = 0; i < points; i++) {
      const angle = (i / points) * Math.PI * 2 - Math.PI / 2,
        factor = star && i % 2 ? 0.43 : 1;
      const a = ((Math.cos(angle) * w) / 2) * factor,
        b = ((Math.sin(angle) * h) / 2) * factor;
      if (i) x.lineTo(a, b);
      else x.moveTo(a, b);
    }
    x.closePath();
  }
  if (s.kind !== "line") x.fill();
  if (s.strokeWidth > 0) x.stroke();
  x.restore();
  return c;
}
