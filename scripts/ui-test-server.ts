import { mkdtemp, mkdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = await mkdtemp(join(tmpdir(), "form-browser-"));
await mkdir(join(root, "dist"), { recursive: true });
await symlink(
  join(process.cwd(), "dist", "ui"),
  join(root, "dist", "ui"),
  "junction",
);
process.env.FORM_ROOT = root;
process.env.FORM_PORT = "4319";
const { buildApp } = await import("../src/server/app.js");
const { testInferenceBackend } = await import("./test-inference-backend.js");
const { app } = await buildApp({
  root,
  port: 4319,
  bootstrapDemo: true,
  inferenceBackend: testInferenceBackend(),
});
await app.listen({ host: "127.0.0.1", port: 4319 });
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => void app.close().then(() => process.exit(0)));
