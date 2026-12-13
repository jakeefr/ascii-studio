import { it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { mkdtemp, writeFile, readFile, stat, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { buildApp } from "../src/server/app.js";
it("exposes working image import and inline previews over real stdio MCP", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-mcp-"));
  const { app } = await buildApp({ root, port: 4317 });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const port = (app.server.address() as any).port;
  const file = join(root, "chat-attachment.png");
  const canvas = createCanvas(80, 60);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#db5b42";
  ctx.fillRect(0, 0, 80, 60);
  ctx.fillStyle = "white";
  ctx.fillRect(20, 10, 40, 40);
  // Reproduce a C2PA chunk with SVG metadata before the first image data.
  const png = canvas.toBuffer("image/png");
  const metadata = Buffer.from(
    'jumb\0c2pa\0<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
  const chunk = Buffer.alloc(metadata.length + 12);
  chunk.writeUInt32BE(metadata.length);
  chunk.write("caBX", 4);
  metadata.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  const original = Buffer.concat([
    png.subarray(0, 33),
    chunk,
    png.subarray(33),
  ]);
  await writeFile(file, original);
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
    expect(a).toMatchObject({
      width: 80,
      height: 60,
      mime: "image/png",
      sha256: createHash("sha256").update(original).digest("hex"),
    });
    expect(
      (
        await readFile(join(root, ".local-data", "assets", a.sha256 + ".png"))
      ).equals(original),
    ).toBe(true);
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

    const call = async (name: string, args: Record<string, unknown>) => {
      const result: any = await client.callTool({ name, arguments: args });
      expect(result.isError, result.content[0]?.text).not.toBe(true);
      return result.content;
    };
    const get = async (name: string, args: Record<string, unknown>) =>
      JSON.parse((await call(name, args)).at(-1).text);
    const projectId = p.id;
    const source = await call("render_preview", {
      projectId,
      mode: "original",
      width: 80,
    });
    const image = await loadImage(Buffer.from(source[0].data, "base64"));
    const actual = createCanvas(80, 60).getContext("2d");
    actual.drawImage(image, 0, 0);
    expect(
      Buffer.from(actual.getImageData(0, 0, 80, 60).data).equals(
        Buffer.from(ctx.getImageData(0, 0, 80, 60).data),
      ),
    ).toBe(true);
    const commands = [
      { type: "set-style", nodeId: "style", mode: "cyanotype" },
    ];
    const batch = { projectId, revision: p.revision, commands };
    const draft = await call("render_preview", {
      ...batch,
      mode: "compare",
      width: 120,
    });
    expect(draft.slice(0, 2).map((v: any) => v.type)).toEqual([
      "image",
      "image",
    ]);
    expect(draft[0].data === draft[1].data).toBe(false);
    expect((await get("get_project", { projectId })).revision).toBe(p.revision);
    const saved = await get("apply_commands", batch);
    expect(saved.revision).toBe(p.revision + 1);
    const after = await call("render_preview", { projectId, width: 120 });
    expect(after[0].data === draft[1].data).toBe(true);
    const stale = await client.callTool({
      name: "export_project",
      arguments: { projectId, revision: p.revision, format: "png" },
    });
    expect(stale.isError).toBe(true);
    expect(await get("list_exports", { projectId })).toEqual([]);
    const exportFile = async (format: string) => {
      const job = await get("export_project", {
        projectId,
        revision: saved.revision,
        format,
      });
      const finished = await get("get_job", { jobId: job.id, waitMs: 10000 });
      expect(finished.status).toBe("complete");
      expect(finished.result.bytes).toBe(
        (await stat(finished.result.path)).size,
      );
      return finished.result.path;
    };
    await exportFile("png");
    const copy = await get("import_project", {
      path: await exportFile("project"),
    });
    expect(copy.id).not.toBe(projectId);
    const restyled = await get("studio_action", {
      projectId,
      revision: saved.revision,
      action: "Restyle",
    });
    const styled = await get("apply_style", {
      projectId,
      revision: restyled.revision,
      styleId: "characters",
    });
    const disconnected = await get("apply_commands", {
      projectId,
      revision: styled.revision,
      commands: [{ type: "remove-node", nodeId: "style" }],
    });
    const recovery = await call("render_preview", {
      projectId,
      mode: "last-connected",
      width: 120,
    });
    expect(recovery[0].type).toBe("image");
    const restored = await get("restore_connected", {
      projectId,
      revision: disconnected.revision,
    });
    expect(restored.nodes).toEqual(styled.nodes);
    const bg = await get("create_background", { pattern: "rain" });
    expect(bg.animation).toMatchObject({ pattern: "rain", enabled: true });
    const sample = async (time: number) =>
      (await call("render_preview", { projectId: bg.id, time, width: 320 }))[0]
        .data;
    expect((await sample(0)) === (await sample(1))).toBe(false);
  } finally {
    await client.close();
    await app.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
}, 30000);
