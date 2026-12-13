import type { Canvas } from "@napi-rs/canvas";
import type { Params } from "../shared/catalog.js";
import { canvas, copy, hex, clamp } from "./utils.js";
export function referencePixels(
  input: Canvas,
  id: string,
  p: Params,
  scale: number,
): Canvas | undefined {
  if (
    p.renderVersion !== "reference" ||
    !["pixel", "mosaic", "studs", "voxel"].includes(id)
  )
    return;
  const w = input.width,
    h = input.height,
    c = canvas(w, h),
    x = c.getContext("2d"),
    data = input.getContext("2d").getImageData(0, 0, w, h).data;
  const n = (key: string, fallback: number) => Number(p[key] ?? fallback),
    base = Math.max(
      1,
      n(id === "voxel" ? "shape3dCellSize" : "fontSize", 12) * scale,
    ),
    wide = id === "mosaic" && p.mosaicShape === "wide",
    tall = id === "mosaic" && p.mosaicShape === "tall";
  const cw = base * (wide ? 2 : 1),
    ch = base * (tall ? 2 : 1),
    dx = id === "voxel" ? (cw * n("shape3dHSpacing", 100)) / 100 : cw,
    dy = id === "voxel" ? (ch * n("shape3dVSpacing", 100)) / 100 : ch;
  const at = (a: number, b: number) => {
    const i =
      (Math.floor(clamp(b, 0, h - 1)) * w + Math.floor(clamp(a, 0, w - 1))) * 4;
    return Array.from(data.slice(i, i + 4));
  };
  const opacity = n("charOpacity", 100) / 100;
  for (let yy = 0; yy < h; yy += dy)
    for (let xx = 0; xx < w; xx += dx) {
      const q = at(xx + cw / 2, yy + ch / 2),
        rgb = q.slice(0, 3).map((v) => (p.invertToggle ? 255 - v : v));
      if (q[3] < 1) continue;
      x.globalAlpha = (q[3] / 255) * opacity;
      const colour = (factor = 1) =>
        hex(rgb[0] * factor, rgb[1] * factor, rgb[2] * factor);
      x.fillStyle = colour();
      if (id === "pixel") x.fillRect(xx, yy, cw + 0.1, ch + 0.1);
      if (id === "mosaic") {
        const gap = Math.max(0.35, base * 0.025);
        x.fillRect(xx + gap, yy + gap, cw - gap * 2, ch - gap * 2);
      }
      if (id === "studs") {
        const gap = Math.min(1 * scale, base * 0.08);
        x.fillStyle = colour(0.78);
        x.fillRect(xx + gap, yy + gap, cw - gap * 2, ch - gap * 2);
        x.fillStyle = colour(0.45);
        x.beginPath();
        x.ellipse(
          xx + cw * 0.52,
          yy + ch * 0.57,
          cw * 0.32,
          ch * 0.28,
          0,
          0,
          Math.PI * 2,
        );
        x.fill();
        const shine = x.createRadialGradient(
          xx + cw * 0.4,
          yy + ch * 0.35,
          0,
          xx + cw * 0.5,
          yy + ch * 0.5,
          cw * 0.36,
        );
        shine.addColorStop(0, colour(1.3));
        shine.addColorStop(1, colour(0.85));
        x.fillStyle = shine;
        x.beginPath();
        x.ellipse(
          xx + cw * 0.5,
          yy + ch * 0.47,
          cw * 0.3,
          ch * 0.28,
          0,
          0,
          Math.PI * 2,
        );
        x.fill();
      }
      if (id === "voxel") {
        const cx = xx + cw * 0.5,
          cy = yy + ch * 0.38,
          rx = cw * 0.48,
          ry = ch * 0.24,
          depth = ch * 0.52;
        const polygon = (points: number[][], shade: number) => {
          x.fillStyle = colour(shade / 100);
          x.beginPath();
          points.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
          x.closePath();
          x.fill();
          const outline = n("shape3dOutline", 0);
          if (outline) {
            x.strokeStyle = "#111111";
            x.lineWidth = outline * scale;
            x.stroke();
          }
        };
        polygon(
          [
            [cx - rx, cy],
            [cx, cy + ry],
            [cx, cy + ry + depth],
            [cx - rx, cy + depth],
          ],
          n("shape3dLightShade", 100),
        );
        polygon(
          [
            [cx, cy + ry],
            [cx + rx, cy],
            [cx + rx, cy + depth],
            [cx, cy + ry + depth],
          ],
          n("shape3dDarkShade", 55),
        );
        polygon(
          [
            [cx - rx, cy],
            [cx, cy - ry],
            [cx + rx, cy],
            [cx, cy + ry],
          ],
          n("shape3dTopShade", 135),
        );
      }
      if (p.dotGridToggle) {
        x.globalAlpha = (q[3] / 255) * opacity * 0.7;
        x.fillStyle = "#ffffff";
        x.beginPath();
        x.arc(
          xx + cw / 2,
          yy + ch / 2,
          Math.max(0.5, scale * 0.7),
          0,
          Math.PI * 2,
        );
        x.fill();
      }
    }
  x.globalAlpha = 1;
  if (p.blendMode && p.blendMode !== "source-over") {
    const out = copy(input),
      ctx = out.getContext("2d");
    ctx.globalCompositeOperation = p.blendMode as any;
    ctx.drawImage(c, 0, 0);
    return out;
  }
  return c;
}
