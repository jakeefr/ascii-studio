import { decodeRecipe } from "../shared/project.js";
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  keyword = "FormStudioRecipe";
function checksum(bytes: Buffer) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunks(png: Buffer) {
  if (!png.subarray(0, 8).equals(signature)) throw Error("Use a valid PNG");
  const result: { type: string; data: Buffer; raw: Buffer }[] = [];
  let offset = 8,
    ended = false;
  while (offset < png.length) {
    if (png.length - offset < 12) throw Error("Truncated PNG chunk");
    const length = png.readUInt32BE(offset);
    if (length > png.length - offset - 12)
      throw Error("Invalid PNG chunk length");
    const type = png.toString("ascii", offset + 4, offset + 8),
      data = png.subarray(offset + 8, offset + 8 + length),
      raw = png.subarray(offset, offset + 12 + length);
    if (
      type === "tEXt" &&
      data
        .subarray(0, keyword.length + 1)
        .equals(Buffer.from(keyword + "\0")) &&
      checksum(raw.subarray(4, -4)) !== raw.readUInt32BE(raw.length - 4)
    )
      throw Error("PNG recipe checksum is invalid");
    result.push({ type, data, raw });
    offset += 12 + length;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended) throw Error("PNG end chunk is missing");
  return result;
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
      .filter(
        (c) =>
          !(
            c.type === "tEXt" &&
            c.data
              .subarray(0, keyword.length + 1)
              .equals(Buffer.from(keyword + "\0"))
          ),
      )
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
      "This rendered PNG contains an ASCII Magic recipe. Its proprietary settings are not imported by the Form Studio recipe reader. The image is preserved; no hidden original pixels or settings were recovered.",
    );
  const found = parts.find(
    (c) =>
      c.type === "tEXt" &&
      c.data
        .subarray(0, keyword.length + 1)
        .equals(Buffer.from(keyword + "\0")),
  );
  if (!found) return;
  if (found.data.length > 100000 + keyword.length + 1)
    throw Error("Embedded PNG recipe is too large");
  const code = found.data.subarray(keyword.length + 1).toString("utf8");
  decodeRecipe(code);
  return code;
}
