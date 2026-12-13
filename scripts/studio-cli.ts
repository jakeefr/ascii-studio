import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve, join } from "node:path";
import { writeFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
const root = resolve(import.meta.dirname, ".."),
  entry = existsSync(join(root, "dist/mcp/index.js"))
    ? join(root, "dist/mcp/index.js")
    : join(root, "src/mcp/index.ts");
const client = new Client({ name: "ascii-studio-local-helper", version: "1" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: entry.endsWith(".ts") ? ["--import", "tsx", entry] : [entry],
  cwd: root,
  env: { ...process.env, FORM_ROOT: root } as Record<string, string>,
});
try {
  await client.connect(transport);
  const tool = process.argv[2];
  if (!tool)
    throw new Error("Supply an ASCII Studio tool name and JSON arguments");
  const r: any = await client.callTool({
    name: tool,
    arguments: JSON.parse(process.argv[3] || "{}"),
  });
  for (const block of r.content || []) {
    if (block.type === "image") {
      const folder = join(root, "outputs", "previews");
      await mkdir(folder, { recursive: true });
      const path = join(folder, "preview-" + randomUUID() + ".png");
      await writeFile(path, Buffer.from(block.data, "base64"));
      console.log(JSON.stringify({ previewPath: path }));
    } else if (block.type === "text") console.log(block.text);
  }
  if (r.isError) process.exitCode = 1;
} finally {
  await client.close();
}
