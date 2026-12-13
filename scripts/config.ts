export function mergeMcpConfig<T extends Record<string, unknown>>(
  existing: T,
  host: unknown,
): T & { mcpServers: Record<string, unknown> } {
  const servers = { ...(existing.mcpServers as Record<string, unknown>) };
  delete servers["form-studio"];
  return {
    ...existing,
    mcpServers: {
      ...servers,
      "ascii-studio": host,
    },
  };
}
