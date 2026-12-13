import {
  createDeviceFrames,
  type GpuFrames,
  type Plan,
} from "../engine/gpu-glyphs.js";

let renderer: GpuFrames | undefined;
process.on("disconnect", () => {
  renderer?.close();
  process.exit(0);
});
process.on(
  "message",
  async (
    request: { plan: Plan } | { pixels?: Uint8ClampedArray; time: number },
  ) => {
    try {
      if ("plan" in request) {
        renderer = await createDeviceFrames(request.plan);
        process.send!({ adapter: renderer.adapter });
      } else {
        const pixels = await renderer!.render(request.pixels, request.time);
        process.send!({ pixels });
      }
    } catch (error) {
      process.send!({ error: (error as Error).message });
    }
  },
);
