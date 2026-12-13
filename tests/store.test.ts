import { describe, it, expect } from "vitest";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createCanvas } from "@napi-rs/canvas";
import { StudioStore } from "../src/server/store.js";
import { createProject, encodeRecipe } from "../src/shared/project.js";
it("applies look recipes to the existing sources and invalidates a foreign bound depth map", async () => {
  const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-recipe-inputs-")),
    ).init(),
    c = createCanvas(12, 12);
  c.getContext("2d").fillRect(0, 0, 12, 12);
  const a = await store.importAsset({
    bytes: c.toBuffer("image/png"),
    name: "Actual attached image.png",
  });
  const p = await store.create(a.id),
    look = createProject("different-original");
  look.nodes[0].mode = "gradient";
  delete look.nodes[0].assetId;
  look.nodes[0].params = { color1: "#123456", color2: "#fedcba" };
  look.nodes[1].processing = {
    depth: {
      enabled: true,
      assetId: "foreign-map",
      sourceAssetId: "different-original",
    },
  } as any;
  const restored = await store.applyRecipe(p.id, encodeRecipe(look), 0);
  expect(restored.nodes[0].assetId).toBe(a.id);
  expect(restored.nodes[0].mode).toBeUndefined();
  expect(restored.nodes[1].processing!.depth!.enabled).toBe(false);
  expect((await store.getAsset(a.id)).sha256).toBe(a.sha256);
});
describe("original assets and saved projects", () => {
  it("portable projects retain depth maps and generated-source lineage including original and reference bytes", async () => {
    const store = await new StudioStore(
      await mkdtemp(join(tmpdir(), "form-portable-all-")),
    ).init();
    const make = async (
      colour: string,
      role: "source" | "reference" = "source",
    ) => {
      const c = createCanvas(16, 16);
      c.getContext("2d").fillStyle = colour;
      c.getContext("2d").fillRect(0, 0, 16, 16);
      return store.importAsset({
        bytes: c.toBuffer("image/png"),
        name: "asset.png",
        role,
      });
    };
    const original = await make("#ff0000"),
      reference = await make("#00ff00", "reference"),
      generated = await make("#0000ff"),
      depth = await make("#888888");
    await store.recordDerivation(generated.id, {
      jobId: "fixture-generation",
      task: "generate",
      model: "explicit-test-model",
      sourceAssetId: original.id,
      sourceHash: original.sha256,
      references: [{ assetId: reference.id, sha256: reference.sha256 }],
      nativeWidth: 16,
      nativeHeight: 16,
      width: 16,
      height: 16,
      upscaled: false,
      createdAt: new Date().toISOString(),
    });
    let p = await store.create(generated.id);
    p = await store.update(
      p.id,
      [
        {
          type: "set-processing",
          nodeId: "style",
          settings: {
            depth: {
              enabled: true,
              assetId: depth.id,
              sourceAssetId: generated.id,
              sourceHash: generated.sha256,
            },
          },
        },
      ],
      0,
    );
    const portable = await store.portable(p);
    expect(new Set(portable.assets.map((a) => a.id))).toEqual(
      new Set([original.id, reference.id, generated.id, depth.id]),
    );
    const other = await new StudioStore(
        await mkdtemp(join(tmpdir(), "form-restored-all-")),
      ).init(),
      restored = await other.importPortable(portable);
    expect(
      (await other.getAsset(generated.id)).derivations?.[0].sourceHash,
    ).toBe(original.sha256);
    expect((await other.getAsset(depth.id)).sha256).toBe(depth.sha256);
    expect(restored.nodes[1].processing?.depth?.sourceAssetId).toBe(
      generated.id,
    );
  });
  it("retains exact source bytes after the temporary attachment changes", async () => {
    const root = await mkdtemp(join(tmpdir(), "form-store-"));
    const c = createCanvas(80, 60);
    c.getContext("2d").fillRect(0, 0, 80, 60);
    const bytes = c.toBuffer("image/png");
    const temp = join(root, "attachment.png");
    await writeFile(temp, bytes);
    const store = new StudioStore(root);
    const a = await store.importAsset({ path: temp, role: "source" });
    expect(a.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(await readFile(a.path)).toEqual(bytes);
    const p = await store.create(a.id, "My photograph");
    await writeFile(temp, "expired");
    const reopened = await new StudioStore(root).get(p.id);
    expect(reopened.nodes.find((n: any) => n.type === "source")!.assetId).toBe(
      a.id,
    );
    expect(await readFile(a.path)).toEqual(bytes);
    const ref = await store.importAsset({
      bytes,
      name: "reference.png",
      role: "reference",
    });
    expect(ref.role).toBe("reference");
    expect((await store.get(p.id)).nodes[0].assetId).toBe(a.id);
  });
  it("serializes concurrent writes so stale agents cannot overwrite manual changes", async () => {
    const root = await mkdtemp(join(tmpdir(), "form-race-"));
    const store = new StudioStore(root);
    const p = await store.create();
    const results = await Promise.allSettled([
      store.update(p.id, [{ type: "rename", name: "A" }], 0),
      store.update(p.id, [{ type: "rename", name: "B" }], 0),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await store.get(p.id)).revision).toBe(1);
  });
});

it("never substitutes historical images for an unconnected project with no source", async () => {
  const store = await new StudioStore(
    await mkdtemp(join(tmpdir(), "ascii-empty-")),
  ).init();
  const p = await store.create();
  await expect(store.connectedPreview(p.id)).rejects.toThrow(
    /No connected version/,
  );
  await expect(store.history(p.id, "restore-connected", 0)).rejects.toThrow(
    /No connected version/,
  );
  expect(await store.get(p.id)).toEqual(p);
});
