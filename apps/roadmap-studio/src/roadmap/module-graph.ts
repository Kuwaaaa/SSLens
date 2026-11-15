import type { ModuleRecord, ReviewedDeclaration } from "./module-model.ts";
import { RoadmapError } from "./model.ts";

// Pure read model. Evidence consistency is not verification against a live checkout.
export function projectModuleGraph(projectId: string, records: ModuleRecord[], includeArchived = false) {
  if (records.some(module => module.projectId !== projectId)) throw new RoadmapError("Graph module project mismatch");
  const modules = structuredClone(records).sort((a, b) => a.id.localeCompare(b.id));
  if (new Set(modules.map(module => module.id)).size !== modules.length) throw new RoadmapError("Duplicate graph module");
  const byId = new Map(modules.map(module => [module.id, module]));
  function reviewStates(declaration: ReviewedDeclaration) {
    const states: string[] = [];
    if (declaration.reviewState !== "reviewed") states.push(declaration.reviewState === "inferred" ? "inferred" : "unreviewed");
    if (!declaration.verifiedRevision || !declaration.evidence.length || declaration.evidence.some(item => item.revision !== declaration.verifiedRevision)) states.push("stale-evidence");
    return states;
  }
  const visible = modules.filter(module => includeArchived || module.lifecycle === "active");
  const edges = visible.flatMap(consumer => consumer.dependencies.map(dependency => {
    const provider = byId.get(dependency.providerModuleId);
    const contract = provider?.contracts.find(item => item.id === dependency.contractId);
    const states = reviewStates(dependency);
    if (!provider) states.push("missing-provider");
    else {
      if (provider.lifecycle === "archived") states.push("archived-provider");
      if (!contract) states.push("missing-contract");
      else states.push(...reviewStates(contract).map(state => `contract-${state}`));
    }
    return { ...dependency, id: `${consumer.id}/${dependency.id}`, dependencyId: dependency.id, consumerModuleId: consumer.id, providerContract: contract ?? null, states };
  })).sort((a, b) => a.id.localeCompare(b.id));
  // Iterative reachability also handles self-loops without recursion limits.
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) adjacency.set(edge.consumerModuleId, [...(adjacency.get(edge.consumerModuleId) ?? []), edge.providerModuleId]);
  for (const edge of edges) {
    const pending = [edge.providerModuleId], visited = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (id === edge.consumerModuleId) { edge.states.push("cycle"); break; }
      if (visited.has(id)) continue;
      visited.add(id); pending.push(...(adjacency.get(id) ?? []));
    }
  }
  const nodes = visible.map(module => ({ ...module,
    consumerCount: new Set(edges.filter(edge => edge.providerModuleId === module.id).map(edge => edge.consumerModuleId)).size,
    states: [...new Set([...module.contracts.flatMap(reviewStates), ...edges.filter(edge => edge.consumerModuleId === module.id).flatMap(edge => edge.states)])].sort(),
  }));
  return { schemaVersion: 1, projectId, coverage: "declared-only", nodes, edges,
    diagnostics: edges.flatMap(edge => edge.states.map(kind => ({ kind, moduleId: edge.consumerModuleId, dependencyId: edge.dependencyId, edgeId: edge.id }))),
    limitations: ["Only declared module relationships are shown; missing edges do not establish independence.", "Evidence revision consistency does not verify the current Git checkout. Checks are recommendations and are never executed here."],
  };
}
