<h1 align="center"><img src="docs/banner.svg" width="100%" alt="ASCII Studio — local image and video editor"></h1>

<p align="center">
  <a href="#run-locally"><img src="docs/start.svg" alt="Run locally" height="36"></a>
  <a href="#connect-your-agent"><img src="docs/agent.svg" alt="Connect your agent" height="36"></a>
  <a href="#animate-ascii"><img src="docs/animate.svg" alt="Animate ASCII" height="36"></a>
  <a href="LICENSE"><img src="docs/license.svg" alt="MIT License" height="36"></a>
</p>

<p align="center">Made by <a href="https://twitter.com/jxkedevs">@jxkedevs</a></p>

Turn a photo into a print, build an animated ASCII background from scratch, or process a video frame by frame. Edit directly in **Studio**, connect layers in **Flow**, or work with an agent on the same project.

**[Connect your agent](#connect-your-agent)** to ASCII Studio’s local MCP server in T3, T3 Code, or another MCP client. Claude, ChatGPT, and other tool-capable models can preview edits, change effects, export a file, and verify the result.

**[Export in 1080p](#export-in-1080p)** with [automatic GPU acceleration](#gpu-acceleration) for larger projects. The CPU decodes video frame by frame, WebGPU draws compatible ASCII effects, and FFmpeg can use hardware H.264 encoding for MP4. [Compare CPU and GPU export times on your machine](#measure-your-machine).

Try this prompt with the built-in sample.

> Use ASCII Studio to preview Alpine dusk in Cyanotype, Risograph, and Engraving. Show me all three at the same size. Keep the original and leave my project unchanged.

| Cyanotype | Risograph | Engraving |
| :---: | :---: | :---: |
| ![Blue and white mountain print](docs/cyanotype.png) | ![Coral and navy print of the same landscape](docs/risograph.png) | ![Mountain ridges drawn in fine dark lines](docs/engraving.png) |

These are real previews of the same sample, rendered through the agent tools. Pick one and ask for a change, or open the project and adjust it yourself.

## Run locally

Install **Node.js 22.18 or newer** with npm. Node 24 is recommended. Install **FFmpeg and FFprobe** on your PATH for video, GIF export, and the full test suite. Still-image editing works without them.

Clone the repository, then install and start the editor.

```sh
git clone https://github.com/jakeefr/ascii-studio.git
cd ascii-studio
npm ci
npm run build
npm start
```

Open [ASCII Studio on localhost](http://127.0.0.1:4317). Stop the server with Ctrl+C. On Windows, after the first build you can double-click **Start ASCII Studio.vbs** to launch a background server and open the editor. Closing that tab leaves the background server running.

The first launch generates **Alpine dusk** and two other sample images on your computer. No account, API key, model download, or chat client is required for the realtime editor.

## Connect your agent

ASCII Studio exposes tools through the **Model Context Protocol (MCP)**. The agent can read the open project, inspect effect controls, show a draft, edit the graph, steer a specific browser tab, and verify an exported file. The editor works on its own too.

1. Run the build above. In your app’s MCP settings, register a local **stdio** server named `ascii-studio`. Use `node` as the command and the absolute path to `dist/mcp/index.js` as the argument. For clients that accept JSON, adapt this example.

   ```json
   {
     "mcpServers": {
       "ascii-studio": {
         "command": "node",
         "args": ["/absolute/path/to/ascii-studio/dist/mcp/index.js"],
         "env": { "FORM_ROOT": "/absolute/path/to/ascii-studio" }
       }
     }
   }
   ```

2. Restart the client or reload its tools. Ask it to **list the open ASCII Studio workspaces**. The tool server starts the local service if needed. The browser and agent must use the same installation and port. Set `FORM_PORT` on both if you changed it.
3. Open **Local studio** in the editor header and choose **Copy project prompt**. Paste it in chat to target that exact project. If your client cannot send attachments to tools, upload in Studio first.

<details>
<summary>Optional setup script and terminal access</summary>

After building, `npm run setup` writes a project `.mcp.json`, updates your Codex configuration and the Claude Desktop configuration on Windows with APPDATA, and installs the [agent skill](skills/ascii-studio/SKILL.md). Changed files are backed up beside the originals. Restart the client after setup. Rerun setup if you move the repository.

An agent with terminal access can also run `npx tsx scripts/studio-cli.ts list_projects` from the repository root. The helper accepts a tool name and an optional JSON argument. It writes preview images under `outputs/previews/`.

</details>

**Choose trusted clients.** The server can import files from paths you give it. Rendering runs locally. Your chat app may share prompts, project details, or previews with its model provider.

### Prompts to try

**Edit a photo**

> Use my attached photo as the source. Try a two-color halftone with dark blue ink and warm paper. Show the original and the draft side by side before saving.

**Refine a look**

> Apply the Cyanotype we just reviewed in one undoable edit. Save the look as “Blue hour”. Open Compare at 40% in Studio and leave the controls visible.

**Build a loop**

> Make a new Aurora ASCII background. Use a four-second loop at 15 fps with 18 px characters. Show me frames at zero, one, and two seconds. Export the reviewed version as an MP4 and confirm the file size and dimensions.

**Finish a video**

> Use the open video. Try a larger character grid and compare three frames near the start, middle, and end. Keep the timing and audio. Wait for my choice before rendering the full MP4.

## Animate ASCII

Select **Animation** in the right-hand toolbar. Choose **New ASCII background** for a separate 1280 × 720 gradient project, or select **Characters** on an existing photo. Choose **Aurora**, **Wave**, **Ripple**, or **Rain** and press **Play** on the canvas.

- Scrub the timeline and set direction, cycles, density, intensity, duration, and frame rate. Change the type and colors in **Style settings**.
- Choose **Export animation** for MP4, or select GIF for a repeating file up to 15 seconds. Both require FFmpeg. Leave [Acceleration](#gpu-acceleration) on **Auto** to use available hardware. An MP4 player needs repeat enabled for continuous playback.
- Each pattern repeats after a whole number of cycles. A moving source or additional timed effects can introduce a seam. Keep the source still for a seamless background.

<details>
<summary>Play the four-second Aurora example from the prompt</summary>

![A green and cyan curtain of ASCII characters moving across a dark canvas](docs/aurora.gif)

Rendered in ASCII Studio at 512 × 288 and 15 fps.

</details>

## Try an edit

![ASCII Studio editing the Alpine dusk sample in colored characters](docs/studio.png)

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

## Follow edges with characters

Choose **Characters** or **ASCII Studio** in character mode. In **Style settings**, enable **Follow edges**. The renderer follows local contours and keeps the brightness ramp in flatter areas. Existing projects start with this option off.

- Lower **Edge threshold** to pick up faint lines. Raise it to suppress texture.
- Adjust **Edge width** to sample a narrower or wider area around each cell.
- Set **Edge characters** in the order vertical, rising diagonal, horizontal, falling diagonal, and optional low horizontal. The default is `|/-\_`. With four symbols, the horizontal character also draws low lines.

Choose **Export → JSON** for the full grid of selected characters and colors. For a project with later raster effects, export the character node directly.

## Export in 1080p

Choose **Export → MP4, GIF, PNG or JPEG → 1080p**. Landscape projects export at **1920 × 1080** and portrait projects at **1080 × 1920**. The studio renders at the new size and leaves your project unchanged.

Artwork with a different aspect ratio stays centered and uncropped. Margins are transparent for PNG, use your matte color for JPEG, and are black for MP4 and GIF. Choose **1×** to keep the original canvas dimensions.

For MCP, pass `"resolution": "1080p"` to `export_project` and omit `scale`.

## GPU acceleration

In **Export**, choose **MP4** or **GIF** and look for **Acceleration**. The export dialog shows the renderer, the GPU vendor and architecture when available, and the encoder that handled your file.

| Setting | When to use it |
| --- | --- |
| **Auto** (default) | Use available hardware for larger exports. Small jobs stay on CPU to avoid startup overhead. |
| **Prefer GPU** | Try hardware even for short clips, or check which parts of your project can use it. |
| **CPU only** | Use the original software renderer and encoder. Choose this for consistent character edges across exports. |

**Drawing frames.** The local server requests a high-performance WebGPU adapter through the optional `webgpu` package installed by `npm ci`. It computes motion, selects characters and composites their pixels on the GPU. Try an Aurora, Wave, Ripple or Rain loop, or connect a video directly to Characters, Mixed glyphs, Block, Dots or ASCII Studio in character mode. Use a whole-pixel font size at the export scale. Anti-aliasing can differ slightly from the CPU version.

**Encoding MP4.** FFmpeg tests a real H.264 encode before using NVIDIA NVENC, Intel Quick Sync, AMD AMF on Windows, VA-API on Linux or Apple VideoToolbox on macOS. This works independently of WebGPU. For example, a project with text overlays can show **CPU · h264_nvenc**. Drivers, OS permissions and your FFmpeg build determine which encoders work. GIF encoding, video decoding, stills and editor previews stay on CPU.

**Fallback.** Variable frame timing, extra effects, edge following and other unsupported settings use the CPU renderer to preserve your edits. If a hardware export fails mid-render, the studio retries from the first frame in software. No GPU setup is required to use the editor.

Agents can pass `acceleration` as `"auto"`, `"gpu"` or `"cpu"` to `export_project` and read the actual renderer and encoder from `get_job`. Try this prompt.

> Export this clip as a 1080p MP4 with Prefer GPU. Keep the source audio and frame rate. Verify the dimensions, then tell me which renderer and encoder ran and where you saved the file.

### Full 1080p exports in ASCII Studio

These are median times from three runs per mode on one machine. Each MP4 contains 48 frames at 1920 × 1080 and 24 fps. The timer includes renderer startup, drawing every frame, encoding and saving the file. The video test also includes decoding and audio.

| Project | CPU only | WebGPU + hardware H.264 | Speedup |
| --- | ---: | ---: | ---: |
| Aurora background | 3.28 s | 1.95 s | 1.7× |
| Video with audio → Characters | 14.35 s | 4.49 s | 3.2× |

### H.264 encoding across GPUs

This comparison isolates one part of an MP4 export. [Tom’s Hardware](https://www.tomshardware.com/news/amd-intel-nvidia-video-encoding-performance-quality-tested) measured FFmpeg encoding speed using the same 1080p clip at 6 Mbps. These figures exclude ASCII rendering and cannot predict full export times.

![1080p H.264 encoding speeds in frames per second. RTX 4090 491, RX 7900 XTX 427, RTX 3090 425, Arc A770 395, RX 5700 XT 376, GTX 1650 351, RX 6900 XT 325, UHD 770 159.](docs/h264-encoding.svg)

### Measure your machine

After `npm run build`, reproduce the 1080p comparison locally.

```sh
npm run benchmark:gpu -- --1080p --runs=3
```

For a quick 720p check, run `npm run benchmark:gpu`. Both commands use generated media in a temporary library and verify dimensions, timestamps, duration, audio, motion and visual similarity to CPU output. The report shows which renderer and encoder ran, omits the adapter name and stays local. Auto checks job size and hardware availability. It does not rank installed GPUs.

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

## Development

- `npm run dev` starts the API and a live-reloading [Vite editor](http://127.0.0.1:4318). Stop any existing server on port 4317 first or set `FORM_PORT` to a free port for the API.
- `npm run check` type-checks TypeScript and runs the Vitest suite.
- `npm run build` builds the browser editor, renderer, and MCP server. Rebuild before running `npm start` or browser tests.
- `npm run test:ui` runs Playwright against an isolated library on port 4319 with simulated model jobs. It uses Edge on Windows and Playwright Chromium elsewhere. Run `npx playwright install chromium` if needed. Set `FORM_BROWSER` to override the browser channel.
- `python -m unittest discover -s tests -p "test_*.py"` runs the Python loading tests.

Set `FORM_FFMPEG`, `FORM_FFPROBE`, or `FORM_PYTHON` to executable paths if those commands are unavailable on PATH.

The UI lives in [src/ui](src/ui), rendering in [src/engine](src/engine), project schemas and commands in [src/shared](src/shared), and local services in [src/server](src/server) and [src/mcp](src/mcp). See [credits and third-party notices](CREDITS.md).

## License

The original code is available under the [MIT License](LICENSE). You may use, modify, and redistribute it, including commercially. Include the copyright and permission notice with copies or substantial portions of the software. See [third-party notices](CREDITS.md) for bundled fonts, components, and optional tools.
