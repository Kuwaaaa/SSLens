import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkNode, ElkPoint, ElkExtendedEdge } from 'elkjs/lib/elk-api';
import type { projectModuleGraph } from '../roadmap/module-graph.ts';

export type ModuleGraph = ReturnType<typeof projectModuleGraph> & { declarationsRevision: string };
export type Connection = { id: string; consumer: string; provider: string; dependencies: ModuleGraph['edges']; sourceHandle: string; targetHandle: string };
export type LayoutNode = { id: string; x: number; y: number; width: number; height: number; ports: { id: string; side: 'source' | 'target'; x: number; y: number }[] };
export type GraphLayout = { nodes: LayoutNode[]; connections: (Connection & { points: ElkPoint[] })[] };

export function groupConnections(graph: ModuleGraph): Connection[] {
  const groups = new Map<string, Connection>();
  for (const dependency of graph.edges) {
    const id = JSON.stringify([dependency.consumerModuleId, dependency.providerModuleId]);
    if (!groups.has(id)) groups.set(id, { id, consumer: dependency.consumerModuleId, provider: dependency.providerModuleId, dependencies: [], sourceHandle: id + ':out', targetHandle: id + ':in' });
    groups.get(id)!.dependencies.push(dependency);
  }
  return [...groups.values()].sort((a, b) => a.id.localeCompare(b.id));
}

const elk = new ELK();
let cached: { key: string; promise: Promise<GraphLayout> } | undefined;

// Presentation layout only. ELK owns layer assignment, ports and orthogonal routes;
// the server continues to own dependency identities, contracts and diagnostics.
export function layoutGraph(graph: ModuleGraph): Promise<GraphLayout> {
  const connections = groupConnections(graph);
  const ids = [...new Set([...graph.nodes.map(n => n.id), ...connections.flatMap(c => [c.consumer, c.provider])])].sort();
  const key = JSON.stringify([graph.projectId, ids, connections]);
  if (cached?.key === key) return cached.promise;
  const children: ElkNode[] = ids.map(id => {
    const outgoing = connections.filter(c => c.consumer === id), incoming = connections.filter(c => c.provider === id);
    return { id, width: 280, height: Math.max(48, (Math.max(outgoing.length, incoming.length) + 1) * 14),
      layoutOptions: { 'elk.portConstraints': 'FIXED_ORDER' },
      ports: [...outgoing.map(c => ({ id: c.sourceHandle, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } })),
        ...incoming.map(c => ({ id: c.targetHandle, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } }))] };
  });
  const promise = elk.layout({ id: 'root', layoutOptions: {
    'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
    'elk.spacing.nodeNode': '48', 'elk.layered.spacing.nodeNodeBetweenLayers': '110',
    'elk.spacing.edgeEdge': '18', 'elk.layered.spacing.edgeEdgeBetweenLayers': '18',
    'elk.layered.mergeEdges': 'false', 'elk.padding': '[top=40,left=40,bottom=40,right=40]',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
    'elk.layered.unnecessaryBendpoints': 'true',
  }, children, edges: connections.map(c => ({ id: c.id, sources: [c.sourceHandle], targets: [c.targetHandle] })) as ElkExtendedEdge[] }).then(result => ({
    nodes: (result.children ?? []).map(n => ({ id: n.id, x: n.x!, y: n.y!, width: n.width!, height: n.height!, ports: (n.ports ?? []).map(p => ({ id: p.id, side: p.id.endsWith(':out') ? 'source' as const : 'target' as const, x: p.x!, y: p.y! })) })),
    connections: connections.map(c => {
      const section = result.edges?.find(e => e.id === c.id)?.sections?.[0];
      if (!section) throw new Error(`ELK returned no route for ${c.id}`);
      return { ...c, points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint] };
    }),
  }));
  cached = { key, promise };
  promise.catch(() => { if (cached?.promise === promise) cached = undefined; });
  return promise;
}

export function roundedPath(points: ElkPoint[]): string {
  const p = points.filter((point, i) => !i || point.x !== points[i - 1].x || point.y !== points[i - 1].y);
  let path = `M ${p[0].x} ${p[0].y}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1], before = Math.hypot(b.x - a.x, b.y - a.y), after = Math.hypot(c.x - b.x, c.y - b.y), radius = Math.min(8, before / 2, after / 2);
    path += ` L ${b.x + (a.x - b.x) * radius / before} ${b.y + (a.y - b.y) * radius / before} Q ${b.x} ${b.y} ${b.x + (c.x - b.x) * radius / after} ${b.y + (c.y - b.y) * radius / after}`;
  }
  return path + ` L ${p.at(-1)!.x} ${p.at(-1)!.y}`;
}
