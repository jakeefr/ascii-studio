import { it, expect } from "vitest";
import { renameWithRetry } from "../src/server/store.js";
it("retries transient Windows sharing failures without losing the atomic replacement", async () => {
  let attempts = 0;
  const moved: string[][] = [];
  await renameWithRetry("draft.tmp", "project.json", async (a, b) => {
    attempts++;
    if (attempts < 3)
      throw Object.assign(new Error("sharing violation"), { code: "EPERM" });
    moved.push([a, b]);
  });
  expect(attempts).toBe(3);
  expect(moved).toEqual([["draft.tmp", "project.json"]]);
  await expect(
    renameWithRetry("a", "b", async () => {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    }),
  ).rejects.toThrow("missing");
});
