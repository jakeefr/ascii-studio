# Credits and third-party notices

The [MIT License](LICENSE) covers the original ASCII Studio code. Third-party components, fonts, and external tools retain their own licenses. Keep their notices with redistributed copies.

## Interface and typography

- The slider and resizable panels adapt Pebble Free components. Copyright 2026 Praxys Solutions LLC. The complete MIT and upstream notices are retained in [slider.tsx](src/ui/primitives/slider.tsx) and [resizable.tsx](src/ui/primitives/resizable.tsx).
- [Geist Sans](public/fonts/Geist-OFL.txt), [Geist Mono](public/fonts/GeistMono-OFL.txt), and [Press Start 2P](public/fonts/PressStart2P-OFL.txt) are bundled under the SIL Open Font License. The links point to the accompanying notices.
- React, React Flow, Radix, Fastify, native Canvas, Lucide, the MCP SDK, and other dependencies retain their respective licenses. See the [lockfile](package-lock.json) and the notices in each package.
- [Dawn’s Node WebGPU bindings](https://github.com/dawn-gpu/node-webgpu) are an optional dependency for GPU rendering. See the MIT license and bundled notices in the package.
- [FFmpeg and FFprobe](https://ffmpeg.org/legal.html) are optional external programs. They are not bundled with this repository.

## Artwork and optional models

The starter images are drawn by [the local sample generator](src/server/demo.ts). The generative gallery contains four sets of sample previews. Each set records its source hash and output hashes in a manifest for [landscape](public/generative/manifest.json), [still life](public/generative/form/manifest.json), [architecture](public/generative/city/manifest.json), and [botanical](public/generative/botanical/manifest.json).

The optional generation backend uses Black Forest Labs FLUX.2 Klein 4B. Depth estimation uses Depth Anything V2 Small. Model weights are downloaded separately during setup. Consult the model cards and licenses included with those downloads. The [runtime requirements](scripts/requirements-local-ai.txt) list the Python dependencies.

The original workflow research used REA and rea-video. Neither is required to run ASCII Studio.
