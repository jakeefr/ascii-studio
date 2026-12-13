import { it, expect } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { finishGeneration } from "../src/engine/generative-treatment.js";
import { generationPrompt } from "../src/shared/generative-presets.js";
function source() {
  const c = createCanvas(120, 80),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 120, 80);
  g.addColorStop(0, "#efb453");
  g.addColorStop(1, "#1b5961");
  x.fillStyle = g;
  x.fillRect(0, 0, 120, 80);
  return c;
}
it("gives ambiguous preset labels a concrete original technique direction", () => {
  expect(generationPrompt("1bit-dither", "Keep this picture")).toMatch(
    /black.*white|two.colou?r/i,
  );
  expect(generationPrompt("glyph-mosaic", "Keep this picture")).toMatch(
    /glyph|character/,
  );
  expect(generationPrompt("sand-relief", "Keep this picture")).toContain(
    "sand relief",
  );
});
it("finishes Bit Press as actual one-bit art and identifies the local finishing step", () => {
  const result = finishGeneration(source(), "1bit-dither");
  expect(result.treatment).toBe("one-bit-dither");
  const data = result.canvas.getContext("2d").getImageData(0, 0, 120, 80).data;
  for (let i = 0; i < data.length; i += 4) expect([0, 255]).toContain(data[i]);
  for (let i = 0; i < data.length; i += 4)
    expect([data[i], data[i], 255]).toEqual([
      data[i + 1],
      data[i + 2],
      data[i + 3],
    ]);
});
it("leaves unconstrained model art unchanged and makes character treatments actual glyph rasters", () => {
  const c = source();
  expect(finishGeneration(c, "cyanotype")).toEqual({ canvas: c });
  for (const id of ["ascii-terminal", "glyph-mosaic", "ascii-overlay"]) {
    const result = finishGeneration(c, id);
    expect(result.treatment).toMatch(/glyph/);
    expect(result.canvas.toBuffer("image/png")).not.toEqual(
      c.toBuffer("image/png"),
    );
  }
});
