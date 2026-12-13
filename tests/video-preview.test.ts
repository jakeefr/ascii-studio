import { it, expect } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, loadImage, type Image } from "@napi-rs/canvas";
import { StudioStore } from "../src/server/store.js";
import { assetResolver } from "../src/server/resolver.js";
import { execFileAsync } from "../src/server/media.js";
it("previews exact source frames with nonzero timestamp origins", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-offset-")),
    file = join(root, "offset.mp4");
  await execFileAsync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=96x64:rate=3:duration=1",
      "-vf",
      "setpts=PTS+2/TB",
      "-fps_mode",
      "passthrough",
      "-c:v",
      "libx264",
      file,
    ],
    { windowsHide: true },
  );
  const store = new StudioStore(root),
    a = await store.importAsset({ path: file }),
    resolve = assetResolver(store);
  expect(a.duration).toBeCloseTo(1, 1);
  const rgba = (im: Image | any) => {
    const c = createCanvas(96, 64);
    c.getContext("2d").drawImage(im, 0, 0);
    return Buffer.from(c.getContext("2d").getImageData(0, 0, 96, 64).data);
  };
  for (let i = 0; i < 3; i++) {
    const { stdout } = await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        file,
        "-vf",
        `select=eq(n\\,${i})`,
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-c:v",
        "png",
        "pipe:1",
      ],
      { encoding: "buffer", windowsHide: true },
    );
    expect(rgba(await resolve(a.id, i / 3 + 0.001))).toEqual(
      rgba(await loadImage(stdout)),
    );
  }
});
