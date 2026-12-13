---
name: ascii-studio
description: Create and refine local image/video effects in ASCII Studio from real chat attachments, using Studio/Flow projects. Use when the user asks for ASCII, dither, halftone, pixel, print, glass or other source-image treatments, a mood/vibe variation, local graphic exports, or ASCII Studio control.
---

# ASCII Studio

Use the `ascii-studio` MCP tools. By default, the local studio is at http://127.0.0.1:4317 and auto-starts when tools connect. No image model, API key or extra studio subscription is required for deterministic effects. Interpret the user's tone/vibe yourself and translate it into the actual schema.

Local image-conditioned generation and AI depth use the studio's private local runtime. These are separate from deterministic realtime styles. Use the live capability/schema tools to choose the requested operation.

## Real attachments, never approximations

The exact original file the user attached is the input. Find its absolute host-provided file path, then call `import_asset` with role `source`. Do not recreate it with generated code or an image model, trace it, substitute a stock image, reconstruct bytes from visual memory, or invent a base64 string. If the host does not expose the file bytes/path, state the access limitation and offer opening the studio's local file picker. Do not claim the original was used without a successful import/hash.

Images shown to explain a layout/style have role `reference`. They are not source media unless explicitly requested. Additional references never replace an existing source. Multiple ambiguous source candidates require one concise clarification.

## Workflow

1. For an open project, use `list_workspaces` and `control_workspace` with the returned workspaceId, projectId and an empty patch. Target the requested tab. If several tabs are ambiguous, use the project ID from the user's prompt or clarify. Use `list_projects` for a closed project and `get_project` to read the current graph, source and revision.
2. For new media use `import_asset` with its absolute path or exact base64 bytes and filename. Then call `create_project` with the returned asset ID. Verify source and reference roles and SHA-256. Use `import_project` for a portable project.
3. Query `list_styles`, `get_style_schema` and `get_command_schema` for supported settings. Initial node IDs are `source`, `style`, and `output`. Changing styles resets the node defaults. Place parameter edits after the style selection in the same command batch.
4. For a quick audition, call `render_preview` with a styleId. For an exact draft, supply commands and the current revision instead. Use mode `compare` for the original followed by the edited image. Inspect and show the actual returned images. Drafts do not change the project. For a disconnected output, inspect `last-connected` before using `restore_connected` with the current revision.
5. Apply requested changes with `apply_commands` using the reviewed batch and revision. Use `apply_style` for a specific look or `studio_action` for Restyle, Shuffle or Inspire. Shuffle and Inspire change the source. On a revision conflict, reread the graph and incorporate the user's intervening edits before previewing again.
6. Use `open_studio` to open the project. Use `control_workspace` for view-only changes such as `{"view":"Studio","compare":true,"split":40}` or `{"view":"Flow","nodeId":"style"}`. Check the acknowledged state. A selected node does not change the output. Use project commands for lasting changes.
7. For requested exports, check `get_export_schema` and pass the reviewed revision to `export_project`. Poll `get_job` with waitMs up to 30000 until complete. Report the verified file path, size and dimensions using the host's rendering conventions. If a job fails, give the actual error and a specific correction.

## Animated ASCII backgrounds

Use `create_background` for a separate gradient project without a source file. It starts at 1280 × 720, six seconds and 24 fps. For an existing photo, keep its source and choose a character style. Inspect the `set-animation` schema. A complete example command is

```json
{"type":"set-animation","animation":{"enabled":true,"pattern":"aurora","cycles":1,"density":4,"reverse":false,"amount":95,"duration":4,"fps":15}}
```

Use wave for rolling bands, ripple for expanding rings, rain for falling columns and aurora for soft light curtains. For a still source, cycles sets the number of repeats within the duration. Use `render_preview` at several times in seconds. The first and end frames should match for a standalone loop. Use `control_workspace` with `{"view":"Studio","inspector":"motion","propertiesOpen":true,"playing":true,"dialog":"none"}` to show playback when requested. Pause before seeking. Export MP4 or GIF and check the completed job. Video sources use their own timing by default.

## Tone suggestions

Flow supports source, style, effect, color, blur, shape, blend, text and output nodes. Read `get_command_schema` for exact node fields. Color/Blur use `set-processing`; Shape uses `set-shape` with normalized position/size and can generate a transparent canvas without an input, or draw over one connected background. Blend takes inputs a/b and supports over, screen, multiply, overlay, difference, lighten, darken and average. Inspect actual previews after connecting a branch.

- Quiet/editorial: Characters or Stippling, larger cells, restrained mono ink, subtle grain.
- Old print: Risograph, CMYK Drops, Cyanotype or Engraving, warm paper, controlled misregistration/grain.
- Retro digital: Dither, Pixel art, CRT or LED, compact palette and sparse signal effects.
- Clean/modern: Duotone or Gradient map, strong figure/ground, minimal additional effects.
- Dreamy/material: Frosted or Fluted glass, restrained refraction, bloom only if needed.

These are starting directions, not keyword parsing rules. Preserve the user's source and evaluate the preview.

## Local generation and depth

For a requested generative treatment:

