import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { mergeMcpConfig } from "./config.js";
const root = resolve(process.cwd()),
  entry = join(root, "dist", "mcp", "index.js");
if (!existsSync(entry)) throw new Error("Run npm run build before setup.");
async function backupWrite(path: string, text: string) {
  await mkdir(resolve(path, ".."), { recursive: true });
  if (existsSync(path)) {
    const current = await readFile(path, "utf8");
    if (current === text) return;
    await copyFile(path, path + ".before-ascii-studio-" + Date.now());
  }
  await writeFile(path, text);
}
const host = {
  command: process.execPath,
  args: [entry],
  env: { FORM_ROOT: root },
};
const projectConfigPath = join(root, ".mcp.json");
const projectConfig = existsSync(projectConfigPath)
  ? JSON.parse(await readFile(projectConfigPath, "utf8"))
  : {};
await backupWrite(
  projectConfigPath,
  JSON.stringify(mergeMcpConfig(projectConfig, host), null, 2) + "\n",
);
const codex = join(homedir(), ".codex", "config.toml");
let config = existsSync(codex) ? await readFile(codex, "utf8") : "";
if (/\[mcp_servers\.(?:ascii|form)-studio\]/.test(config)) {
  config = config.replace(
    /\[mcp_servers\.(?:ascii|form)-studio(?:\.env)?\][\s\S]*?(?=\n\[|$)/g,
    "",
  );
}
config =
  config.trimEnd() +
  `\n\n[mcp_servers.ascii-studio]\ncommand = ${JSON.stringify(process.execPath)}\nargs = [${JSON.stringify(entry)}]\ntool_timeout_sec = 120\n\n[mcp_servers.ascii-studio.env]\nFORM_ROOT = ${JSON.stringify(root)}\n`;
await backupWrite(codex, config);
if (process.env.APPDATA) {
  const path = join(
    process.env.APPDATA,
    "Claude",
    "claude_desktop_config.json",
  );
  const settings = existsSync(path)
    ? JSON.parse(await readFile(path, "utf8"))
    : {};
  settings.mcpServers = mergeMcpConfig(settings, host).mcpServers;
  await backupWrite(path, JSON.stringify(settings, null, 2) + "\n");
}
const skill = await readFile(
  join(root, "skills", "ascii-studio", "SKILL.md"),
  "utf8",
);
for (const parent of [".agents", ".codex", ".claude"])
  await backupWrite(
    join(homedir(), parent, "skills", "ascii-studio", "SKILL.md"),
    skill,
  );
console.log(
  "ASCII Studio registered for Codex and Claude desktop. Existing configuration was preserved with backups. New chats/reloaded tool catalogs can discover it.",
);
