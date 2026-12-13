import {
  spawn,
  execFile,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { existsSync } from "node:fs";
export type InferenceRequest = {
  id: string;
  task: "status" | "prepare" | "depth" | "generate";
  [key: string]: unknown;
};
export type InferenceProgress = {
  phase: string;
  progress: number;
  message?: string;
};
type Pending = {
  id: string;
  resolve: (data: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  progress: (event: InferenceProgress) => void;
  canceling: boolean;
};
export class PythonBackend {
  private child?: ChildProcessWithoutNullStreams;
  private installer?: ChildProcessWithoutNullStreams;
  private pending?: Pending;
  private tail = "";
  private stopping?: Promise<void>;
  constructor(
    private root: string,
    private override?: { command: string; args: string[] },
  ) {}
  get busy() {
    return !!this.pending || !!this.installer;
  }
  get installed() {
    return !!this.override || existsSync(this.pythonPath);
  }
  get pythonPath() {
    return join(
      this.root,
      ".local-data",
      "runtime",
      "python",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    );
  }
  async prepareRuntime(
    progress: (event: InferenceProgress) => void,
    signal?: AbortSignal,
  ) {
    await this.stop();
    const run = async (command: string, args: string[]) => {
      if (signal?.aborted) throw new Error("Local inference setup cancelled");
      await new Promise<void>((resolve, reject) => {
        let tail = "";
        const child = (this.installer = spawn(command, args, {
          cwd: this.root,
          windowsHide: true,
          stdio: "pipe",
          env: {
            ...process.env,
            PIP_INDEX_URL: "https://pypi.org/simple",
            PIP_EXTRA_INDEX_URL: "",
            PIP_CONFIG_FILE: process.platform === "win32" ? "NUL" : "/dev/null",
            PIP_NO_INPUT: "1",
            PIP_DISABLE_PIP_VERSION_CHECK: "1",
            PYTHONUTF8: "1",
          },
        }));
        const read = (chunk: Buffer) => {
          tail = (tail + chunk.toString()).slice(-2000);
        };
        child.stdout.on("data", read);
        child.stderr.on("data", read);
        const abort = () => {
          void this.stop();
        };
        signal?.addEventListener("abort", abort, { once: true });
        child.once("error", (error) => {
          signal?.removeEventListener("abort", abort);
          if (this.installer === child) this.installer = undefined;
          reject(error);
        });
        child.once("exit", (code) => {
          signal?.removeEventListener("abort", abort);
          if (this.installer === child) this.installer = undefined;
          if (signal?.aborted)
            reject(new Error("Local inference setup cancelled"));
          else if (code !== 0)
            reject(new Error("Local runtime setup failed: " + tail));
          else resolve();
        });
      });
    };
    if (!existsSync(this.pythonPath)) {
      progress({
        phase: "installing",
        progress: 0.01,
        message: "Creating the private Python runtime",
      });
      await run(process.env.FORM_PYTHON || "python", [
        "-m",
        "venv",
        join(this.root, ".local-data", "runtime", "python"),
      ]);
    }
    progress({
      phase: "installing",
      progress: 0.02,
      message:
        "Installing the local CUDA/model packages; first setup downloads several GB",
    });
    await run(this.pythonPath, [
      "-m",
      "pip",
      "install",
      "--disable-pip-version-check",
      "--no-input",
      "-r",
      join(this.root, "scripts", "requirements-local-ai.txt"),
    ]);
  }
  private ensure() {
    if (this.child) return this.child;
    if (!this.installed)
      throw new Error(
        "Local AI runtime is not installed. Prepare it from the studio first.",
      );
    const child = (this.child = spawn(
      this.override?.command || this.pythonPath,
      this.override?.args || [
        "-u",
        join(this.root, "scripts", "local-inference.py"),
      ],
      {
        cwd: this.root,
        windowsHide: true,
        stdio: "pipe",
        env: {
          ...process.env,
          FORM_ROOT: this.root,
          HF_HOME: join(this.root, ".local-data", "models", "huggingface"),
          HF_HUB_DISABLE_TELEMETRY: "1",
          HF_HUB_DISABLE_IMPLICIT_TOKEN: "1",
          DO_NOT_TRACK: "1",
          PYTHONUTF8: "1",
        },
      },
    ));
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        this.tail = (this.tail + "\n" + line).slice(-6000);
        return;
      }
      const pending = this.pending;
      if (!pending || event.id !== pending.id || pending.canceling) return;
      if (event.event === "progress") {
        const progress = Number(event.progress);
        pending.progress({
          phase: String(event.phase || "working"),
          progress: Number.isFinite(progress)
            ? Math.max(0, Math.min(1, progress))
            : 0,
          message:
            typeof event.message === "string" ? event.message : undefined,
        });
      } else if (event.event === "result") {
        this.pending = undefined;
        pending.resolve(event.result || {});
      } else if (event.event === "error") {
        this.pending = undefined;
        pending.reject(
          new Error(String(event.error || "Local inference failed")),
        );
      }
    });
    child.stderr.on("data", (chunk) => {
      this.tail = (this.tail + chunk.toString()).slice(-6000);
    });
    child.on("error", (error) => {
      if (this.child === child) this.child = undefined;
      const pending = this.pending;
      this.pending = undefined;
      pending?.reject(error);
    });
    child.on("exit", (code, signal) => {
      lines.close();
      if (this.child === child) this.child = undefined;
      const pending = this.pending;
      this.pending = undefined;
      pending?.reject(
        new Error(
          pending.canceling
            ? "Local inference cancelled"
            : `Local AI worker exited (${code ?? signal}). ${this.tail.slice(-1000)}`,
        ),
      );
    });
    return child;
  }
  async run(
    request: InferenceRequest,
    onProgress: (event: InferenceProgress) => void,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    if (this.stopping) await this.stopping;
    if (signal?.aborted) throw new Error("Local inference cancelled");
    if (this.pending) throw new Error("Local inference worker is busy");
    const child = this.ensure();
    let abort: () => void = () => {};
    try {
      return await new Promise((resolve, reject) => {
        this.pending = {
          id: request.id,
          resolve,
          reject,
          progress: onProgress,
          canceling: false,
        };
        abort = () => {
          if (this.pending?.id !== request.id) return;
          this.pending.canceling = true;
          void this.stop().then(
            () => reject(new Error("Local inference cancelled")),
            reject,
          );
        };
        signal?.addEventListener("abort", abort, { once: true });
        child.stdin.write(JSON.stringify(request) + "\n", (error) => {
          if (error && this.pending?.id === request.id) {
            this.pending = undefined;
            reject(error);
          }
        });
      });
    } finally {
      signal?.removeEventListener("abort", abort);
      if (this.stopping) await this.stopping;
    }
  }
  private stop() {
    if (this.stopping) return this.stopping;
    const child = this.child || this.installer;
    if (!child) return Promise.resolve();
    const pending = this.pending;
    this.pending = undefined;
    pending?.reject(new Error("Local inference cancelled"));
    this.child = undefined;
    this.installer = undefined;
    this.stopping = new Promise<void>((resolve) => {
      if (!child.pid) {
        resolve();
        return;
      }
      if (process.platform === "win32") {
        execFile(
          "taskkill",
          ["/PID", String(child.pid), "/T", "/F"],
          { windowsHide: true },
          () => resolve(),
        );
      } else {
        child.once("exit", () => resolve());
        child.kill("SIGTERM");
      }
    }).finally(() => {
      this.stopping = undefined;
    });
    return this.stopping;
  }
  async close() {
    await this.stop();
  }
}
