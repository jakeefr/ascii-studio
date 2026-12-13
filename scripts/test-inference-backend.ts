// Isolated browser-test simulation. Production never imports this backend.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
import type { LocalBackend } from "../src/server/inference-jobs.js";
export function testInferenceBackend(): LocalBackend {
  let busy = false;
  return {
    installed: true,
    get busy() {
      return busy;
    },
    readiness: async () => ({ installed: true, depth: true, generation: true }),
    close: async () => {},
    run: async (request, event, signal) => {
      busy = true;
      try {
        event({ phase: "simulated test inference", progress: 0.5 });
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 80);
          signal?.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(new Error("cancelled"));
            },
            { once: true },
          );
        });
        if (request.task === "prepare")
          return { depth: true, generation: true };
        const image = await loadImage((request.sources as string[])[0]),
          c = createCanvas(
            request.task === "generate" ? Number(request.width) : image.width,
            request.task === "generate" ? Number(request.height) : image.height,
          ),
          x = c.getContext("2d");
        x.drawImage(image, 0, 0, c.width, c.height);
        x.fillStyle = "#2b4d7d44";
        x.fillRect(0, 0, c.width, c.height);
        await writeFile(String(request.output), c.toBuffer("image/png"));
        return {
          path: request.output,
          model: "simulated-browser-test-worker",
          width: c.width,
          height: c.height,
        };
      } finally {
        busy = false;
      }
    },
  };
}
