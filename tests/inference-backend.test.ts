import { it, expect } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PythonBackend } from "../src/server/python-backend.js";
it("keeps one worker for successive jobs and forwards actual progress events", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-inference-")),
    script = join(root, "protocol.mjs");
  await writeFile(
    script,
    `import {createInterface} from 'node:readline';const input=createInterface({input:process.stdin});input.on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,event:'progress',phase:'predicting',progress:.5}));console.log(JSON.stringify({id:r.id,event:'result',result:{pid:process.pid,path:r.output}}));});`,
  );
  const backend = new PythonBackend(root, {
    command: process.execPath,
    args: [script],
  });
  try {
    const progress: any[] = [];
    const a = await backend.run(
        { id: "a", task: "depth", output: "first.png" },
        (e) => progress.push(e),
      ),
      b = await backend.run(
        { id: "b", task: "depth", output: "second.png" },
        () => {},
      );
    expect(a.pid).toBe(b.pid);
    expect(a.path).toBe("first.png");
    expect(progress[0]).toMatchObject({ phase: "predicting", progress: 0.5 });
  } finally {
    await backend.close();
  }
});
it("cancels a running worker and rejects without a fabricated result", async () => {
  const root = await mkdtemp(join(tmpdir(), "form-inference-cancel-")),
    script = join(root, "slow.mjs");
  await writeFile(
    script,
    `import {createInterface} from 'node:readline';createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,event:'progress',phase:'loading',progress:.1}));setTimeout(()=>console.log(JSON.stringify({id:r.id,event:'result',result:{fake:true}})),10000);});`,
  );
  const backend = new PythonBackend(root, {
      command: process.execPath,
      args: [script],
    }),
    controller = new AbortController();
  try {
    const result = backend.run(
      { id: "cancel", task: "generate" },
      () => controller.abort(),
      controller.signal,
    );
    await expect(result).rejects.toThrow(/cancel/i);
  } finally {
    await backend.close();
  }
});
