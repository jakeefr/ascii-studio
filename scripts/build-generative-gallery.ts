import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { loadImage } from "@napi-rs/canvas";
import { canvas } from "../src/engine/utils.js";
import { localRequest } from "../src/shared/runtime.js";
import { GENERATION_SUBJECTS } from "../src/shared/generation-subjects.js";
import { GENERATIVE_PRESETS } from "../src/shared/generative-presets.js";
const directory = resolve("public/generative"),
  sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
for (const subject of GENERATION_SUBJECTS.filter((s) => s.id !== "landscape")) {
  const bytes = await readFile(
      resolve("examples", `generative-${subject.id}.svg`),
    ),
    image = await loadImage(bytes),
    source = canvas(320, 320);
  source.getContext("2d").drawImage(image, 0, 0, 320, 320);
  const sourceBytes = source.toBuffer("image/png");
  const asset = await (
    await localRequest("/api/assets", {
      name: `Gallery ${subject.name} — original artwork.png`,
      base64: sourceBytes.toString("base64"),
      role: "source",
    })
  ).json();
  const out = join(directory, subject.id);
  await mkdir(out, { recursive: true });
  let previous: any;
  try {
    previous = JSON.parse(await readFile(join(out, "manifest.json"), "utf8"));
  } catch {}
  const manifest = {
    subject: subject.id,
    sourceHash: sha(sourceBytes),
    model: "black-forest-labs/FLUX.2-klein-4B",
    previewOnly: true,
    originalPrompts: true,
    items: [] as any[],
  };
  for (const [index, preset] of GENERATIVE_PRESETS.entries()) {
    const file = join(out, preset.id + ".png");
    let exists = false;
    try {
      await access(file);
      exists =
        previous?.sourceHash === sha(sourceBytes) &&
        previous.items.some((item: any) => item.id === preset.id);
    } catch {}
    if (!exists) {
      let completed: any;
      for (let attempt = 0; attempt < 2; attempt++) {
        const job = await (
          await localRequest("/api/ai/jobs", {
            task: "generate",
            assetId: asset.id,
            presetId: preset.id,
            prompt: `Create a clear small treatment preview. Preserve the supplied ${subject.name.toLowerCase()} subject and arrangement.`,
            preview: true,
            seed: 5200 + index,
          })
        ).json();
        console.log(
          JSON.stringify({
            subject: subject.id,
            preset: preset.id,
            index: index + 1,
            attempt,
            jobId: job.id,
            state: "started",
          }),
        );
        for (;;) {
          completed = await (
            await localRequest("/api/ai/jobs/" + job.id)
          ).json();
          if (["complete", "failed", "cancelled"].includes(completed.status))
            break;
          await new Promise((r) => setTimeout(r, 750));
        }
        if (completed.status === "complete") break;
        console.log(JSON.stringify({ state: "retry", error: completed.error }));
      }
      if (completed.status !== "complete")
        throw Error(completed.error || "Gallery generation did not complete");
      const response = await localRequest(completed.result.url);
      await writeFile(file, Buffer.from(await response.arrayBuffer()));
    }
    const png = await readFile(file),
      decoded = await loadImage(png);
    manifest.items.push({
      id: preset.id,
      sha256: sha(png),
      width: decoded.width,
      height: decoded.height,
    });
    await writeFile(
      join(out, "manifest.json"),
      JSON.stringify(
        { ...manifest, completed: manifest.items.length, total: 171 },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({
        subject: subject.id,
        preset: preset.id,
        index: index + 1,
        state: "saved",
      }),
    );
  }
}
