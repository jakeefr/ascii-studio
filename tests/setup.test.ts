import { it, expect } from "vitest";
import { mergeMcpConfig } from "../scripts/config.js";
it("preserves unrelated project MCP servers and top-level configuration", () => {
  const original = {
    mcpServers: { other: { command: "other.exe" } },
    preferences: { theme: "dark" },
  };
  const merged = mergeMcpConfig(original, { command: "node.exe" });
  expect(merged.mcpServers.other).toEqual(original.mcpServers.other);
  expect(merged.preferences).toEqual(original.preferences);
  expect(merged.mcpServers["ascii-studio"]).toEqual({ command: "node.exe" });
  expect(original.mcpServers).not.toHaveProperty("ascii-studio");
});