1. Import the actual primary image as `source`. Keep the original project and its asset. Import creative reference pictures as `reference`; interface screenshots used to explain the app are research material and are not automatically model inputs.
2. Read `get_ai_status` and `list_generative_styles` to find the actual preset ID. Generative preset names are not realtime style IDs.
3. If needed, call `prepare_local_ai` for the relevant model and poll `get_ai_job`. Setup downloads public packages/weights into the private project runtime and can be cancelled; the user stays in chat.
4. Call `generate_image` with the source `assetId`, relevant `referenceIds`, optional `presetId`, the requested prompt/tone/vibe, seed and output size. `aspectRatio` accepts auto,1:1,4:3,3:4,16:9,9:16 and sets actual native model dimensions. Optional `preview:true` generates a real 320px model preview; never describe it as 1K or upscale it. Poll `get_ai_job` until complete. Inspect `sourceHash`, actual result dimensions and errors.
5. Call `render_ai_result`, inspect the actual inline PNG and show it. A queued job or named output file is not a result. 2K/4K explicitly resize native AI output; use the returned native dimensions when describing resolution.
6. To provide a normal exported file or open an editable variant, `create_project` from the completed result `assetId`, disable its initial `style` node with `set-enabled`, then use the regular preview/open/export workflow. The original project remains available. Poll the export before linking its existing file.

For depth, call `estimate_depth` on the actual source, poll `get_ai_job`, then use the returned reference asset in the intended node's `set-processing` depth group with `enabled`, `assetId`, `sourceAssetId` and `sourceHash`. Depth maps do not replace source pictures. Changing that source invalidates its bound map. `cancel_ai_job` handles setup/generation/depth cancellation.

## Shared controls

`get_processing_schema` documents bounded backdrop, intensity, colour/gradient stops, Levels/Curves, blur, lights, masks, spatial motion and depth. `set-processing-field` changes one scalar while preserving the other fields; `set-processing` replaces the supplied groups. Actual marks use `append-stroke`/`append-region` with target `manual` or `mask`; light edits use `add-light`/`edit-light`. Coordinates are source-relative 0–1 before crop/rotation.

Some expanded realtime treatments have a `renderVersion`. Read the schema's applicable control version; old saved looks retain `legacy` and new looks use `reference`. Choose an upgrade as part of a requested edit when useful, and inspect its changed output.

## Graph and exports

Use `get_command_schema` to list command types or read exact fields for a chosen type. Flow text nodes use `set-node-text {nodeId,text}` and output canvases use `set-output-settings {nodeId,settings:{width,height,fit?}}`; these are independent per branch. `set-source-gradient {nodeId}` explicitly replaces that node's media with a procedural gradient and disables stale depth. Existing media stays in the library. `set-text` remains the global legacy overlay; choose the intended node before editing.

`list_layouts` discovers 47 visualization wrappers with fixed dimensions. `set-visualization {layoutId}` saves the selected wrapper without changing editor artwork. Request `layoutId` explicitly on `render_preview` or `export_project`; layout exports support PNG/JPEG at scale1 or2. Inspect the wrapped preview and report its actual dimensions. Ordinary artwork exports stay unwrapped.

Add source/style/effect/blend/text/output nodes and connect real ports. Single processors take input `a`, blend takes `a` and `b`. Outputs cannot feed nodes. Cycles and incomplete active outputs fail validation. Disabled processors pass through. Crop uses normalized x/y/w/h and 0/90/180/270 rotation. The selected output's connected primary video determines timing/audio; unused branches cannot supply either. Secondary clips start at zero, hold their final frame and are silent.

`list_fonts` discovers retained uploads; `import_font` reads the actual provided TTF/OTF/WOFF/WOFF2 file. Use its returned family in `set-text`/`set-node-text`, or in Keycap `kcCustomFont` with `kcFont:__upload`. Text supports italic,tracking,opacity,lineHeight and a structured shadow. Read the command schema for bounds. Portable projects include the exact uploaded font bytes; rendered PNGs do not require fonts to view.

Read `get_export_schema` for format-specific options and current memory/dimension limits. JPEG supports quality/matte; PNG can embed the editable look. Own PNG import retains the flattened artwork as-is and recovers its look into Recipes; it does not reconstruct hidden original pixels. Reference PNG recipe fields are reported as unsupported rather than silently applied.

Character-data exports describe a glyph grid, not arbitrary raster output. If text, crop, blends or raster effects invalidate it, export PNG/JPEG or explicitly target the eligible glyph node; never silently ignore effects. HTML offers cells/lines, glyph color/background and plain formats offer trimming. GIF is limited to2048px/4MP and15seconds; still images allow16384px with a64MP memory budget, video4096px. MP4 encodes actual frames and retains connected primary audio unless muted. The renderers and local model prompts are independent implementations; a shared style name does not establish pixel-identical specialty-shader behavior.

## Tool reconnect fallback

When this host has not refreshed its MCP catalog yet, run the helper from the ASCII Studio repository root:

`node --import tsx scripts/studio-cli.ts <tool_name> <arguments_json>`

It uses the same stdio tools, starts the same daemon, saves preview images locally, and prints only text/file metadata. Read the returned image file with the host's image viewer. Avoid putting sensitive data or huge base64 payloads in shell arguments.
