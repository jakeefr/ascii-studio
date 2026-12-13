import { it, expect } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { buildApp } from "../src/server/app.js";
import { GlobalFonts } from "@napi-rs/canvas";
import "../src/engine/utils.js";
it("loads the actual pixel face instead of substituting a system monospace", () => {
  expect(GlobalFonts.has("Press Start 2P")).toBe(true);
});
it("packages uploaded text font bytes and rejects missing dependencies", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-font-package-")),
    other = await mkdtemp(join(tmpdir(), "form-font-restore-"));
  const { StudioStore } = await import("../src/server/store.js"),
    { importLocalFont, listLocalFonts } =
      await import("../src/engine/fonts.js");
  const store = await new StudioStore(root).init(),
    font = await importLocalFont(root, {
      path: resolve("public/fonts/GeistMono.ttf"),
    });
  let p = await store.create();
  p = await store.update(
    p.id,
    [{ type: "set-text", text: { enabled: true, font: font.family } }],
    0,
  );
  const pack = await store.portable(p);
  expect(pack.fonts[0].sha256).toBe(font.sha256);
  const restored = await new StudioStore(other).init();
  const q = await restored.importPortable(pack);
  expect(q.text.font).toBe(font.family);
  expect((await listLocalFonts(other))[0].sha256).toBe(font.sha256);
  const missing = structuredClone(p);
  missing.text.font = "FormFont-" + "0".repeat(32);
  await expect(store.portable(missing)).rejects.toThrow(/missing.*font/i);
});
it("imports actual font bytes and renders them in an already-running preview worker", async () => {
  const { app, store, token } = await buildApp({
      root: await mkdtemp(join(tmpdir(), "form-fonts-")),
    }),
    headers = { authorization: `Bearer ${token}` };
  try {
    const p = await store.create();
    await store.update(
      p.id,
      [{ type: "set-source-gradient", nodeId: "source" }],
      0,
    );
    await app.inject({
      url: `/api/projects/${p.id}/preview?width=160`,
      headers,
    });
    const bytes = await readFile(resolve("public/fonts/GeistMono.ttf")),
      response = await app.inject({
        method: "POST",
        url: "/api/fonts",
        headers,
        payload: { name: "My mono.ttf", base64: bytes.toString("base64") },
      });
    expect(response.statusCode).toBe(200);
    const font = response.json();
    expect(font.family).toMatch(/^FormFont-[a-f0-9]{32}$/);
    let latest = await store.get(p.id);
    latest = await store.update(
      p.id,
      [
        {
          type: "set-text",
          text: {
            enabled: true,
            content: "Actual uploaded face",
            font: font.family,
          },
        },
      ],
      latest.revision,
    );
    const preview = await app.inject({
      url: `/api/projects/${p.id}/preview?width=160`,
      headers,
    });
    expect(preview.statusCode, preview.body.slice(0, 200)).toBe(200);
    const fonts = await app.inject({ url: "/api/fonts", headers });
    expect(fonts.json().some((f: any) => f.sha256 === font.sha256)).toBe(true);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/fonts",
          headers,
          payload: {
            name: "bad.ttf",
            base64: Buffer.from("not a font").toString("base64"),
          },
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});
