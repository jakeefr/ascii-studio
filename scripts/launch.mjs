import { ensureService, openStudio } from "../dist/shared/runtime.js";
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
try {
  await ensureService();
  openStudio();
} catch (error) {
  await appendFile(
    fileURLToPath(new URL("../.local-data/service.log", import.meta.url)),
    `${new Date().toISOString()} Launcher: ${error.stack}\n`,
  );
  process.exitCode = 1;
}
