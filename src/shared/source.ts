import type { Project, GraphNode } from "./model.js";
export function connectedNodes(p: Project, id = p.outputId): GraphNode[] {
  const seen = new Set<string>(),
    nodes: GraphNode[] = [];
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const n = p.nodes.find((n) => n.id === id);
    if (!n) return;
    nodes.push(n);
    for (const edge of p.edges
      .filter(
        (e) =>
          e.target === id &&
          !(n.type === "blend" && !n.enabled && e.port === "b"),
      )
      .sort((a, b) => a.port.localeCompare(b.port)))
      visit(edge.source);
  };
  visit(id);
  return nodes;
}
export function sourceForNode(
  p: Project,
  id: string,
  seen = new Set<string>(),
): GraphNode | undefined {
  if (seen.has(id)) return;
  seen.add(id);
  const n = p.nodes.find((n) => n.id === id);
  if (n?.type === "source") return n;
  if (n?.type === "shape" && !p.edges.some((e) => e.target === id)) return n;
  for (const edge of p.edges
    .filter((e) => e.target === id)
    .sort((a, b) => a.port.localeCompare(b.port))) {
    const source = sourceForNode(p, edge.source, seen);
    if (source) return source;
  }
}

// Incomplete graphs are valid while editing, but cannot be rendered.
export function hasPreviewInput(
  project: Project,
  target = project.outputId,
): boolean {
  const seen = new Set<string>();
  function ready(id: string): boolean {
    if (seen.has(id)) return true; // Project validation already rules out cycles.
    seen.add(id);
    const node = project.nodes.find((n) => n.id === id);
    if (!node) return false;
    if (node.type === "source")
      return !!node.assetId || node.mode === "gradient";
    const inputs = project.edges.filter((e) => e.target === id);
    if (node.type === "shape" && !inputs.length) return true;
    return (
      inputs.length === (node.type === "blend" ? 2 : 1) &&
      inputs.every((e) => ready(e.source))
    );
  }
  return ready(target);
}
