import { expect, test } from 'bun:test';
import { createRoadmapHandler } from '../src/http.ts';
import { layoutGraph, groupConnections, type ModuleGraph } from '../src/graph/layout.ts';
import { projectModuleGraph } from '../src/roadmap/module-graph.ts';
import { consume, moduleRecord } from './fixtures/module-contracts.ts';

test('ELK preserves bundled identities, missing/disconnected nodes and valid ports for cycles/self-loops', async () => {
  const a = moduleRecord('a'), b = moduleRecord('b'), isolated = moduleRecord('isolated');
  consume(a, 'b', 'first'); consume(a, 'b', 'second'); consume(a, 'missing'); consume(b, 'a'); consume(b, 'b');
  const graph: ModuleGraph = { ...projectModuleGraph('fixture', [a, b, isolated]), declarationsRevision: 'fixture' };
  const original = structuredClone(graph), layout = await layoutGraph(graph);
  expect(graph).toEqual(original);
  expect(groupConnections(graph).find(c => c.consumer === 'a' && c.provider === 'b')!.dependencies.map(d => d.dependencyId)).toEqual(['first', 'second']);
  expect(layout.nodes.map(n => n.id).sort()).toEqual(['a', 'b', 'isolated', 'missing']);
  const ports = new Set(layout.nodes.flatMap(n => n.ports.map(p => p.id)));
  for (const connection of layout.connections) {
    expect(ports.has(connection.sourceHandle)).toBe(true);
    expect(ports.has(connection.targetHandle)).toBe(true);
    expect(connection.points.length).toBeGreaterThanOrEqual(2);
    expect(connection.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  }
});

test('React Flow browser assets belong to the app, work without project docs and retain transport guards', async () => {
  const handler = createRoadmapHandler({}, '/missing-project-docs');
  const script = await handler(new Request('http://localhost/roadmap-assets/canvas.js'));
  expect(script.status).toBe(200);
  expect(script.headers.get('content-type')).toContain('javascript');
  expect((await script.text()).length).toBeGreaterThan(1000);
  const css = await handler(new Request('http://localhost/roadmap-assets/canvas.css'));
  expect(css.status).toBe(200);
  expect(await css.text()).toContain('.react-flow');
  const head = await handler(new Request('http://localhost/roadmap-assets/canvas.js', { method: 'HEAD' }));
  expect(head.status).toBe(200); expect(await head.text()).toBe('');
  expect((await handler(new Request('http://localhost/roadmap-assets/unknown.js'))).status).toBe(404);
  expect((await handler(new Request('http://localhost/roadmap-assets/canvas.js', { method: 'POST' }))).status).toBe(405);
  expect((await handler(new Request('http://localhost/roadmap-assets/canvas.js', { headers: { Origin: 'https://foreign.example' } }))).status).toBe(403);
});
