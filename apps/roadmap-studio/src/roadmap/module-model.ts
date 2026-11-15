// Long-lived module declarations. No IO, transport, execution or Feature lifecycle.
export type DeclarationEvidence = { source: string; revision?: string };
export type ReviewState = "declared" | "inferred" | "reviewed";
export type ContractTrigger = "shape" | "behavior" | "persistence" | "unknown";
export type CheckRecommendation = { id: string; instruction: string; evidence: DeclarationEvidence[] };
export type ReviewedDeclaration = {
  reviewState: ReviewState;
  verifiedRevision?: string;
  evidence: DeclarationEvidence[];
};
export type ModuleContract = ReviewedDeclaration & {
  id: string;
  promise: string;
  invariants: string[];
  checks: CheckRecommendation[];
};
export type ModuleDependency = ReviewedDeclaration & {
  id: string;
  providerModuleId: string;
  contractId: string;
  reason: string;
  triggers: ("any" | Exclude<ContractTrigger, "unknown">)[];
  // Explicitly exposed consumer contracts, not all contracts of a reachable module.
  exposesContracts: string[];
  checks: CheckRecommendation[];
};
export type ModuleRecord = {
  schemaVersion: 1;
  projectId: string;
  id: string;
  title: string;
  responsibility: string;
  nonResponsibilities: string[];
  paths: string[];
  lifecycle: "active" | "archived";
  contracts: ModuleContract[];
  dependencies: ModuleDependency[];
};
export type ModulePathChange = { path: string; kind: "planned" | "staged" | "unstaged" | "untracked" };
export type ModuleChange = { moduleId: string; evidence: DeclarationEvidence[] } & (
  { kind: "internal" } | { kind: "contract"; contractId: string; trigger: ContractTrigger }
);
export type ModuleChangeInput = {
  schemaVersion: 1;
  projectId: string;
  // Adapter-supplied snapshot identity; must include dirty state when applicable.
  revision: string;
  currentRevision?: string;
  paths: ModulePathChange[];
  changes: ModuleChange[];
  maxDepth?: number;
};
export type ModuleFindingKind = "unknown-path" | "ambiguous-path" | "semantic-review" |
  "declaration-review" | "unresolved-dependency" | "contract-review" | "consumer-review" |
  "revision-changed" | "traversal-limited" | "unknown-module" | "empty-scope";
export type ModuleFinding = {
  id: string;
  kind: ModuleFindingKind;
  action: "review-needed";
  moduleId?: string;
  providerModuleId?: string;
  contractId?: string;
  dependencyId?: string;
  path?: string;
  reason: string;
  evidence: DeclarationEvidence[];
  checks: CheckRecommendation[];
  chains: string[][];
};
export type ModuleImpactBrief = {
  schemaVersion: 1;
  projectId: string;
  revision: string;
  mode: "advisory";
  coverage: "declared-only";
  freshness: "current" | "stale";
  limitations: string[];
  paths: ModulePathChange[];
  modules: { moduleId: string; responsibility: string; nonResponsibilities: string[]; paths: string[]; dependencies: ModuleDependency[]; contracts: { id: string; promise: string; invariants: string[] }[] }[];
  localChecks: (CheckRecommendation & { moduleId: string; contractId: string })[];
  findings: ModuleFinding[];
};