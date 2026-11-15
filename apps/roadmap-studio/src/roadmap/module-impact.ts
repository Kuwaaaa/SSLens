// Pure advisory analysis: no Git, filesystem, LLM, command execution or policy gates.
import { RoadmapError } from "./model.ts";
import { matchesModulePath } from "./module-paths.ts";
import { validateModuleChangeInput, validateModuleRecord } from "./module-validation.ts";
import type {
  CheckRecommendation, ContractTrigger, DeclarationEvidence, ModuleChangeInput, ModuleFinding,
  ModuleImpactBrief, ModuleRecord, ReviewedDeclaration,
} from "./module-model.ts";

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function unique<T>(items: T[]): T[] {
  return [...new Map(items.map(item => [JSON.stringify(item), item])).entries()].sort(([a], [b]) => compare(a, b)).map(([, item]) => item);
}
const normalizedEvidence = (items: DeclarationEvidence[]) => unique(items.map(e => ({ source: e.source, ...(e.revision === undefined ? {} : { revision: e.revision }) })));
function normalizedChecks(items: CheckRecommendation[]): CheckRecommendation[] {
  return unique(items.map(c => ({ id: c.id, instruction: c.instruction, evidence: normalizedEvidence(c.evidence) })));
}

export function analyzeModuleImpact(records: ModuleRecord[], input: ModuleChangeInput): ModuleImpactBrief {
  validateModuleChangeInput(input);
  // Foreign projects cannot contribute declarations, dependencies, evidence or paths.
  const modules = records.filter(m => m.projectId === input.projectId).sort((a, b) => compare(a.id, b.id));
  const byId = new Map<string, ModuleRecord>();
  for (const module of modules) {
    validateModuleRecord(module);
    if (byId.has(module.id)) throw new RoadmapError(`duplicate module id: ${module.id}`);
    byId.set(module.id, module);
  }
  const freshness = input.currentRevision !== undefined && input.currentRevision !== input.revision ? "stale" : "current";
  const paths = unique(input.paths.map(p => ({path: p.path, kind: p.kind})));
  const findings = new Map<string, ModuleFinding>();
  const touched = new Map<string, Set<string>>();
  const addModule = (id: string, path?: string) => {
    if (!touched.has(id)) touched.set(id, new Set());
    if (path !== undefined) touched.get(id)!.add(path);
  };
  function add(kind: ModuleFinding["kind"], reason: string, details: Partial<Omit<ModuleFinding, "id" | "kind" | "action" | "reason">> = {}) {
    const identity = [input.projectId, input.revision, kind, details.moduleId ?? null, details.providerModuleId ?? null,
      details.contractId ?? null, details.dependencyId ?? null, details.path ?? null];
    const id = JSON.stringify(identity);
    const previous = findings.get(id);
    findings.set(id, {
      ...details, id, kind, action: "review-needed", reason,
      evidence: normalizedEvidence([...(previous?.evidence ?? []), ...(details.evidence ?? [])]),
      checks: normalizedChecks([...(previous?.checks ?? []), ...(details.checks ?? [])]),
      chains: unique([...(previous?.chains ?? []), ...(details.chains ?? [])]),
    });
  }
  const currentEvidence = (items: DeclarationEvidence[]) => freshness === "current" && items.length > 0 && items.every(e => e.revision === input.revision);
  const needsReview = (declaration: ReviewedDeclaration) => declaration.reviewState !== "reviewed" ||
    declaration.verifiedRevision !== input.revision || !currentEvidence(declaration.evidence);
  function declarationReview(moduleId: string, declaration: ReviewedDeclaration, contractId?: string, dependencyId?: string) {
    if (needsReview(declaration)) add("declaration-review", "Declaration is inferred, unreviewed, lacks current evidence or was verified against another revision.", {
      moduleId, ...(contractId ? {contractId} : {}), ...(dependencyId ? {dependencyId} : {}), evidence: declaration.evidence,
    });
  }
  if (freshness === "stale") add("revision-changed", "The analyzed snapshot differs from the current snapshot; reanalyze before relying on these recommendations.");
  if (!paths.length && !input.changes.length) add("empty-scope", "No paths or explicit changes supplied; no safety conclusion is possible.");
  for (const entry of paths) {
    const owners = modules.filter(m => m.lifecycle === "active" && m.paths.some(pattern => matchesModulePath(entry.path, pattern)));
    if (!owners.length) add("unknown-path", "No active module declares this path; dependency coverage is unknown.", {path: entry.path});
    if (owners.length > 1) add("ambiguous-path", `Multiple modules declare this path: ${owners.map(m => m.id).join(", ")}. Review every candidate.`, {path: entry.path});
    for (const owner of owners) addModule(owner.id, entry.path);
  }

  type QueueItem = {moduleId: string; contractId: string; trigger: ContractTrigger; chain: string[]; visited: string[]; depth: number; evidence: DeclarationEvidence[]};
  const queue: QueueItem[] = [];
  const seedKeys = new Map<string, QueueItem>();
  const seeds = [...input.changes].sort((a,b) => compare(JSON.stringify(a), JSON.stringify(b)));
  for (const change of seeds) {
    const module = byId.get(change.moduleId);
    if (!module || module.lifecycle !== "active") {
      add("unknown-module", "Explicit change references a missing or archived module.", {moduleId: change.moduleId, evidence: change.evidence});
      continue;
    }
    addModule(module.id);
    if (change.kind !== "contract") continue;
    const contract = module.contracts.find(c => c.id === change.contractId);
    if (!contract) {
      add("contract-review", "Explicit change references a contract that is not declared by this module.", {moduleId: module.id, contractId: change.contractId, evidence: change.evidence});
      continue;
    }
    add("contract-review", "A public contract is explicitly marked changed; review its promise and compatibility checks.", {
      moduleId: module.id, contractId: contract.id, evidence: [...change.evidence,...contract.evidence], checks: contract.checks,
    });
    const key = JSON.stringify([module.id,contract.id,change.trigger]);
    if (!seedKeys.has(key)) {
      const endpoint = `${module.id}/${contract.id}`;
      const seed: QueueItem = {moduleId: module.id, contractId: contract.id, trigger: change.trigger, chain: [endpoint], visited: [endpoint], depth: 0, evidence: [...change.evidence]};
      seedKeys.set(key, seed); queue.push(seed);
    } else {
      const seed = seedKeys.get(key)!; seed.evidence = normalizedEvidence([...seed.evidence,...change.evidence]);
    }
  }
  const maxDepth = input.maxDepth ?? 8;
  const maxVisits = 2000;
  let visits = 0;
  for (let index = 0; index < queue.length; index++) {
    if (++visits > maxVisits) { add("traversal-limited", "Impact traversal reached its visit budget; additional impacts may exist."); break; }
    const item = queue[index]!;
    const provider = byId.get(item.moduleId)!;
    const contract = provider.contracts.find(c => c.id === item.contractId)!;
    declarationReview(provider.id, contract, contract.id);
    for (const consumer of modules.filter(m => m.lifecycle === "active")) for (const dependency of [...consumer.dependencies].sort((a,b) => compare(a.id,b.id))) {
      if (dependency.providerModuleId !== item.moduleId || dependency.contractId !== item.contractId ||
          (item.trigger !== "unknown" && !dependency.triggers.includes("any") && !dependency.triggers.includes(item.trigger))) continue;
      if (item.depth >= maxDepth) {
        add("traversal-limited", "Impact traversal reached its depth limit; additional consumers need review.", {moduleId: consumer.id, providerModuleId: provider.id, contractId: item.contractId, dependencyId: dependency.id});
        continue;
      }
      const chain = [...item.chain, `${consumer.id}/${dependency.id}`];
      addModule(consumer.id);
      declarationReview(consumer.id, dependency, dependency.contractId, dependency.id);
      add("consumer-review", `Consumer assumption may be affected: ${dependency.reason}`, {
        moduleId: consumer.id, providerModuleId: provider.id, contractId: item.contractId, dependencyId: dependency.id,
        evidence: [...item.evidence,...contract.evidence,...dependency.evidence], checks: dependency.checks, chains: [chain],
      });
      for (const exposed of [...dependency.exposesContracts].sort(compare)) {
        const endpoint = `${consumer.id}/${exposed}`;
        if (item.visited.includes(endpoint)) continue;
        // An exposed contract's semantic change is not proven; match all downstream trigger types.
        if (queue.length >= maxVisits) {
          add("traversal-limited", "Impact traversal reached its queue budget; additional impacts may exist.");
          continue;
        }
        queue.push({moduleId: consumer.id, contractId: exposed, trigger: "unknown", chain: [...chain,endpoint], visited: [...item.visited,endpoint], depth: item.depth+1,
          evidence: [...item.evidence,...contract.evidence,...dependency.evidence]});
      }
    }
  }

  // Diagnose broken references without discarding the consumer-owned assumptions.
  for (const consumer of modules.filter(m => m.lifecycle === "active")) for (const dependency of [...consumer.dependencies].sort((a,b) => compare(a.id,b.id))) {
    if (!touched.has(consumer.id) && !touched.has(dependency.providerModuleId) && !input.changes.some(c => c.moduleId === dependency.providerModuleId || c.moduleId === consumer.id)) continue;
    const provider = byId.get(dependency.providerModuleId);
    if (!provider || provider.lifecycle === "archived" || !provider.contracts.some(c => c.id === dependency.contractId)) {
      add("unresolved-dependency", "Dependency references a missing/archived provider or missing contract.", {
        moduleId: consumer.id, providerModuleId: dependency.providerModuleId, contractId: dependency.contractId,
        dependencyId: dependency.id, evidence: dependency.evidence, checks: dependency.checks,
      });
    }
  }

  const localChecks: ModuleImpactBrief["localChecks"] = [];
  for (const [id] of [...touched].sort(([a],[b]) => compare(a,b))) {
    const module = byId.get(id)!;
    if (!module.contracts.length) add("declaration-review", "Module has no declared public contracts; compatibility coverage is unknown.", {moduleId:id});
    for (const dependency of module.dependencies) declarationReview(id, dependency, dependency.contractId, dependency.id);
    for (const contract of module.contracts) {
      declarationReview(id, contract, contract.id);
      for (const check of normalizedChecks(contract.checks)) localChecks.push({...check,moduleId:id,contractId:contract.id});
    }
    // Path-touched and explicitly changed modules need classification; propagated consumers carry their own reasons.
    if (!touched.get(id)!.size && !input.changes.some(c => c.moduleId === id)) continue;
    const classifications = input.changes.filter(c => c.moduleId === id);
    const internal = classifications.filter(c => c.kind === "internal");
    const supportedInternal = module.contracts.length > 0 && internal.length > 0 && internal.every(c => currentEvidence(c.evidence)) && module.contracts.every(c => !needsReview(c));
    if (!classifications.some(c => c.kind === "contract") && !supportedInternal) add("semantic-review", "Path changes do not establish their semantic effect; review public contracts before assuming an internal-only change.", {moduleId:id,evidence:internal.flatMap(c=>c.evidence)});
  }
  return {
    schemaVersion: 1, projectId: input.projectId, revision: input.revision, mode: "advisory", coverage: "declared-only", freshness,
    limitations: ["Only declared project-local relationships are analyzed; no findings is not proof of safety.",
      "Paths identify review candidates, not semantic breaks. Recommendations are not executed or verified test results.",
      "Revision identities and change classifications are supplied by the caller; include dirty working-tree state in snapshot identities.",
      "Conditional propagation is bounded and only follows explicitly exposed contracts."],
    paths,
    modules: [...touched].sort(([a],[b]) => compare(a,b)).map(([moduleId,matchedPaths]) => ({moduleId, responsibility: byId.get(moduleId)!.responsibility, nonResponsibilities: [...byId.get(moduleId)!.nonResponsibilities], paths:[...matchedPaths].sort(compare), dependencies: structuredClone([...byId.get(moduleId)!.dependencies].sort((a,b)=>compare(a.id,b.id))),
      contracts:[...byId.get(moduleId)!.contracts].sort((a,b)=>compare(a.id,b.id)).map(c=>({id:c.id,promise:c.promise,invariants:[...c.invariants]}))})),
    localChecks: unique(localChecks), findings:[...findings.values()].sort((a,b)=>compare(a.id,b.id)),
  };
}