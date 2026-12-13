import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, openSync, closeSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
export const APP_ROOT =
  process.env.FORM_ROOT ||
  resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const APP_PORT = Number(process.env.FORM_PORT || 4317);
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
export async function ensureService() {
  const ready = async () => {
    try {
      const r = await fetch(APP_URL + "/api/health", {
        signal: AbortSignal.timeout(1000),
      });
      return (
        r.ok && ["ASCII Studio", "Form Studio"].includes((await r.json()).name)
      );
    } catch {
      return false;
    }
  };
  if (!(await ready())) {
    await mkdir(join(APP_ROOT, ".local-data"), { recursive: true });
    const log = openSync(join(APP_ROOT, ".local-data", "service.log"), "a");
    const compiled = join(APP_ROOT, "dist", "server", "index.js"),
      source = join(APP_ROOT, "src", "server", "index.ts");
    const child = spawn(
      process.execPath,
      existsSync(compiled) ? [compiled] : ["--import", "tsx", source],
      {
        cwd: APP_ROOT,
        env: {
          ...process.env,
          FORM_ROOT: APP_ROOT,
          FORM_PORT: String(APP_PORT),
        },
        windowsHide: true,
        detached: true,
        stdio: ["ignore", log, log],
      },
    );
    child.unref();
    closeSync(log);
    for (let i = 0; i < 120 && !(await ready()); i++)
      await new Promise((r) => setTimeout(r, 100));
    if (!(await ready()))
      throw new Error(
        "The local studio did not start. See .local-data/service.log.",
      );
  }
  return (
    await readFile(join(APP_ROOT, ".local-data", "service-token"), "utf8")
  ).trim();
}
export async function localRequest(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
) {
  const token = await ensureService();
  const r = await fetch(APP_URL + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({ error: r.statusText }));
    throw new Error(err.error || r.statusText);
  }
  return r;
}
export function openStudio(projectId?: string) {
  const url =
    APP_URL + (projectId ? "/?project=" + encodeURIComponent(projectId) : "/");
  const child =
    process.platform === "win32"
      ? spawn("explorer.exe", [url], { windowsHide: true, stdio: "ignore" })
      : spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], {
          stdio: "ignore",
        });
  child.unref();
  return url;
}
