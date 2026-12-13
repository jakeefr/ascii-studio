import { loadRaster } from "../engine/raster.js";
import { loadImage, type Image, type Canvas } from "@napi-rs/canvas";
import type { StudioStore } from "./store.js";
import { execFileAsync } from "./media.js";
export function assetResolver(store: StudioStore) {
  const cache = new Map<string, Image>();
  return async (id: string, time = 0): Promise<Image | Canvas> => {
    const a = await store.getAsset(id);
    let frameTime = 0;
    if (a.kind === "video") {
      const stamps = a.timestamps,
        origin = stamps?.[0] || 0;
      const t = Math.max(
        0,
        Math.min(
          time,
          stamps?.length
            ? stamps.at(-1)! - origin
            : (a.duration || 1) - 1 / (a.fps || 24),
        ),
      );
      if (stamps?.length) {
        let lo = 0,
          hi = stamps.length - 1;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (stamps[mid] - origin <= t) lo = mid;
          else hi = mid - 1;
        }
        frameTime = stamps[lo] - origin;
      } else frameTime = t;
    }
    const key = id + ":" + frameTime.toFixed(6);
    if (cache.has(key)) return cache.get(key)!;
    const image =
      a.kind === "image"
        ? await loadRaster(a.path)
        : await loadImage(
            (
              await execFileAsync(
                process.env.FORM_FFMPEG || "ffmpeg",
                [
                  "-v",
                  "error",
                  "-ss",
                  String(Math.max(0, frameTime - 0.000001)),
                  "-i",
                  a.path,
                  "-frames:v",
                  "1",
                  "-vf",
                  "scale=w=min(2048\\,iw):h=-1",
                  "-f",
                  "image2pipe",
                  "-vcodec",
                  "png",
                  "pipe:1",
                ],
                {
                  encoding: "buffer",
                  maxBuffer: 64e6,
                  timeout: 30000,
                  windowsHide: true,
                },
              )
            ).stdout,
          );
    cache.set(key, image);
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    return image;
  };
}
