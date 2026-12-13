import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { join, isAbsolute, basename } from "node:path";
import { createHash } from "node:crypto";
import { GlobalFonts } from "@napi-rs/canvas";
export type LocalFont = {
  id: string;
  sha256: string;
  family: string;
  name: string;
};
export const fontDirectory = (root: string) =>
  join(root, ".local-data", "fonts");
export async function listLocalFonts(root: string): Promise<LocalFont[]> {
  let files: string[];
  try {
    files = await readdir(fontDirectory(root));
  } catch (e) {
    if ((e as any).code === "ENOENT") return [];
    throw e;
  }
  return Promise.all(
    files
      .filter((f) => /^[a-f0-9]{64}\.json$/.test(f))
      .map(async (f) =>
        JSON.parse(await readFile(join(fontDirectory(root), f), "utf8")),
      ),
  );
}
export async function loadLocalFonts(root: string) {
  for (const f of await listLocalFonts(root)) {
    if (
      !/^[a-f0-9]{64}$/.test(f.id) ||
      f.family !== "FormFont-" + f.id.slice(0, 32)
    )
      throw Error("Invalid stored font identity");
    if (
      !GlobalFonts.has(f.family) &&
      !GlobalFonts.registerFromPath(
        join(fontDirectory(root), f.id + ".font"),
        f.family,
      )
    )
      throw Error("Could not load uploaded font: " + f.name);
  }
}
export async function importLocalFont(
  root: string,
  input: { path?: string; base64?: string; name?: string },
): Promise<LocalFont> {
  let bytes: Buffer;
  if (input.path) {
    if (!isAbsolute(input.path)) throw Error("Font path must be absolute");
    if ((await stat(input.path)).size > 20e6)
      throw Error("Font files must be smaller than20MB");
    bytes = await readFile(input.path);
  } else {
    if (!input.base64 || input.base64.length > 28e6)
      throw Error("Choose a font smaller than20MB");
    bytes = Buffer.from(input.base64, "base64");
  }
  if (
    bytes.length > 20e6 ||
    bytes.length < 12 ||
    (!["OTTO", "wOFF", "wOF2", "true", "ttcf"].includes(
      bytes.toString("ascii", 0, 4),
    ) &&
      bytes.readUInt32BE(0) !== 0x00010000)
  )
    throw Error("Use a valid TTF, OTF, WOFF or WOFF2 font");
  const sha256 = createHash("sha256").update(bytes).digest("hex"),
    family = "FormFont-" + sha256.slice(0, 32),
    name = basename(input.name || input.path || "Uploaded font").slice(0, 120);
  if (!GlobalFonts.has(family) && !GlobalFonts.register(bytes, family))
    throw Error("This font format could not be loaded");
  const result = { id: sha256, sha256, family, name };
  await mkdir(fontDirectory(root), { recursive: true });
  await writeFile(join(fontDirectory(root), sha256 + ".font"), bytes);
  await writeFile(
    join(fontDirectory(root), sha256 + ".json"),
    JSON.stringify(result),
  );
  return result;
}
