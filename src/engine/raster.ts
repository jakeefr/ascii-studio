import { loadImage } from "@napi-rs/canvas";
import { readFile } from "node:fs/promises";

export const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function* pngChunks(png: Buffer) {
  if (!png.subarray(0, 8).equals(signature)) throw Error("Use a valid PNG");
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
    yield { type, data, raw };
    offset += 12 + length;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended) throw Error("PNG end chunk is missing");
}

// The native decoder can mistake XML inside C2PA and text chunks for SVG.
// Give it only critical chunks and pixel-related ancillary chunks. The stored
// file, content hash, portable project and recipe reader use the original bytes.
const imageChunks = new Set([
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "iCCP",
  "sBIT",
  "bKGD",
  "pHYs",
  "cICP",
  "mDCV",
  "cLLI",
  "acTL",
  "fcTL",
  "fdAT",
]);
function decoderBytes(bytes: Buffer) {
  if (!bytes.subarray(0, 8).equals(signature)) return bytes;
  const parts: Buffer[] = [];
  let start = 0;
  for (const { type, raw } of pngChunks(bytes)) {
    if ((raw[4] & 32) === 0 || imageChunks.has(type)) continue;
    const offset = raw.byteOffset - bytes.byteOffset;
    parts.push(bytes.subarray(start, offset));
    start = offset + raw.length;
  }
  if (!start) return bytes;
  parts.push(bytes.subarray(start));
  return Buffer.concat(parts);
}

export async function loadRaster(input: Buffer | string) {
  if (typeof input === "string" && !/\.png$/i.test(input))
    return loadImage(input);
  const bytes = typeof input === "string" ? await readFile(input) : input;
  return loadImage(decoderBytes(bytes));
}
