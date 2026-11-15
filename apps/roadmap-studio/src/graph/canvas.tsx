import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BaseEdge, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps, type Viewport } from '@xyflow/react';
import { layoutGraph, roundedPath, type Connection, type GraphLayout, type LayoutNode, type ModuleGraph } from './layout.ts';
import '@xyflow/react/dist/style.css';
import './canvas.css';

type Camera = { x: number; y: number; scale: number };
type Props = {
  graph: ModuleGraph; node: string | null; edge: string | null; filter: string;
  focusIds: string[] | null; affected: string[]; affectedEdges: string[]; camera: Camera | null; locateId?: string | null;
  onSelect: (node: string | null, edge: string | null) => void;
  onCamera: (camera: Camera) => void;
};
type NodeData = { label: string; ports: LayoutNode['ports']; lifecycle: string; cycle: boolean; match: boolean; affected: boolean };
type FlowNode = Node<NodeData, 'module'>;
type EdgeData = { connection: Connection; points: { x: number; y: number }[]; affected: boolean };
type FlowEdge = Edge<EdgeData, 'contract'>;
type Commands = { fit: () => void; zoom: (factor: number) => void; pan: (dx: number, dy: number) => void; locate: (id: string) => void };

function ModuleNode({ data, selected }: NodeProps<FlowNode>) {
  return <div className={`module-flow-node ${data.match ? 'match' : ''} ${data.affected ? 'affected' : ''} ${data.cycle ? 'cycle' : ''}`} aria-pressed={selected} title={`${data.label} / ${data.lifecycle}`}>
    <span>{data.label}</span>{data.lifecycle !== 'active' && <small>{data.lifecycle}</small>}
    {data.ports.map(port => <Handle key={port.id} id={port.id} type={port.side} position={port.side === 'source' ? Position.Right : Position.Left} isConnectable={false} style={{ left: port.x, top: port.y }} />)}
  </div>;
}

function ContractEdge({ id, data, selected }: EdgeProps<FlowEdge>) {
  if (!data) return null;
  const path = roundedPath(data.points), points = data.points;
  const segments = points.slice(1).map((b, i) => ({ a: points[i], b, length: Math.hypot(b.x - points[i].x, b.y - points[i].y) })).sort((a, b) => b.length - a.length);
  const longest = segments[0], labelX = (longest.a.x + longest.b.x) / 2, labelY = (longest.a.y + longest.b.y) / 2;
  const end = points.at(-1)!, previous = points.at(-2)!, angle = Math.atan2(end.y - previous.y, end.x - previous.x) * 180 / Math.PI;
  return <g className={`graph-link ${data.affected ? 'affected' : ''}`} aria-pressed={selected} data-graph-consumer={data.connection.consumer} data-graph-provider={data.connection.provider} data-graph-dependency-count={data.connection.dependencies.length}>
    <BaseEdge id={id} path={path} interactionWidth={18} className={`graph-edge ${data.affected ? 'affected' : ''}`} />
    <path className="graph-direction" transform={`translate(${end.x},${end.y}) rotate(${angle})`} d="M -16 -4 L -12 0 L -16 4" />
    {data.connection.dependencies.length > 1 && <g className="graph-link-count" transform={`translate(${labelX},${labelY})`}><rect x={-14} y={-10} width={28} height={20} rx={6} /><text y={4}>×{data.connection.dependencies.length}</text></g>}
  </g>;
}
const nodeTypes = { module: ModuleNode }, edgeTypes = { contract: ContractEdge };

