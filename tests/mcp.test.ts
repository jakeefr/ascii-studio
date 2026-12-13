import { it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas } from "@napi-rs/canvas";
import { buildApp } from "../src/server/app.js";
it("exposes working image import and inline previews over real stdio MCP", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-mcp-"));
  const { app } = await buildApp({ root, port: 4317 });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const port = (app.server.address() as any).port;
  const file = join(root, "chat-attachment.png");
  await writeFile(file, createCanvas(80, 60).toBuffer("image/png"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", resolve("src/mcp/index.ts")],
    cwd: process.cwd(),
    env: { ...process.env, FORM_ROOT: root, FORM_PORT: String(port) } as Record<
      string,
      string
    >,
    stderr: "pipe",
  });
  const client = new Client({ name: "studio-integration-test", version: "1" });
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toContain("import_asset");
    const commandSchema: any = await client.callTool({
      name: "get_command_schema",
      arguments: { type: "set-node-text" },
    });
    expect(commandSchema.isError).not.toBe(true);
    const command = JSON.parse(commandSchema.content[0].text);
    expect(command.schema.properties.type.const).toBe("set-node-text");
    expect(command.schema.properties.text.properties.content.type).toBe(
      "string",
    );
    const imported: any = await client.callTool({
      name: "import_asset",
      arguments: { path: file, role: "source" },
    });
    expect(imported.isError).not.toBe(true);
    const a = JSON.parse(imported.content[0].text);
    const created: any = await client.callTool({
      name: "create_project",
      arguments: { assetId: a.id, name: "From chat" },
    });
    const p = JSON.parse(created.content[0].text);
    const preview: any = await client.callTool({
      name: "render_preview",
      arguments: { projectId: p.id, width: 120 },
    });
    expect(preview.isError).not.toBe(true);
    expect(
      preview.content.some(
        (c: any) =>
          c.type === "image" &&
          c.mimeType === "image/png" &&
          c.data.length > 100,
      ),
    ).toBe(true);
  } finally {
    await client.close();
    await app.close();
  }
});
