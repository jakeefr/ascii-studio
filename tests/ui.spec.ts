import { test, expect } from "@playwright/test";
import { createCanvas } from "@napi-rs/canvas";
import { exportGlyphs } from "../src/engine/glyphs.js";
test("Generative examples switch subjects while quick inference keeps the actual project picture", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const projects = await (await page.request.get("/api/projects")).json(),
    before = projects[0],
    assetId = before.nodes.find((n: any) => n.type === "source").assetId;
  await page.getByRole("button", { name: "Generative", exact: true }).click();
  const subjects = page.getByRole("combobox", {
    name: "Preview on",
    exact: true,
  });
  await expect(subjects.locator("option")).toHaveCount(4);
  await subjects.selectOption("form");
  await page
    .getByRole("textbox", { name: "Search generative styles", exact: true })
    .fill("Bit Press");
  const tile = page.getByRole("button", {
    name: "Use Bit Press preset",
    exact: true,
  });
  await expect(tile.locator("img")).toHaveAttribute(
    "src",
    "/generative/form/1bit-dither.png",
  );
  await tile.click();
  const requested = page.waitForRequest(
    (r) => r.url().endsWith("/ai/jobs") && r.method() === "POST",
  );
  await page
    .getByRole("button", { name: "Quick model preview", exact: true })
    .click();
  expect((await requested).postDataJSON()).toMatchObject({
    assetId,
    preview: true,
    presetId: "1bit-dither",
  });
  await expect(page.getByTestId("inference-result")).toContainText(
    "Quick preview",
    { timeout: 30000 },
  );
  const after = await (
    await page.request.get("/api/projects/" + before.id)
  ).json();
  expect(after.revision).toBe(before.revision);
  expect(after.nodes.find((n: any) => n.type === "source").assetId).toBe(
    assetId,
  );
});
test("Narrow windows retain a large canvas and open properties as a drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 780, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await expect(
    page.getByRole("complementary", { name: "Compact styles", exact: true }),
  ).toBeVisible();
  expect(
    (await page.getByTestId("studio-preview").boundingBox())!.width,
  ).toBeGreaterThan(500);
  await page
    .getByRole("button", { name: "Toggle properties", exact: true })
    .click();
  const inspector = page.locator(".inspector");
  await expect(inspector).toBeVisible();
  expect((await inspector.boundingBox())!.width).toBeGreaterThan(290);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    780,
  );
});
test("Crop is drawn directly and distortion radius handles save real parameters", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Crop image", exact: true }).click();
  const crop = page.getByTestId("crop-canvas-editor");
  await expect(crop).toBeVisible();
  const rect = (await crop.boundingBox())!;
  await page.mouse.move(
    rect.x + rect.width * 0.15,
    rect.y + rect.height * 0.12,
  );
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width * 0.83,
    rect.y + rect.height * 0.87,
    { steps: 5 },
  );
  await page.mouse.up();
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r
        .request()
        .postDataJSON()
        ?.commands.some((c: any) => c.type === "set-crop"),
  );
  await page.getByRole("button", { name: "Apply crop", exact: true }).click();
  const cropped = await (await saved).json();
  expect(cropped.crop.x).toBeCloseTo(0.15, 1);
  expect(cropped.crop.w).toBeCloseTo(0.68, 1);
  await page.getByRole("button", { name: "Reset crop", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search styles", exact: true })
    .fill("Pinch");
  await page.getByRole("button", { name: "Pinch", exact: true }).click();
  const handle = page.getByRole("slider", {
    name: "Distortion radius handle",
    exact: true,
  });
  await expect(handle).toBeVisible();
  await handle.focus();
  const radiusSaved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r
        .request()
        .postDataJSON()
        ?.commands.some(
          (c: any) => c.type === "set-param" && c.key === "distort-radius",
        ),
  );
  await handle.press("ArrowLeft");
  const changed = await (await radiusSaved).json();
  expect(
    changed.nodes.find((n: any) => n.mode === "pinch").params["distort-radius"],
  ).toBe(99);
});
test("Style rail collapses into usable live thumbnails and source actions preserve the right state", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const divider = page.getByRole("separator", {
    name: "Resize styles and workspace",
    exact: true,
  });
  await divider.dblclick();
  const mini = page.getByRole("complementary", {
    name: "Compact styles",
    exact: true,
  });
  await expect(mini).toBeVisible();
  expect((await mini.boundingBox())!.width).toBeGreaterThanOrEqual(70);
  expect((await mini.boundingBox())!.width).toBeLessThanOrEqual(74);
  await mini.getByRole("button", { name: "Duotone", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Duotone", exact: true }),
  ).toBeVisible();
  await divider.dblclick();
  await expect(
    page.getByRole("textbox", { name: "Search styles", exact: true }),
  ).toBeVisible();
  const change = async (name: string) => {
    const saved = page.waitForResponse(
      (r) => r.url().endsWith("/commands") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name, exact: true }).click();
    return (await saved).json();
  };
  let before = (await (await page.request.get("/api/projects")).json())[0];
  const source = (p: any) =>
      p.nodes.find((n: any) => n.type === "source").assetId,
    style = (p: any) => p.nodes.find((n: any) => n.type === "style").mode;
  const shuffled = await change("Shuffle");
  expect(source(shuffled)).not.toBe(source(before));
  expect(style(shuffled)).toBe(style(before));
  const restyled = await change("Restyle");
  expect(source(restyled)).toBe(source(shuffled));
  expect(style(restyled)).not.toBe(style(shuffled));
  const inspired = await change("Inspire");
  expect(source(inspired)).not.toBe(source(restyled));
  expect(style(inspired)).not.toBe(style(restyled));
  expect(
    inspired.nodes.find((n: any) => n.type === "style").processing.color.preset,
  ).not.toBe("none");
});
test("Text supports real font upload, rich styling and direct drag with saved coordinates", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Typeface", exact: true })
    .selectOption("Georgia");
  await page
    .getByRole("slider", { name: "Tracking", exact: true })
    .press("ArrowRight");
  const fontResponse = page.waitForResponse(
    (r) => r.url().endsWith("/api/fonts") && r.request().method() === "POST",
  );
  const fontSaved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-text" &&
            String(c.text.font).startsWith("FormFont-"),
        ),
  );
  await page
    .getByLabel("Upload font", { exact: true })
    .setInputFiles("public/fonts/GeistMono.ttf");
  const font = await (await fontResponse).json();
  expect((await fontSaved).status()).toBe(200);
  const target = page.getByRole("button", { name: "Move text", exact: true }),
    box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    box.x + box.width / 2 - 80,
    box.y + box.height / 2 - 45,
    { steps: 8 },
  );
  const moved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-text" &&
            c.text.x !== undefined &&
            c.text.y !== undefined,
        ),
  );
  await page.mouse.up();
  await moved;
  await page.getByRole("button", { name: "Hide guides", exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Show guides", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Typeface", exact: true }),
  ).toHaveValue(font.family);
  const projects = await (await page.request.get("/api/projects")).json(),
    p = projects.find((p: any) => p.text.font === font.family);
  expect(p.text.x).toBeLessThan(50);
  expect(p.text.y).toBeLessThan(84);
  expect(p.text.tracking).toBe(1);
});
test("PNG exports hide stale downloads and recover look metadata without reapplying the filter to a render", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const search = page.getByRole("textbox", {
    name: "Search styles",
    exact: true,
  });
  await search.fill("Duotone");
  await page.getByRole("button", { name: "Duotone", exact: true }).click();
  await page
    .getByRole("button", { name: "Export", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  const download = page.getByRole("link", {
    name: "Download PNG",
    exact: true,
  });
  await expect(download).toBeVisible({ timeout: 30000 });
  const old = await download.getAttribute("href");
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  const changed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-param" &&
            c.key === "duotonePreset" &&
            c.value === "Rose",
        ),
  );
  await page
    .getByRole("combobox", { name: "Preset", exact: true })
    .selectOption("Rose");
  await changed;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/projects/*/export", async (route) => {
    await gate;
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Export", exact: true })
    .first()
    .click();
  await expect(download).toHaveCount(0);
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  try {
    await expect(download).toHaveCount(0);
  } finally {
    release();
  }
  await expect(download).toBeVisible({ timeout: 30000 });
  await expect(download).not.toHaveAttribute("href", old!);
  const png = await (
    await page.request.get((await download.getAttribute("href"))!)
  ).body();
  const { readPngRecipe } = await import("../src/server/png-recipe.js"),
    { decodeRecipe } = await import("../src/shared/project.js");
  expect(
    decodeRecipe(readPngRecipe(png)!).nodes.find((n) => n.type === "style")
      ?.params.duotonePreset,
  ).toBe("Rose");
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.locator("input[type=file]").first().setInputFiles({
    name: "Roundtrip.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(
    page.getByRole("button", { name: "Roundtrip", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  const projects = await (await page.request.get("/api/projects")).json(),
    p = projects.find((p: any) => p.name === "Roundtrip");
  expect(p.nodes.find((n: any) => n.type === "style").enabled).toBe(false);
  await page.getByRole("button", { name: "Library", exact: true }).click();
  const library = page.getByRole("dialog", {
    name: "Your library",
    exact: true,
  });
  for (const label of ["Photos", "Renders", "Videos", "Recipes"])
    await expect(
      library.getByRole("button", { name: label, exact: true }),
    ).toBeVisible();
  await library.getByRole("button", { name: "Recipes", exact: true }).click();
  await expect(
    library.getByRole("button", { name: /Roundtrip look/ }),
  ).toBeVisible();
  await library.getByRole("button", { name: "Exports", exact: true }).click();
  const exported = library.locator("a.export-card").first();
  await expect(exported).toBeVisible();
  const thumb = exported.locator("img");
  await expect
    .poll(() => thumb.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect((await thumb.boundingBox())!.width).toBeLessThan(
    (await library.boundingBox())!.width / 2,
  );
  await library.getByRole("button", { name: "Renders", exact: true }).click();
  const roundtrip = library
    .locator(".library-card")
    .filter({ hasText: "Roundtrip.png" });
  const reopened = page.waitForResponse(
    (r) => r.url().endsWith("/commands") && r.request().method() === "POST",
  );
  await roundtrip.getByRole("button", { name: "Use source" }).click();
  expect(
    (await (await reopened).json()).nodes.find((n: any) => n.type === "style")
      .enabled,
  ).toBe(false);
  await expect(library).toHaveCount(0);
});
test("Expanded styles expose real presets and persistent custom gradient stops", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const search = page.getByRole("textbox", {
    name: "Search styles",
    exact: true,
  });
  await search.fill("CRT Screen");
  await page.getByRole("button", { name: "CRT Screen", exact: true }).click();
  await page.getByRole("button", { name: "Trinitron", exact: true }).click();
  await expect(
    page.getByRole("slider", { name: "Curvature", exact: true }),
  ).toHaveAttribute("aria-valuenow", "16");
  await search.fill("Gradient Map");
  await page.getByRole("button", { name: "Gradient Map", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Preset", exact: true })
    .selectOption("custom");
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-processing" &&
            c.settings.color?.stops?.length === 3,
        ),
  );
  await page
    .getByRole("button", { name: "Add colour stop", exact: true })
    .click();
  expect((await saved).status()).toBe(200);
  await expect(
    page.getByLabel("Gradient stop 3 colour", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("Gradient stop 3 colour", { exact: true }),
  ).toBeVisible();
  const removed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-processing" &&
            c.settings.color?.stops?.length === 2,
        ),
  );
  await page
    .getByRole("button", { name: "Remove gradient stop 2", exact: true })
    .click();
  expect((await removed).status()).toBe(200);
  await page
    .getByRole("button", { name: "Reset this look", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Preset", exact: true }),
  ).toHaveValue("inferno");
});
test("Flow exposes Color, Blur and Shape nodes and exports a connected shape generator", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  const add = page.getByLabel("Add node", { exact: true });
  for (const type of ["color", "blur", "shape"])
    await expect(add.locator(`option[value="${type}"]`)).toHaveCount(1);
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) => c.type === "add-node" && c.node.type === "shape",
        ),
  );
  await add.selectOption("shape");
  const project = await (await saved).json(),
    id = project.nodes.at(-1).id;
  const card = page.locator(`.react-flow__node[data-id="${id}"]`);
  await card
    .getByRole("button", { name: "Node settings", exact: true })
    .click();
  const changed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) => c.type === "set-shape" && c.shape.kind === "star",
        ),
  );
  await card
    .getByRole("combobox", { name: "Shape kind", exact: true })
    .selectOption("star");
  expect((await changed).status()).toBe(200);
  const connected = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some((c: any) => c.type === "connect" && c.source === id),
  );
  await card.locator(".react-flow__handle.source").click();
  await page
    .locator('.react-flow__node[data-id="output"] .react-flow__handle.target')
    .click();
  expect((await connected).status()).toBe(200);
  const response = await page.request.get(
    `/api/projects/${project.id}/preview?width=320`,
  );
  expect(response.status()).toBe(200);
  const { loadImage, createCanvas } = await import("@napi-rs/canvas"),
    image = await loadImage(await response.body()),
    canvas = createCanvas(image.width, image.height),
    x = canvas.getContext("2d");
  x.drawImage(image, 0, 0);
  expect(x.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  expect(
    x.getImageData(
      Math.floor(image.width / 2),
      Math.floor(image.height / 2),
      1,
      1,
    ).data[3],
  ).toBe(255);
  await page
    .getByRole("button", { name: "Export", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  const download = page.getByRole("link", {
    name: "Download PNG",
    exact: true,
  });
  await expect(download).toBeVisible({ timeout: 30000 });
  const artifact = await page.request.get(
    (await download.getAttribute("href"))!,
  );
  expect(artifact.status()).toBe(200);
  const exported = await loadImage(await artifact.body()),
    e = createCanvas(exported.width, exported.height).getContext("2d");
  e.drawImage(exported, 0, 0);
  expect(e.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  expect(
    e.getImageData(
      Math.floor(exported.width / 2),
      Math.floor(exported.height / 2),
      1,
      1,
    ).data[3],
  ).toBe(255);
  await page.reload();
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  const reopened = page.locator(`.react-flow__node[data-id="${id}"]`);
  await reopened
    .getByRole("button", { name: "Node settings", exact: true })
    .click();
  await expect(
    reopened.getByRole("combobox", { name: "Shape kind", exact: true }),
  ).toHaveValue("star");
  await page
    .getByRole("textbox", { name: "Search styles", exact: true })
    .fill("Characters");
  const picked = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            (c.type === "set-style" && c.mode === "characters") ||
            (c.type === "add-node" && c.node.mode === "characters"),
        ),
  );
  await page.getByRole("button", { name: "Characters", exact: true }).click();
  const styled = await (await picked).json(),
    activeStyle = styled.edges.find((e: any) => e.target === "output")?.source;
  expect(styled.nodes.find((n: any) => n.id === activeStyle)?.type).toBe(
    "style",
  );
  await page.screenshot({ path: "test-results/ascii-studio-flow-shape.png" });
  const latest = await (
    await page.request.get("/api/projects/" + project.id)
  ).json();
  const previous = project.edges.find((e: any) => e.target === "output");
  expect(
    (
      await page.request.post(`/api/projects/${project.id}/commands`, {
        data: {
          revision: latest.revision,
          commands: [
            ...(activeStyle !== "style"
              ? [{ type: "remove-node", nodeId: activeStyle }]
              : []),
            { type: "remove-node", nodeId: id },
            {
              type: "connect",
              source: previous.source,
              target: "output",
              port: previous.port,
            },
          ],
        },
      })
    ).status(),
  ).toBe(200);
});
test("Flow edits node controls and a separate output canvas directly inside cards", async ({
  page,
}) => {
  let releaseWidth!: () => void;
  const widthGate = new Promise<void>((resolve) => {
    releaseWidth = resolve;
  });
  await page.route("**/api/projects/*/commands", async (route) => {
    const commands = route.request().postDataJSON()?.commands || [];
    if (
      commands.some(
        (c: any) =>
          c.type === "set-output-settings" && c.settings.width === 640,
      )
    )
      await widthGate;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  const style = page.locator('.react-flow__node[data-id="style"]');
  await expect(
    style.getByRole("button", { name: "Node settings", exact: true }),
  ).toBeVisible();
  await style
    .getByRole("button", { name: "Node settings", exact: true })
    .click();
  await expect(style.locator(".range-field").first()).toBeVisible();
  const added = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) => c.type === "add-node" && c.node.type === "output",
        ),
  );
  await page.getByLabel("Add node", { exact: true }).selectOption("output");
  const addedProject = await (await added).json();
  const outputId = addedProject.nodes.at(-1).id;
  const output = page.locator(`.react-flow__node[data-id="${outputId}"]`);
  await output
    .getByRole("button", { name: "Node settings", exact: true })
    .click();
  await output
    .getByRole("spinbutton", { name: "Output width", exact: true })
    .fill("640");
  const widthSaved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-output-settings" && c.settings.width === 640,
        ),
  );
  await output
    .getByRole("spinbutton", { name: "Output width", exact: true })
    .press("Tab");
  await output
    .getByRole("spinbutton", { name: "Output height", exact: true })
    .fill("360");
  releaseWidth();
  expect((await widthSaved).status()).toBe(200);
  await expect(
    output.getByRole("spinbutton", { name: "Output height", exact: true }),
  ).toHaveValue("360");
  const heightSaved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      r.request().method() === "POST" &&
      r
        .request()
        .postDataJSON()
        .commands.some(
          (c: any) =>
            c.type === "set-output-settings" && c.settings.height === 360,
        ),
  );
  await output
    .getByRole("spinbutton", { name: "Output height", exact: true })
    .press("Tab");
  expect((await heightSaved).status()).toBe(200);
  await expect(
    output.getByRole("spinbutton", { name: "Output width", exact: true }),
  ).toHaveValue("640");
  await page.reload();
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  const saved = page.locator(`.react-flow__node[data-id="${outputId}"]`);
  await saved
    .getByRole("button", { name: "Node settings", exact: true })
    .click();
  await expect(
    saved.getByRole("spinbutton", { name: "Output height", exact: true }),
  ).toHaveValue("360");
});
test("Visualize browses all layouts, keeps artwork dimensions and exports the selected composition", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Visualize", exact: true }).click();
  const stage = page.getByRole("dialog", {
    name: "Visualize artwork",
    exact: true,
  });
  await expect(stage).toBeVisible();
  await expect(
    stage.getByRole("button", { name: /Select layout / }),
  ).toHaveCount(47);
  await stage
    .getByRole("button", {
      name: "Select layout Story, announcement",
      exact: true,
    })
    .click();
  await expect(stage.getByTestId("layout-preview")).toHaveAttribute(
    "src",
    /layout=story/,
  );
  await page.keyboard.press("ArrowRight");
  await expect(stage.getByTestId("layout-preview")).toHaveAttribute(
    "src",
    /layout=video-thumbnail/,
  );
  await page.keyboard.press("ArrowLeft");
  await stage
    .getByRole("button", { name: "Export layout", exact: true })
    .click();
  const download = stage.getByRole("link", {
    name: "Download PNG",
    exact: true,
  });
  await expect(download).toBeVisible({ timeout: 30000 });
  const bytes = await (
    await page.request.get((await download.getAttribute("href"))!)
  ).body();
  const { loadImage } = await import("@napi-rs/canvas");
  const image = await loadImage(bytes);
  expect([image.width, image.height]).toEqual([1080, 1920]);
  await stage
    .getByRole("button", { name: "Back to editor", exact: true })
    .click();
  await expect(stage).toHaveCount(0);
  await page.getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(page.getByTestId("layout-preview")).toHaveAttribute(
    "src",
    /layout=story/,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("studio-preview")).toBeVisible();
});
test("an idle Generative panel receives jobs started outside the UI using a simulated worker", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Generative", exact: true }).click();
  const projects = await (await page.request.get("/api/projects")).json();
  const assets = await (await page.request.get("/api/assets")).json();
  const source = assets.find(
    (a: any) =>
      a.kind === "image" &&
      a.role === "source" &&
      projects.some((p: any) => p.nodes.some((n: any) => n.assetId === a.id)),
  );
  // Select an explicit project so the external job uses the panel's current source.
  const project = projects.find((p: any) =>
    p.nodes.some((n: any) => n.assetId === source.id),
  );
  await page.goto("/?project=" + project.id);
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  await page.getByRole("button", { name: "Generative", exact: true }).click();
  const prompt = "External chat request: keep the exact attached landscape.";
  const response = await page.request.post("/api/ai/jobs", {
    data: {
      task: "generate",
      assetId: source.id,
      prompt,
      seed: 145,
      size: "1k",
    },
  });
  expect(response.status()).toBe(200);
  const started = await response.json();
  let completed: any;
  await expect
    .poll(async () => {
      completed = await (
        await page.request.get("/api/ai/jobs/" + started.id)
      ).json();
      return completed.status;
    })
    .toBe("complete");
  await expect(
    page.getByAltText("Actual local generation result"),
  ).toHaveAttribute("src", completed.result.url, { timeout: 15000 });
  await expect(page.getByTestId("inference-result")).toContainText(prompt);
});
test("Generative UI sends the actual source and opens the saved result using a simulated test worker", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Generative", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Generation prompt", exact: true })
    .fill("Quiet blue print. Keep the supplied picture.");
  const request = page.waitForRequest(
    (r) => r.url().endsWith("/ai/jobs") && r.method() === "POST",
  );
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const data = (await request).postDataJSON();
  expect(data.assetId).toBeTruthy();
  expect(data.prompt).toContain("Keep the supplied picture");
  await expect(page.getByAltText("Actual local generation result")).toBeVisible(
    { timeout: 20000 },
  );
  await page.getByRole("button", { name: "Open result", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Generated study", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  const projects = await (await page.request.get("/api/projects")).json(),
    resultProject = projects.find((p: any) => p.name === "Generated study");
  expect(resultProject).toBeTruthy();
  expect(resultProject.nodes.find((n: any) => n.type === "style").enabled).toBe(
    false,
  );
  const assets = await (await page.request.get("/api/assets")).json(),
    generated = assets.find(
      (a: any) =>
        a.id ===
        resultProject.nodes.find((n: any) => n.type === "source").assetId,
    );
  expect(generated.derivations[0].sourceAssetId).toBe(data.assetId);
});
test("shared property panels save colour, lights and a painted mask without a terminal", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Gradient Map", exact: true })
    .selectOption("ice");
  await page.getByRole("button", { name: "Lights", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Enable Lights", exact: true })
    .click();
  const editor = page.getByTestId("canvas-editor");
  await expect(editor).toBeVisible();
  await editor.click({ position: { x: 120, y: 100 } });
  await expect(page.getByText("1 / 4 lights", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mask", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Enable Mask", exact: true })
    .click();
  await page.getByLabel("Mask tool", { exact: true }).selectOption("rectangle");
  await expect(page.getByLabel("Mask tool", { exact: true })).toHaveValue(
    "rectangle",
  );
  const box = await editor.boundingBox();
  await page.mouse.move(box!.x + 40, box!.y + 40);
  await page.mouse.down();
  await page.mouse.move(box!.x + 160, box!.y + 130);
  await page.mouse.up();
  await expect(page.getByText("1 mask shapes", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Mask", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Enable Mask", exact: true }),
  ).toBeChecked();
  await expect(page.getByText("1 mask shapes", { exact: true })).toBeVisible();
});
test("HTML glyph exports keep wide Unicode in fixed grid cells", async ({
  page,
}) => {
  await page.setContent(
    exportGlyphs(
      {
        cols: 2,
        rows: 1,
        cellWidth: 10,
        cellHeight: 16,
        fontSize: 16,
        background: "transparent",
        cells: [
          { char: "猫", color: "#ffffff", alpha: 1 },
          { char: "A", color: "#ffffff", alpha: 1 },
        ],
      },
      "html",
      {},
    ),
  );
  const first = await page.locator("pre span").nth(0).boundingBox(),
    second = await page.locator("pre span").nth(1).boundingBox();
  expect(second!.x - first!.x).toBeCloseTo(10, 1);
  expect(first!.height).toBeCloseTo(16, 1);
});
test("Studio and Flow preserve the source, edit a real image and export", async ({
  page,
}) => {
  const errors: string[] = [];
  const studyName = `Browser source ${Date.now()}`;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const c = createCanvas(320, 240),
    x = c.getContext("2d"),
    g = x.createLinearGradient(0, 0, 320, 240);
  g.addColorStop(0, "#e5c892");
  g.addColorStop(1, "#113b46");
  x.fillStyle = g;
  x.fillRect(0, 0, 320, 240);
  x.fillStyle = "#e79850";
  x.fillRect(80, 70, 130, 100);
  await page.getByTestId("media-import").setInputFiles({
    name: studyName + ".png",
    mimeType: "image/png",
    buffer: c.toBuffer("image/png"),
  });
  await expect(
    page.getByRole("button", { name: studyName, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cyanotype", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cyanotype", exact: true }).click();
  await expect(page.getByTestId("selected-style")).toHaveText("Cyanotype");
  await expect(
    page.getByRole("slider", { name: "Sun Time", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  await expect(page.getByTestId("flow-canvas")).toBeVisible();
  await expect(page.getByText("Source media", { exact: true })).toBeVisible();
  await page.getByLabel("Add node", { exact: true }).selectOption("effect");
  await expect(page.getByTestId("selected-style")).toHaveText("Film grain");
  await page.getByRole("button", { name: "Fit content", exact: true }).click();
  const effect = page
    .locator(".react-flow__node")
    .filter({ hasText: "Post effect" });
  const effectId = await effect.getAttribute("data-id");
  async function connect(source: string, target: string) {
    const saved = page.waitForResponse(
      (r) => r.url().endsWith("/commands") && r.request().method() === "POST",
      { timeout: 5000 },
    );
    await page
      .locator(
        `.react-flow__node[data-id="${source}"] .react-flow__handle.source`,
      )
      .click();
    await page
      .locator(
        `.react-flow__node[data-id="${target}"] .react-flow__handle.target`,
      )
      .click();
    expect((await saved).status()).toBe(200);
  }
  await connect("style", effectId!);
  await connect(effectId!, "output");
  await effect.locator("header").click();
  await page
    .getByRole("button", { name: "Remove selected node", exact: true })
    .click();
  await expect(effect).toHaveCount(0);
  await page.getByLabel("Add node", { exact: true }).selectOption("source");
  const sourceChoice = page.getByLabel("Source media", { exact: true });
  await expect(sourceChoice).toBeVisible();
  const retained = await (await page.request.get("/api/assets")).json();
  const another = retained.find(
    (a: any) =>
      a.role === "source" &&
      a.kind === "image" &&
      a.id !== retained.find((a: any) => a.name.includes("Browser source"))?.id,
  );
  await sourceChoice.selectOption(another.id);
  await expect(sourceChoice).toHaveValue(another.id);
  await page.getByLabel("Add node", { exact: true }).selectOption("output");
  await expect(
    page.getByRole("button", { name: "Use this output", exact: true }),
  ).toBeVisible();
  const newOutput = page
      .locator(".react-flow__node")
      .filter({ hasText: "Output" })
      .last(),
    newOutputId = await newOutput.getAttribute("data-id");
  await page.getByRole("button", { name: "Fit content", exact: true }).click();
  await connect("style", newOutputId!);
  await page
    .getByRole("button", { name: "Use this output", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Active output", exact: true }),
  ).toBeDisabled();
  await page.locator('.react-flow__node[data-id="style"] header').click();
  await page.getByRole("tab", { name: "Studio", exact: true }).click();
  await expect(page.getByTestId("selected-style")).toHaveText("Cyanotype");
  await page.getByRole("slider", { name: "Sun Time", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Effect stack", exact: true }).click();
  await page.getByLabel("Add effect", { exact: true }).selectOption("grain");
  await expect(page.getByLabel("Enable grain")).toBeVisible();
  await page
    .getByRole("button", { name: "Remove effect", exact: true })
    .click();
  await expect(page.getByLabel("Enable grain")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  await expect(page.getByTestId("selected-style")).toHaveText("Cyanotype");
  await page.screenshot({ path: "test-results/ascii-studio-desktop.png" });
  await page.getByRole("button", { name: "Text overlay", exact: true }).click();
  const words = page.getByLabel("Text content");
  await words.fill("Manual first");
  const firstSave = page.waitForResponse(
    (r) => r.url().endsWith("/commands") && r.request().method() === "POST",
  );
  await page.getByText("Say something.", { exact: true }).click();
  await firstSave;
  const projects = await (await page.request.get("/api/projects")).json(),
    projectId = projects.find((p: any) => p.name === studyName).id;
  async function externalText(content: string) {
    const current = await (
      await page.request.get("/api/projects/" + projectId)
    ).json();
    const response = await page.request.post(
      `/api/projects/${projectId}/commands`,
      {
        data: {
          revision: current.revision,
          commands: [{ type: "set-text", text: { content } }],
        },
      },
    );
    expect(response.status()).toBe(200);
  }
  await externalText("From chat");
  await expect(words).toHaveValue("From chat");
  await words.fill("Unsaved draft");
  await externalText("Newer chat words");
  await expect(
    page.getByText(
      "Text changed in chat while you were typing. Choose which version to keep.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByText("Say something.", { exact: true }).click();
  expect(
    (await (await page.request.get("/api/projects/" + projectId)).json()).text
      .content,
  ).toBe("Newer chat words");
  await page
    .getByRole("button", { name: "Use chat text", exact: true })
    .click();
  await expect(words).toHaveValue("Newer chat words");
  await page.getByRole("button", { name: "Animation", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Animate look", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", { name: "Animate look", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("slider", { name: "Preview time", exact: true })
    .press("ArrowRight");
  await page
    .getByRole("button", { name: "Export", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("dialog", { name: "Export artwork" }),
  ).toBeVisible();
  const exportRequest = page.waitForRequest(
    (r) => r.url().endsWith("/export") && r.method() === "POST",
  );
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  expect((await exportRequest).postDataJSON().time).toBeGreaterThan(0);
  await expect(
    page.getByRole("link", { name: "Download PNG", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PNG", exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  expect(errors).toEqual([]);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.setViewportSize({ width: 760, height: 900 });
  await page.screenshot({ path: "test-results/ascii-studio-narrow.png" });
});

test("Compare, filtering and phone drawers work without saving edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  const projects = async () => (await page.request.get("/api/projects")).json();
  const before = await projects();
  await page.getByRole("button", { name: "Toggle styles" }).click();
  const categories = page.getByLabel("Filter by category");
  await categories.selectOption({ label: "Glass" });
  await expect(
    page.getByRole("button", { name: "Frosted Glass", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Characters", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Collapse styles" }).click();
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search styles", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Toggle properties" }).click();
  await expect(page.locator(".inspector")).toBeVisible();
  await page.getByRole("button", { name: "Collapse properties" }).click();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const divider = page.getByRole("slider", { name: "Before and after split" });
  await expect(page.getByAltText("Original source")).toHaveJSProperty(
    "complete",
    true,
  );
  await expect
    .poll(() =>
      page
        .getByAltText("Original source")
        .evaluate((el) => (el as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await divider.press("ArrowRight");
  await expect(divider).toHaveValue("51");
  await page.keyboard.press("Escape");
  await expect(divider).toBeHidden();
  expect(await projects()).toEqual(before);
});

test("Motion paths and editable manual regions survive a reload", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  const select = async (name: string) => {
    await page.getByLabel("Search styles", { exact: true }).fill(name);
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByTestId("selected-style")).toHaveText(name);
  };
  const draw = async (x: number, y: number) => {
    const editor = page.getByTestId("canvas-editor");
    await expect(editor).toBeVisible();
    const box = (await editor.boundingBox())!;
    await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
    await page.mouse.down();
    await page.mouse.move(
      box.x + (x + 0.22) * box.width,
      box.y + (y + 0.2) * box.height,
      { steps: 10 },
    );
    await page.mouse.up();
  };
  await select("Motion Blur");
  await draw(0.16, 0.22);
  await expect(page.locator(".motion-path-guide")).toBeAttached();
  await select("Specimen");
  await page.getByText("Manual Boxes", { exact: true }).click();
  await draw(0.21, 0.26);
  const box = page.locator(".manual-regions rect").first();
  await expect(box).toBeVisible();
  const original = await box.getAttribute("x");
  await draw(0.32, 0.34);
  await expect(box).not.toHaveAttribute("x", original!);
  const moved = await box.getAttribute("x");
  await page.reload();
  await expect(box).toHaveAttribute("x", moved!);
  await box.press("Delete");
  await expect(box).toHaveCount(0);
});

test("accessibility settings persist, respect keyboard focus and work on mobile", async ({
  page,
}) => {
  await page.goto("/");
  const access = page.getByRole("button", { name: "Accessibility settings" });
  await expect(
    page.getByRole("link", { name: /Made by @jxkedevs/ }),
  ).toHaveAttribute("href", "https://twitter.com/jxkedevs");
  await access.click();
  const modal = page.getByRole("dialog", { name: "Accessibility" });
  for (const name of [
    /High contrast/,
    /Larger text/,
    /Reduce motion/,
    /Disable single-key/,
  ]) {
    await modal.getByRole("checkbox", { name }).check();
  }
  await page.keyboard.press("Escape");
  await expect(access).toBeFocused();
  await page.reload();
  const studio = page.getByRole("tab", { name: "Studio", exact: true });
  await studio.focus();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await studio.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Flow", exact: true }),
  ).toBeFocused();
  await expect(page.getByTestId("flow-canvas")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await access.click();
  await expect(modal.locator("input:checked")).toHaveCount(4);
  await expect(modal.getByRole("link", { name: /jxkedevs/ })).toBeVisible();
  expect(
    await page
      .locator(".app-header")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("disconnected artwork stays centered on the minimap and can be restored and undone", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("tab", { name: "Studio", exact: true }),
  ).toBeVisible();
  const assets = await (await page.request.get("/api/assets")).json();
  const asset = assets.find(
    (a: any) => a.kind === "image" && a.role === "source",
  );
  const project = await (
    await page.request.post("/api/projects", {
      data: { assetId: asset.id, name: "Disconnected study" },
    })
  ).json();
  const url = "/api/projects/" + project.id;
  const removed = await page.request.post(url + "/commands", {
    data: {
      revision: project.revision,
      commands: [
        { type: "remove-node", nodeId: "style" },
        { type: "remove-node", nodeId: "source" },
      ],
    },
  });
  expect(removed.ok()).toBe(true);
  const blank = await removed.json();
  await page.goto("/?project=" + project.id);
  await expect(
    page.getByText("Last connected preview", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  const card = page.locator(".library-card").filter({ hasText: project.name });
  await expect(card).toContainText("Last connected preview");
  expect(
    await card
      .locator("img")
      .evaluate((img) => (img as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Flow", exact: true }).click();
  await page.getByRole("button", { name: "Fit content" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await expect
    .poll(async () => {
      const box = await page.locator(".react-flow__minimap").boundingBox();
      const marker = await page
        .locator(".react-flow__minimap-node")
        .boundingBox();
      if (!box || !marker) return Infinity;
      return Math.max(
        Math.abs(box.x + box.width / 2 - marker.x - marker.width / 2),
        Math.abs(box.y + box.height / 2 - marker.y - marker.height / 2),
      );
    })
    .toBeLessThan(2);
  expect((await (await page.request.get(url)).json()).revision).toBe(
    blank.revision,
  );
  await page
    .getByRole("button", { name: "Restore last connected version" })
    .click();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  await expect(
    page.getByText("Last connected preview", { exact: true }),
  ).toBeVisible();
});

test("rapid Restyle clicks use separate revisions, compare drags without editing, and Library changes survive reload", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Library")).toBeVisible();
  const photos = (await (await page.request.get("/api/assets")).json()).filter(
    (a: any) => a.role === "source" && a.kind === "image" && !a.renderedSource,
  );
  const created = await (
    await page.request.post("/api/projects", {
      data: { assetId: photos[0].id, name: "Toolbar checks" },
    })
  ).json();
  const projectUrl = "/api/projects/" + created.id;
  const current = async () => (await page.request.get(projectUrl)).json();
  await page.goto("/?project=" + created.id);
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/commands", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await button("Restyle").click();
    await button("Restyle").click();
  } finally {
    release();
  }
  await expect.poll(async () => (await current()).revision).toBe(2);
  const styles = (await (await page.request.get("/api/catalog")).json()).styles;
  expect((await current()).nodes[1].mode).toBe(styles[2].id);
  await button("Undo").click();
  await expect
    .poll(async () => (await current()).nodes[1].mode)
    .toBe(styles[1].id);
  const before = await current();
  await button("Compare").click();
  const split = page.getByRole("slider", { name: "Before and after split" });
  await expect(split).toBeVisible();
  const box = (await split.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  expect(Number(await split.inputValue())).toBeGreaterThan(75);
  await split.press("Home");
  await expect(split).toHaveValue("0");
  await split.press("End");
  await expect(split).toHaveValue("100");
  await expect(page.getByAltText("Original source")).toHaveCSS(
    "clip-path",
    "inset(0px 0% 0px 0px)",
  );
  await button("Compare before and after").click();
  await expect(split).toHaveCount(0);
  expect(await current()).toEqual(before);
  await button("Library").click();
  const library = page.getByRole("dialog", { name: "Your library" });
  await library.getByRole("button", { name: "Photos", exact: true }).click();
  const next = page.waitForResponse(
    (r) => r.url().endsWith("/api/projects") && r.request().method() === "POST",
  );
  await library.getByRole("button", { name: "Use source" }).first().click();
  const opened = await (await next).json();
  await expect(page).toHaveURL(new RegExp("project=" + opened.id));
  await page.reload();
  await expect(page.locator(".project-name")).toHaveText(opened.name);
  await button("Library").click();
  await library
    .locator(".library-card")
    .filter({ hasText: created.name })
    .click();
  await expect(page.locator(".project-name")).toHaveText(created.name);
  await expect(page).toHaveURL(new RegExp("project=" + created.id));
});
test("phone library tabs, retry and layout previews fit the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Library").click();
  const library = page.getByRole("dialog", { name: "Your library" });
  await expect(
    library.getByRole("button", { name: "Import" }),
  ).toBeInViewport();
  await library.getByRole("button", { name: "Videos", exact: true }).click();
  await expect(
    library.getByText("Import a video to use it as a source."),
  ).toBeVisible();
  await page.route(
    "**/api/exports",
    (r) =>
      r.fulfill({ status: 503, json: { error: "Export history unavailable" } }),
    { times: 1 },
  );
  await library.getByRole("button", { name: "Exports", exact: true }).click();
  await expect(library.getByRole("alert")).toContainText(
    "Export history unavailable",
  );
  await library.getByRole("button", { name: "Retry" }).click();
  await expect(library.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Visualize").click();
  const preview = page.getByTestId("layout-preview");
  await expect(preview).toBeVisible();
  expect((await preview.boundingBox())!.width).toBeGreaterThan(320);
  await button("Previous layout").click();
  await expect(page.locator(".visualize-count")).toHaveText("47 / 47");
  await expect(page.locator(".layout-tiles .active")).toBeInViewport();
  await button("Next layout").click();
  await expect(page.locator(".visualize-count")).toHaveText("1 / 47");
  await page.getByLabel("Layout scale").selectOption("2");
  await expect(page.locator(".visualize-header")).toContainText("4800 × 3000");
  await page.setViewportSize({ width: 844, height: 390 });
  const compact = page.getByRole("combobox", { name: "Choose layout" });
  await expect(compact.locator("option")).toHaveCount(47);
  await compact.selectOption("story");
  await expect(preview).toHaveAttribute("src", /layout=story/);
  await expect(button("Export layout")).toBeEnabled();
  await button("Back to editor").click();
  await expect(button("Visualize")).toBeFocused();
});

