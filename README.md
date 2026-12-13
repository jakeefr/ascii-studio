# ASCII Studio

Made by [@jxkedevs](https://twitter.com/jxkedevs)

Turn photos and video into ASCII, halftone prints, pixel art, and layered effects in a local browser editor. Start with a live preview in **Studio**, open the same project in **Flow** to connect and blend effects, or frame it in **Visualize** for export.

![ASCII Studio displaying the Alpine dusk sample as colored ASCII, with live style thumbnails and editing controls](docs/studio.png)

## Run locally

Install **Node.js 22.18 or newer** with npm. Node 24 is recommended. Install **FFmpeg and FFprobe** on your PATH for video, GIF export, and the full test suite. Still-image editing works without them.

From the repository root, run

```sh
npm ci
npm run build
npm start
```

Open [ASCII Studio on localhost](http://127.0.0.1:4317). Stop the server with Ctrl+C. On Windows, after the first build you can double-click **Start ASCII Studio.vbs** to launch a background server and open the editor. Closing that tab leaves the background server running.

The first launch generates **Alpine dusk** and two other sample images on your computer. No account, API key, model download, or chat client is required for the realtime editor.

## Try an edit

1. Drop a file on the canvas, paste an image, or choose **Upload**. Each import starts a new project. **Library** reopens earlier projects and sources.
2. Hover over a style to preview it. Click to apply it. Use the category filter, search, or star a favorite. Save a reusable look under **Recipes**.
3. Adjust the controls on the right. Drag the **Compare** divider to reveal the original. On small screens, the buttons at the bottom corners open the styles and properties drawers.
4. Choose **Export** for artwork or **Visualize** for a framed composition. Choose **Project** for an editable `.ascii.json` package. Older `.form.json` files and embedded recipes still open.

**Restyle** advances to the next style on the same source. **Shuffle** replaces the source with another original photo from the library and keeps the look. **Inspire** changes the photo, style, and color preset together. Undo reverses each action in one step. **Compare** supports dragging, arrow keys, Home, End, and Escape. Use the left and right arrow keys in **Visualize** to browse layouts.

If an output becomes disconnected, the library and the canvas show a labeled preview of the most recent connected version in undo history, when available. **Restore last connected version** brings it back as an undoable edit.

The **Accessibility settings** button in the header offers higher contrast, larger text, reduced motion, and a switch for single-key shortcuts. Settings stay in this browser. Use Tab to reach the workspace switcher and the arrow keys to change views.

| Shortcut | Action |
| --- | --- |
| `/` | Search the catalog |
| `C` | Toggle comparison |
| `F` | Hide or restore panels |
| `0` | Reset zoom |
| Ctrl or ⌘ + Z | Undo |
| Ctrl or ⌘ + Shift + Z | Redo |
| `?` | Show shortcuts |

## Rendering and performance

A stopped preview up to 1536 pixels per side and 1.6 megapixels uses the native canvas size. When the project, frame, target and dimensions match, PNG export reuses the rendered pixels. Changing the look, scale or time creates a separate render. The in-memory cache holds up to 48 MB and clears when the server stops.

Static loops render once. For moving footage with a regular frame rate, the studio streams raw frames to FFmpeg. Irregular timestamps use a frame manifest to preserve the source timing.

After building, run `npm run benchmark` for new and repeated renders of the demo. Add `-- --video` to include still and animated MP4 exports. This uses a temporary library and compares the preview and exported PNG bytes with recipe metadata off. Timings cover the local server and exclude browser download time.

## Files and privacy

The server listens on loopback. ASCII Studio saves projects, undo history, imported media, fonts, recipes, local model files, and its service token in `.local-data/`. Finished exports go to `outputs/`. The browser remembers the last project, accessibility settings, and guide preference. These files and preferences are local to your installation.

- Back up both directories if you want to keep your work. A new clone starts with a separate library.
- **Review portable projects before sharing.** They can include original media, reference images, and uploaded fonts. PNG export can embed an editable recipe. Disable **Embed editable look recipe** when you only want the rendered image.
- Keep local configuration, project packages, private media, and credentials out of commits. Run `npm run check:repo` after staging changes to check common private paths and credential patterns. Review binary files and Git history separately.

## Formats and limits

| Operation | Support |
| --- | --- |
| Images | PNG, JPEG, WebP, BMP, AVIF, and the first frame of a GIF. Up to 130 MB and 64 megapixels. |
| Video | MP4, MOV, WebM, MKV, AVI, and M4V. Up to five minutes. Browser uploads are capped at 130 MB. Local tool imports allow video up to 512 MB. |
| Still export | PNG or JPEG, up to 16,384 pixels per side and 64 megapixels total. |
| Motion export | MP4 up to 4,096 pixels per side. GIF up to 2,048 pixels per side, 4 megapixels, and 15 seconds. A frame budget also applies. |
| Character data | TXT, HTML, SVG, JSON, or Markdown from a glyph grid. Use a glyph node before raster effects, crop, or text flatten the result. |

MP4 uses the connected primary video's timing and audio unless muted. Secondary videos start at zero, hold their last frame, and stay silent. Playback previews use a smaller render than the final export.

## Optional tools

**Local generation and depth** require Python with `venv`, a compatible NVIDIA CUDA environment, and several GB of free space for packages and model downloads. In **Generative**, choose **Prepare local model**. Setup uses the pinned [Python dependencies](scripts/requirements-local-ai.txt). Gallery examples show sample subjects. Generation uses your project's source. The 2K and 4K settings resize the native result.

**MCP integration** lets a compatible client import media and edit the same projects. After building, run `npm run setup` only if you want to register the tools. It writes a local `.mcp.json`, updates the user's Codex configuration and, on Windows with APPDATA, Claude Desktop configuration, and installs the [ASCII Studio skill](skills/ascii-studio/SKILL.md). Changed files are backed up beside the originals. Restart the client after setup. Rerun setup after moving the repository.

For manual registration, use `node` with the absolute path to `dist/mcp/index.js` and set `FORM_ROOT` to the repository root. Only grant access to trusted clients. The tools can read local files you specify.

## Development

- `npm run dev` starts the API and a live-reloading [Vite editor](http://127.0.0.1:4318). Stop any existing server on port 4317 first or set `FORM_PORT` to a free port for the API.
- `npm run check` type-checks TypeScript and runs the Vitest suite.
- `npm run build` builds the browser editor, renderer, and MCP server. Rebuild before running `npm start` or browser tests.
- `npm run test:ui` runs Playwright against an isolated library on port 4319 with simulated model jobs. It uses Edge on Windows and Playwright Chromium elsewhere. Run `npx playwright install chromium` if needed. Set `FORM_BROWSER` to override the browser channel.
- `python -m unittest discover -s tests -p "test_*.py"` runs the Python loading tests.

Set `FORM_FFMPEG`, `FORM_FFPROBE`, or `FORM_PYTHON` to executable paths if those commands are unavailable on PATH.

The UI lives in [src/ui](src/ui), rendering in [src/engine](src/engine), project schemas and commands in [src/shared](src/shared), and local services in [src/server](src/server) and [src/mcp](src/mcp). See [credits and third-party notices](CREDITS.md).
