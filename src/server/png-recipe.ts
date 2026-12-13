import { decodeRecipe } from "../shared/project.js";
import { pngChunks, signature } from "../engine/raster.js";
const keyword = "AsciiStudioRecipe";
function recipeOffset(data: Buffer) {
  for (const key of [keyword, "FormStudioRecipe"]) {
    if (data.subarray(0, key.length + 1).equals(Buffer.from(key + "\0")))
      return key.length + 1;
  }
  return 0;
}
function checksum(bytes: Buffer) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunks(png: Buffer) {
  const parts = [...pngChunks(png)];
  for (const { type, data, raw } of parts) {
    if (
      type === "tEXt" &&
      recipeOffset(data) > 0 &&
      checksum(raw.subarray(4, -4)) !== raw.readUInt32BE(raw.length - 4)
    )
      throw Error("PNG recipe checksum is invalid");
  }
  return parts;
}
export function attachPngRecipe(png: Buffer, recipe: string): Buffer {
  if (recipe.length > 100000)
    throw Error(
      "Recipe is too large to embed; export without recipe or use a portable project",
    );
  decodeRecipe(recipe);
  const parts = chunks(png),
    data = Buffer.from(keyword + "\0" + recipe, "utf8"),
    chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write("tEXt", 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(checksum(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([
    signature,
    ...parts
      .filter((c) => !(c.type === "tEXt" && recipeOffset(c.data) > 0))
      .flatMap((c) => (c.type === "IEND" ? [chunk, c.raw] : [c.raw])),
  ]);
}
export function readPngRecipe(png: Buffer): string | undefined {
  const parts = chunks(png);
  const external = parts.find(
    (c) =>
      c.type === "tEXt" &&
      c.data.subarray(0, 17).toString("utf8") === "asciimagicRecipe\0",
  );
  if (external)
    throw Error(
      "This rendered PNG contains an ASCII Magic recipe. Its proprietary settings are not imported by the ASCII Studio recipe reader. The image is preserved; no hidden original pixels or settings were recovered.",
    );
  const found = parts.find(
    (c) => c.type === "tEXt" && recipeOffset(c.data) > 0,
  );
  if (!found) return;
  const offset = recipeOffset(found.data);
  if (found.data.length > 100000 + offset)
    throw Error("Embedded PNG recipe is too large");
  const code = found.data.subarray(offset).toString("utf8");
  decodeRecipe(code);
  return code;
}