test("an agent can inspect and steer one tab without editing the project", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const list = async () => (await page.request.get("/api/workspaces")).json();
  await expect.poll(async () => (await list()).length).toBe(1);
  const [tab] = await list();
  const control = (patch: Record<string, unknown>, projectId = tab.projectId) =>
    page.request.post("/api/workspaces/" + tab.workspaceId, {
      data: { projectId, patch },
    });
  const before = await (await control({})).json();
  const state = await (
    await control({ view: "Studio", compare: true, split: 37 })
  ).json();
  expect(state).toMatchObject({
    compare: true,
    split: 37,
    revision: before.revision,
  });
  await expect(page.getByLabel("Before and after split")).toHaveValue("37");
  expect((await control({ nodeId: "unknown-node" })).ok()).toBe(false);
  expect((await control({ view: "Flow" }, "different-project")).ok()).toBe(
    false,
  );
  expect((await control({ view: "Flow" })).ok()).toBe(true);
  await expect(page.getByTestId("flow-canvas")).toBeVisible();
  const result = await (
    await control({ view: "Studio", dialog: "visualize" })
  ).json();
  expect(result).toMatchObject({
    revision: before.revision,
    compare: false,
    dialog: "visualize",
  });
  await expect(page.getByTestId("layout-preview")).toBeVisible();
});