function Canvas({ props, commands, host }: { props: Props; commands: { current: Commands | null }; host: HTMLElement }) {
  const flow = useReactFlow<FlowNode, FlowEdge>();
  const [ready, setReady] = useState(false);
  const [layout, setLayout] = useState<GraphLayout | null>(null), [error, setError] = useState('');
  const latest = useRef(props); latest.current = props;
  const initialized = useRef(false), autoFit = useRef(!props.camera);
  useEffect(() => {
    let active = true;
    layoutGraph(props.graph).then(result => { if (active) setLayout(result); }).catch(reason => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, [props.graph]);
  const visible = (id: string) => !props.focusIds || props.focusIds.includes(id);
  const nodes: FlowNode[] = useMemo(() => (layout?.nodes ?? []).filter(n => !props.focusIds || props.focusIds.includes(n.id)).map(n => {
    const record = props.graph.nodes.find(item => item.id === n.id);
    return { id: n.id, type: 'module', position: { x: n.x, y: n.y }, width: n.width, height: n.height, style: { width: n.width, height: n.height }, selected: props.node === n.id,
      ariaLabel: `Module ${n.id}`, className: 'graph-node', data: { label: n.id, lifecycle: record?.lifecycle ?? 'missing', ports: n.ports, cycle: record?.states.includes('cycle') ?? false, match: !!props.filter && `${record?.id} ${record?.title} ${record?.responsibility}`.toLowerCase().includes(props.filter.toLowerCase()), affected: props.affected.includes(n.id) } };
  }), [layout, props]);
  const edges: FlowEdge[] = (layout?.connections ?? []).filter(c => visible(c.consumer) && visible(c.provider)).map(c => ({ id: c.id, type: 'contract', source: c.consumer, target: c.provider, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle,
    selected: c.dependencies.some(d => d.id === props.edge), ariaLabel: `${c.consumer} to ${c.provider}: ${c.dependencies.length} declared dependencies`, data: { connection: c, points: c.points, affected: c.dependencies.some(d => props.affectedEdges.includes(d.id)) } }));
  function fit() {
    if (!layout) return;
    autoFit.current = true;
    const current = latest.current, drawer = host.parentElement?.querySelector('.graph-detail');
    const area = host.getBoundingClientRect(), detail = drawer?.getBoundingClientRect();
    let width = area.width, height = area.height;
    if (detail) { if (matchMedia('(max-width:700px)').matches) height = Math.max(48, detail.top - area.top - 8); else width = Math.max(48, detail.left - area.left - 8); }
    const visibleNode = (id: string) => !current.focusIds || current.focusIds.includes(id);
    const bounds = layout.nodes.filter(n => visibleNode(n.id)).flatMap(n => [{ x: n.x - 16, y: n.y - 16 }, { x: n.x + n.width + 16, y: n.y + n.height + 16 }]);
    bounds.push(...layout.connections.filter(c => visibleNode(c.consumer) && visibleNode(c.provider)).flatMap(c => c.points.map(p => ({ x: p.x, y: p.y }))));
    const left = Math.min(...bounds.map(p => p.x)) - 16, top = Math.min(...bounds.map(p => p.y)) - 16;
    const w = Math.max(...bounds.map(p => p.x)) + 16 - left, h = Math.max(...bounds.map(p => p.y)) + 16 - top;
    const zoom = Math.max(.01, Math.min(2, (width - 32) / w, (height - 32) / h));
    return flow.setViewport({ x: (width - w * zoom) / 2 - left * zoom, y: (height - h * zoom) / 2 - top * zoom, zoom });
  }
  commands.current = {
    fit,
    zoom(factor) { autoFit.current = false; const { zoom } = flow.getViewport(); void flow.zoomTo(Math.max(Math.min(.2, zoom), Math.min(2, zoom * factor))); },
    pan(dx, dy) { autoFit.current = false; const v = flow.getViewport(); void flow.setViewport({ ...v, x: v.x + dx, y: v.y + dy }); },
    locate(id) { autoFit.current = false; const n = layout?.nodes.find(n => n.id === id); if (n) void flow.setCenter(n.x + n.width / 2, n.y + n.height / 2, { zoom: flow.getViewport().zoom }); },
  };
  useEffect(() => {
    if (!layout || !ready || initialized.current) return;
    let active = true;
    const frame = requestAnimationFrame(async () => {
      if (latest.current.camera) { const c = latest.current.camera; await flow.setViewport({ x: c.x, y: c.y, zoom: c.scale }); }
      else await fit();
      if (!active) return;
      if (latest.current.locateId) commands.current?.locate(latest.current.locateId);
      initialized.current = true;
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [layout, ready]);
  useEffect(() => {
    const observer = new ResizeObserver(() => { if (initialized.current && autoFit.current) fit(); });
    observer.observe(host);
    return () => observer.disconnect();
  }, [layout]);
  const viewportChanged = (event: unknown, viewport: Viewport) => {
    if (event) autoFit.current = false;
    latest.current.onCamera({ x: viewport.x, y: viewport.y, scale: viewport.zoom });
  };
  if (error) return <p role="alert">Graph layout failed: {error}</p>;
  return <>
    {!layout && <p role="status">Laying out module dependencies…</p>}
    <ReactFlow<FlowNode, FlowEdge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
      nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} elementsSelectable
      minZoom={.01} maxZoom={2} zoomOnScroll zoomOnPinch panOnDrag preventScrolling
      onNodeClick={(_, node) => props.onSelect(node.id, null)} onEdgeClick={(_, edge) => props.onSelect(null, edge.data!.connection.dependencies[0].id)}
      onMove={viewportChanged} onMoveEnd={viewportChanged} deleteKeyCode={null} selectionKeyCode={null}
      ariaLabelConfig={{ 'node.a11yDescription.default': 'Press Enter or Space to inspect the module.', 'edge.a11yDescription.default': 'Press Enter or Space to inspect dependencies.' }}
      onInit={() => setReady(true)}
    />
  </>;
}

export function mountGraph(host: HTMLElement, initial: Props) {
  const root = createRoot(host), commands: { current: Commands | null } = { current: null };
  root.render(<ReactFlowProvider><Canvas props={initial} commands={commands} host={host} /></ReactFlowProvider>);
  // React Flow handles pointer/viewport mechanics; shell owns application selection.
  const keydown = (event: KeyboardEvent) => {
    const node = (event.target as Element).closest<HTMLElement>('.react-flow__node');
    const edge = (event.target as Element).closest<HTMLElement>('.react-flow__edge');
    if ((event.key === 'Enter' || event.key === ' ') && (node || edge)) {
      event.preventDefault(); event.stopPropagation();
      if (node) initial.onSelect(node.dataset.id!, null);
      else { const connection = groupEdge(edge!.dataset.id!); initial.onSelect(null, connection); }
    }
    if (event.target !== host) return;
    if (event.key === '+' || event.key === '=') { event.preventDefault(); commands.current?.zoom(1.2); }
    else if (event.key === '-') { event.preventDefault(); commands.current?.zoom(1 / 1.2); }
    else if (event.key === '0') { event.preventDefault(); commands.current?.fit(); }
    else if (event.key.startsWith('Arrow')) { event.preventDefault(); commands.current?.pan(event.key === 'ArrowLeft' ? 40 : event.key === 'ArrowRight' ? -40 : 0, event.key === 'ArrowUp' ? 40 : event.key === 'ArrowDown' ? -40 : 0); }
  };
  const groupEdge = (id: string) => { const [consumer, provider] = JSON.parse(id); return initial.graph.edges.find(e => e.consumerModuleId === consumer && e.providerModuleId === provider)!.id; };
  host.addEventListener('keydown', keydown, true);
  return { fit: () => commands.current?.fit(), zoom: (factor: number) => commands.current?.zoom(factor), destroy: () => { host.removeEventListener('keydown', keydown, true); root.unmount(); } };
}
