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
