import { expect, test } from "bun:test";
import { projectModuleGraph } from "../src/roadmap/module-graph.ts";
import { consume, moduleRecord, scenario } from "./fixtures/module-contracts.ts";

test("graph is deterministic, consumer to provider, isolated and does not mutate declarations", () => {
  const {modules} = scenario(); const original = structuredClone(modules);
  const graph = projectModuleGraph("fixture", modules);
  expect(graph).toEqual(projectModuleGraph("fixture", [...modules].reverse()));
  expect(graph.edges[0].consumerModuleId).toBe("editor");
  expect(graph.edges[0].providerModuleId).toBe("schema");
  expect(graph.nodes.find(node=>node.id==="schema")?.consumerCount).toBe(2);
  graph.nodes[0].contracts[0].promise="UI mutation";
  expect(modules).toEqual(original);
  expect(()=>projectModuleGraph("foreign",modules)).toThrow("project mismatch");
  expect(()=>projectModuleGraph("fixture",[modules[0],modules[0]])).toThrow("Duplicate");
});
test("graph preserves parallel assumptions and exposes missing, archived, inferred and stale references", () => {
  const a=moduleRecord("a"), b=moduleRecord("b");b.lifecycle="archived";
  consume(a,"b","first");consume(a,"b","second");consume(a,"missing");
  a.dependencies[0].reviewState="inferred";a.dependencies[0].evidence[0].revision="old";
  a.dependencies[1].contractId="absent";
  const graph=projectModuleGraph("fixture",[a,b]);
  expect(graph.nodes.map(node=>node.id)).toEqual(["a"]);
  expect(graph.edges).toHaveLength(3);
  expect(graph.edges[0].states).toEqual(["inferred","stale-evidence","archived-provider"]);
  expect(graph.edges.find(edge=>edge.dependencyId==="second")?.states).toContain("missing-contract");
  expect(graph.edges.find(edge=>edge.providerModuleId==="missing")?.states).toContain("missing-provider");
  expect(projectModuleGraph("fixture",[a,b],true).nodes).toHaveLength(2);
});
test("cycles include self loops but not unrelated incoming edges; contract uncertainty is visible", () => {
  const a=moduleRecord("a"),b=moduleRecord("b"),c=moduleRecord("c");
  consume(a,"b");consume(b,"a");consume(c,"a");consume(c,"c");
  b.contracts[0].reviewState="declared";delete b.contracts[0].verifiedRevision;
  const graph=projectModuleGraph("fixture",[a,b,c]);
  expect(graph.edges.filter(edge=>edge.states.includes("cycle")).map(edge=>edge.id)).toEqual(["a/b","b/a","c/c"]);
  expect(graph.edges[0].states).toContain("contract-unreviewed");
  expect(graph.edges[0].states).toContain("contract-stale-evidence");
  expect(projectModuleGraph("fixture",[]).nodes).toEqual([]);
});
