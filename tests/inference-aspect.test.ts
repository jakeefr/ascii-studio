import { it, expect } from "vitest";
import {
  generationDimensions,
  inferenceOptionsSchema,
} from "../src/shared/inference.js";
it.each([
  ["auto", [1024, 704]],
  ["1:1", [1024, 1024]],
  ["4:3", [1024, 768]],
  ["3:4", [768, 1024]],
  ["16:9", [1024, 576]],
  ["9:16", [576, 1024]],
] as const)("uses true native model dimensions for %s", (aspect, expected) => {
  expect(generationDimensions(1440, 1000, aspect)).toEqual(expected);
  expect(() =>
    inferenceOptionsSchema.parse({
      task: "generate",
      assetId: "actual",
      prompt: "Keep the actual picture",
      aspectRatio: aspect,
    }),
  ).not.toThrow();
});
it("does not accept an arbitrary aspect code or zero source dimensions", () => {
  expect(() =>
    inferenceOptionsSchema.parse({
      task: "generate",
      assetId: "actual",
      prompt: "Real source",
      aspectRatio: "99:1",
    }),
  ).toThrow();
  expect(() => generationDimensions(0, 100, "auto")).toThrow();
});
it("requests a genuine small model preview without upscaling it as 1K", () => {
  const options = inferenceOptionsSchema.parse({
    task: "generate",
    assetId: "source",
    prompt: "Keep the picture",
    preview: true,
  });
  expect(options.task === "generate" && options.preview).toBe(true);
  expect(generationDimensions(1440, 1000, "auto", 320)).toEqual([320, 224]);
  expect(() =>
    inferenceOptionsSchema.parse({
      task: "generate",
      assetId: "source",
      prompt: "Keep the picture",
      preview: true,
      size: "4k",
    }),
  ).toThrow(/preview/i);
});
