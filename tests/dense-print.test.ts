import { it, expect } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
it("renders a small CMYK preview at minimum Zoom within a bounded time and memory workload", async () => {
  const script = `import {createCanvas} from '@napi-rs/canvas';import {applyStyle} from './src/engine/styles.ts';import {styleById,validateParams} from './src/shared/catalog.ts';const c=createCanvas(192,128);const x=c.getContext('2d');x.fillStyle='#735294';x.fillRect(0,0,192,128);const out=applyStyle(c,'cmyk',validateParams(styleById('cmyk'),{renderVersion:'reference',hcScale:.1}),.192,0).canvas;console.log(out.toBuffer('image/png').length);`;
  const result = await promisify(execFile)(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", script],
    { timeout: 8000, windowsHide: true, maxBuffer: 4000 },
  );
  expect(Number(result.stdout.trim())).toBeGreaterThan(100);
}, 12000);
