import { parentPort, workerData, threadId } from "node:worker_threads";
import { StudioStore } from "./store.js";
import { assetResolver } from "./resolver.js";
import { renderProject } from "../engine/render.js";
import { loadLocalFonts } from "../engine/fonts.js";
const store = await new StudioStore(workerData.root).init(),
  resolveAsset = assetResolver(store);
parentPort!.on("message", async ({ id, project, options }) => {
  try {
    await loadLocalFonts(workerData.root);
    const result = await renderProject(project, resolveAsset, options);
    parentPort!.postMessage({
      id,
      png: result.canvas.toBuffer("image/png"),
      revision: result.revision,
      threadId,
    });
  } catch (error) {
    parentPort!.postMessage({ id, error: (error as Error).message });
  }
});
