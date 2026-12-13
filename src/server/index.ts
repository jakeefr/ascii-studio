import { buildApp } from "./app.js";
const port = Number(process.env.FORM_PORT || 4317),
  root = process.env.FORM_ROOT || process.cwd();
const dev = process.argv.includes("--dev");
const { app } = await buildApp({ root, port, bootstrapDemo: true, dev });
let vite: import("vite").ViteDevServer | undefined;
if (dev)
  app.addHook("onClose", async () => {
    await vite?.close();
  });
try {
  await app.listen({ host: "127.0.0.1", port });
  if (dev) {
    const { createServer } = await import("vite");
    vite = await createServer();
    await vite.listen();
    vite.printUrls();
  } else console.log(`ASCII Studio: http://127.0.0.1:${port}`);
} catch (e: any) {
  if (e.code === "EADDRINUSE") {
    console.error(
      "Port in use. Stop the other studio or set FORM_PORT to a free port.",
    );
    process.exit(1);
  }
  throw e;
}
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => app.close().then(() => process.exit(0)));
