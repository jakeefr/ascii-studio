import type { Canvas } from "@napi-rs/canvas";
import { renderDither } from "./dither.js";
import { drawGlyphs } from "./glyphs.js";
/** Optional local finishing of a real model result, disclosed in its provenance. */
export function finishGeneration(
  input: Canvas,
  presetId?: string,
): { canvas: Canvas; treatment?: string } {
  if (presetId === "1bit-dither" || presetId === "bitmap-grit")
    return {
      canvas: renderDither(input, {
        ditherAlgo: presetId === "1bit-dither" ? "floyd" : "atkinson",
        ditherPalette: "mono",
        ditherScale: Math.max(1, input.width / 640),
        ditherContrast: 115,
        ditherThreshold: 50,
        ditherStrength: 100,
      }),
      treatment:
        presetId === "1bit-dither" ? "one-bit-dither" : "one-bit-atkinson",
    };
  if (
    ["ascii-terminal", "glyph-mosaic", "ascii-overlay"].includes(presetId || "")
  ) {
    const overlay = presetId === "ascii-overlay",
      mono = presetId === "ascii-terminal";
    return {
      canvas: drawGlyphs(
        input,
        "characters",
        {
          cell: Math.max(5, input.width / 100),
          chars: mono ? " .:-=+*#%@" : " .·:+x*#%@",
          colorMode: mono ? "mono" : "original",
          foreground: "#b4f6b3",
          background: "#080e0a",
          backdrop: overlay ? "original" : "solid",
          opacity: 100,
          coverage: 100,
          seed: 42,
        },
        1,
      ).canvas,
      treatment: overlay
        ? "glyph-overlay"
        : mono
          ? "terminal-glyphs"
          : "coloured-glyphs",
    };
  }
  return { canvas: input };
}
