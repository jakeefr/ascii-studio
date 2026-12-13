import { fork, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import type { GpuFrames, Plan } from "../engine/gpu-glyphs.js";

type Reply = { adapter?: string; pixels?: Buffer; error?: string };

// Native device failures can terminate a process. Keep the driver outside
// the HTTP server and bound memory by allowing just one outstanding frame.
export async function createGpuFrames(
  plan: Plan,
  children: Set<ChildProcess>,
): Promise<GpuFrames> {
  const js = new URL("./gpu-worker.js", import.meta.url);
  const compiled = existsSync(js);
  const worker = fork(
    compiled ? js : new URL("./gpu-worker.ts", import.meta.url),
    [],
    {
      serialization: "advanced",
      windowsHide: true,
      execArgv: compiled ? [] : ["--import", "tsx"],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    },
  );
  children.add(worker);
  let pending: ((value: Reply) => void) | undefined;
  const fail = () => pending?.({ error: "GPU process stopped" });
  worker.on("message", (response: Reply) => pending?.(response));
  worker.on("error", fail);
  worker.on("exit", () => {
    children.delete(worker);
    fail();
  });
  const close = () => {
    if (worker.connected) worker.disconnect();
    const kill = setTimeout(() => {
      if (worker.exitCode === null && !worker.killed) worker.kill();
    }, 1500);
    kill.unref();
    worker.once("exit", () => clearTimeout(kill));
  };
  async function request(message: object) {
    if (!worker.connected || pending) throw Error("GPU unavailable");
    const { promise, resolve } = Promise.withResolvers<Reply>();
    pending = resolve;
    const timer = setTimeout(
      () => resolve({ error: "GPU response timed out" }),
      30000,
    );
    try {
      worker.send(message, (error) => {
        if (error) fail();
      });
      const reply = await promise;
      if (reply.error) throw Error(reply.error);
      return reply;
    } finally {
      clearTimeout(timer);
      pending = undefined;
    }
  }
  try {
    const { adapter } = await request({ plan });
    if (!adapter) throw Error("Missing GPU adapter");
    return {
      adapter,
      close,
      async render(pixels, time) {
        const frame = await request({ pixels, time });
        if (frame.pixels?.length !== plan.width * plan.height * 4)
          throw Error("Invalid GPU frame");
        return frame.pixels;
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