test("create a looping ASCII background, scrub it and open a timed movie export", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Animation").click();
  await button("New ASCII background").click();
  await expect(button("Aurora")).toHaveAttribute("aria-pressed", "true");
  await button("Rain").click();
  await expect(button("Rain")).toHaveAttribute("aria-pressed", "true");
  const time = page.getByRole("slider", { name: "Preview time" });
  await expect(time).toHaveAttribute("max", "6");
  await button("Play preview").click();
  await expect
    .poll(async () => Number(await time.inputValue()))
    .toBeGreaterThan(0);
  await button("Pause preview").click();
  await time.press("Home");
  await expect(time).toHaveValue("0");
  await button("Export animation").click();
  await expect(button("Export MP4")).toBeEnabled();
  await button("1080p").click();
  await expect(button("1080p")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1920 × 1080 px", { exact: true })).toBeVisible();
  const acceleration = page.getByRole("combobox", { name: "Acceleration" });
  await expect(acceleration).toHaveValue("auto");
  await acceleration.selectOption("gpu");
  await expect(
    page.getByRole("combobox", { name: "Loop length", exact: true }),
  ).toHaveValue("6");
  await button("GIF").click();
  await expect(button("Export GIF")).toBeEnabled();
  await expect(acceleration).toHaveValue("gpu");
  await expect(button("1080p")).toHaveAttribute("aria-pressed", "true");
  await button("1×").click();
  await expect(button("1080p")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("1280 × 720 px", { exact: true })).toBeVisible();
});

test("directional character controls persist across reloads and hide in shape mode", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("studio-preview")).toBeVisible({
    timeout: 30000,
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const toggle = page.getByRole("checkbox", { name: "Follow edges" });
  const set = page.getByRole("textbox", { name: "Edge characters" });
  await button("Characters").click();
  await expect(toggle).not.toBeChecked();
  await expect(set).toHaveCount(0);
  await toggle.click();
  await expect(
    page.getByRole("slider", { name: "Edge threshold" }),
  ).toBeVisible();
  await expect(
    page.getByRole("slider", { name: "Edge width · cells" }),
  ).toBeVisible();
  await set.fill("ABCDE");
  const changed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/commands") &&
      !!r.request().postData()?.includes("edgeSet"),
  );
  await set.press("Enter");
  expect((await changed).ok()).toBe(true);
  await page.reload();
  await expect(set).toHaveValue("ABCDE");
  await button("ASCII Studio").click();
  await expect(page.getByTestId("selected-style")).toHaveText("ASCII Studio");
  await toggle.click();
  await expect(set).toBeVisible();
  await page
    .getByRole("combobox", { name: "Glyph", exact: true })
    .selectOption("shapes");
  await expect(toggle).toHaveCount(0);
  await expect(set).toHaveCount(0);
});
