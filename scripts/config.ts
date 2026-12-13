export function mergeMcpConfig<T extends Record<string, unknown>>(
  existing: T,
  host: unknown,
): T & { mcpServers: Record<string, unknown> } {
  return {
    ...existing,
    mcpServers: {
      ...((existing.mcpServers as Record<string, unknown>) || {}),
      "form-studio": host,
    },
  };
}
