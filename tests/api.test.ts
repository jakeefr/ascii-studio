import { describe, it, expect } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { buildApp } from "../src/server/app.js";
describe("shared local API", () => {
  it("opens an empty library before the first import or export", async () => {
    const { app, token } = await buildApp({
      root: await mkdtemp(join(tmpdir(), "form-empty-")),
    });
    try {
      for (const path of [
        "projects",
        "assets",
        "presets",
        "exports",
        "ai/jobs",
      ]) {
        const response = await app.inject({
          url: "/api/" + path,
          headers: { authorization: `Bearer ${token}` },
        });
        expect(response.statusCode, path).toBe(200);
        expect(response.json(), path).toEqual([]);
      }
    } finally {
      await app.close();
    }
  });

  it("previews a real candidate on the active branch even when the saved style is bypassed or disconnected", async () => {
    const { app, store, token } = await buildApp({
        root: await mkdtemp(join(tmpdir(), "form-hover-")),
      }),
      headers = { authorization: `Bearer ${token}` };
    try {
      const c = createCanvas(80, 60),
        x = c.getContext("2d"),
        g = x.createLinearGradient(0, 0, 80, 60);
      g.addColorStop(0, "#edc793");
      g.addColorStop(1, "#17485b");
      x.fillStyle = g;
      x.fillRect(0, 0, 80, 60);
      const a = await store.importAsset({
        bytes: c.toBuffer("image/png"),
        name: "actual.png",
      });
      let p = await store.create(a.id);
      p = await store.update(
        p.id,
        [{ type: "set-enabled", nodeId: "style", enabled: false }],
        0,
      );
      let plain = await app.inject({
          url: `/api/projects/${p.id}/preview?width=160`,
          headers,
        }),
        hover = await app.inject({
          url: `/api/projects/${p.id}/preview?width=160&style=posterize`,
          headers,
        });
      expect(hover.statusCode).toBe(200);
      expect(hover.rawPayload).not.toEqual(plain.rawPayload);
      expect((await store.get(p.id)).nodes[1].enabled).toBe(false);
      p = await store.update(
        p.id,
        [
          {
            type: "add-node",
            node: {
              id: "shape",
              type: "shape",
              params: {},
              enabled: true,
              position: { x: 0, y: 0 },
            },
          },
          { type: "connect", source: "shape", target: "output" },
        ],
        p.revision,
      );
      plain = await app.inject({
        url: `/api/projects/${p.id}/preview?width=160`,
        headers,
      });
      hover = await app.inject({
        url: `/api/projects/${p.id}/preview?width=160&style=characters`,
        headers,
      });
      expect(hover.statusCode).toBe(200);
      expect(hover.rawPayload).not.toEqual(plain.rawPayload);
      expect((await store.get(p.id)).revision).toBe(p.revision);
    } finally {
      await app.close();
    }
  });
  it("fits portrait previews proportionally and thumbnails accepted large sources", async () => {
    const { app, store, token } = await buildApp({
        root: await mkdtemp(join(tmpdir(), "form-geometry-")),
      }),
      headers = { authorization: `Bearer ${token}` };
    try {
      const a = await store.importAsset({
          bytes: createCanvas(100, 200).toBuffer("image/png"),
          name: "portrait.png",
        }),
        p = await store.create(a.id);
      const response = await app.inject({
        url: `/api/projects/${p.id}/preview?width=1080`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      const image = await loadImage(response.rawPayload);
      expect([image.width, image.height]).toEqual([768, 1536]);
      const large = await store.importAsset({
        bytes: createCanvas(5000, 1000).toBuffer("image/png"),
        name: "panorama.png",
      });
      expect(
        (
          await app.inject({
            url: `/api/assets/${large.id}/thumbnail`,
            headers,
          })
        ).statusCode,
      ).toBe(200);
    } finally {
      await app.close();
    }
  });
  it("imports exact bytes, edits one project and returns revision-matched preview pixels", async () => {
    const root = await mkdtemp(join(tmpdir(), "form-api-"));
    const { app, token } = await buildApp({ root, port: 4317 });
    const headers = { authorization: `Bearer ${token}` };
    try {
      const c = createCanvas(80, 60);
      const bytes = c.toBuffer("image/png");
      const upload = await app.inject({
        method: "POST",
        url: "/api/assets",
        headers,
        payload: { name: "original.png", base64: bytes.toString("base64") },
      });
      expect(upload.statusCode).toBe(200);
      const asset = upload.json();
      const created = await app.inject({
        method: "POST",
        url: "/api/projects",
        headers,
        payload: { assetId: asset.id, name: "Test" },
      });
      expect(created.statusCode).toBe(200);
      const p = created.json();
      const edit = await app.inject({
        method: "POST",
        url: `/api/projects/${p.id}/commands`,
        headers,
        payload: {
          revision: 0,
          commands: [{ type: "set-style", mode: "cyanotype" }],
        },
      });
      expect(edit.json().revision).toBe(1);
      const preview = await app.inject({
        url: `/api/projects/${p.id}/preview?width=80`,
        headers,
      });
      expect(preview.statusCode).toBe(200);
      expect(preview.headers["x-project-revision"]).toBe("1");
      expect(preview.rawPayload.subarray(1, 4).toString()).toBe("PNG");
      const stale = await app.inject({
        method: "POST",
        url: `/api/projects/${p.id}/commands`,
        headers,
        payload: { revision: 0, commands: [{ type: "rename", name: "Stale" }] },
      });
      expect(stale.statusCode).toBe(409);
    } finally {
      await app.close();
    }
  });
  it("rejects cross-site access and unauthenticated filesystem imports", async () => {
    const { app, token } = await buildApp({
      root: await mkdtemp(join(tmpdir(), "form-origin-")),
      port: 4317,
    });
    try {
      const bad = await app.inject({
        url: "/api/session",
        headers: { origin: "https://evil.example" },
      });
      expect(bad.statusCode).toBe(403);
      const devOrigin = await app.inject({
        url: "/api/session",
        headers: { origin: "http://127.0.0.1:4318" },
      });
      expect(devOrigin.statusCode).toBe(403);
      const session = await app.inject({ url: "/api/session" });
      const cookie = session.cookies[0];
      expect(cookie.name).toBe("form_session_4317");
      expect(cookie.httpOnly).toBe(true);
      const permitted = await app.inject({
        url: "/api/projects",
        cookies: { [cookie.name]: cookie.value },
      });
      expect(permitted.statusCode).toBe(200);
      const noauth = await app.inject({
        method: "POST",
        url: "/api/assets",
        payload: { path: "C:/private.jpg" },
      });
      expect(noauth.statusCode).toBe(401);
      const hostile = await app.inject({
        url: "/api/projects",
        headers: {
          origin: "https://evil.example",
          authorization: `Bearer ${token}`,
        },
      });
      expect(hostile.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
