// Domain contracts and validation. No filesystem, transport, or UI dependencies.
import type { RoadmapCategory } from "./categories.ts";
export type RoadmapStage = { id: string; title: string; status: string; updatedAt?: string };
export type RoadmapIteration = {
  id: string;
  title: string;
  status: string;
  progress: number;
  goal: string;
  acceptanceCriteria: Array<string | RoadmapAcceptanceCriterion>;
  evidence?: RoadmapEvidence[];
  createdAt: string;
  updatedAt: string;
};
export type RoadmapUpdate = { date: string; kind: string; text: string };
export type RoadmapLink = { label: string; href: string };
export type RoadmapFeatureImage = { src: string; alt: string; caption?: string };
export const ACCEPTANCE_CRITERION_STATUSES = ["pending", "in_progress", "verified", "failed", "blocked", "waived", "stale"] as const;
export type RoadmapAcceptanceCriterionStatus = (typeof ACCEPTANCE_CRITERION_STATUSES)[number];
export type RoadmapAcceptanceCriterion = {
  id: string;
  statement: string;
  status?: RoadmapAcceptanceCriterionStatus;
  evidenceIds?: string[];
  notes?: string;
};
export const EVIDENCE_KINDS = ["test", "command", "browser-test", "screenshot", "video", "log", "file", "api-response", "manual-observation", "agent-review", "human-review"] as const;
export type RoadmapEvidenceKind = (typeof EVIDENCE_KINDS)[number];
export const EVIDENCE_STATUSES = ["passed", "failed", "informational", "stale"] as const;
export type RoadmapEvidenceStatus = (typeof EVIDENCE_STATUSES)[number];
export type RoadmapEvidence = {
  id: string;
  kind: RoadmapEvidenceKind;
  status: RoadmapEvidenceStatus;
  summary: string;
  command?: string;
  src?: string;
  capturedAt: string;
  revision?: string;
  featureId?: string;
  iterationId?: string;
  threadId?: string;
  changesetId?: string;
  environment?: { viewport?: string; browser?: string; os?: string };
  limitations?: string[];
  staleReason?: string;
  invalidatedAt?: string;
};
export type RoadmapPathScope = {
  primaryPaths: string[];
  observedPaths: string[];
  changedPaths: string[];
  scopeConfidence?: "low" | "medium" | "high";
  scopeNote?: string;
};
export type RoadmapFeatureOwnership = { paths?: string[]; contracts?: string[] };
export type RoadmapFeatureWatch = { paths?: string[]; contracts?: string[] };
export type RoadmapModuleRefs = { projectId: string; moduleIds: string[]; analysisIds: string[] };
export type RoadmapModuleReview = { analysisId: string; freshness: "current" | "stale"; findings: string[]; recommendedChecks: string[]; limitations: string[] };
export function validateModuleRefs(value: unknown): asserts value is RoadmapModuleRefs {
  const refs = record(value, "moduleRefs"); knownFields(refs, ["projectId", "moduleIds", "analysisIds"]);
  validateFeatureId(refs.projectId);
  for (const key of ["moduleIds", "analysisIds"]) {
    if (!Array.isArray(refs[key])) throw new RoadmapError(`moduleRefs.${key} must be an array of ids`);
    const ids = refs[key] as unknown[];
    for (const id of ids) validateFeatureId(id);
    if (new Set(ids).size !== ids.length) throw new RoadmapError(`Duplicate moduleRefs.${key}`);
  }
}
export type RoadmapThread = {
  moduleRefs?: RoadmapModuleRefs;
  schemaVersion: 1; id: string; status: "active" | "paused" | "completed" | "superseded";
  primaryFocus?: { featureId?: string; iterationId?: string; objective: string };
  relatedFeatures?: Array<{ featureId: string; relation: "potential-impact" | "discovered-during-work" | "explicit-follow-up"; reason?: string }>;
  scope: RoadmapPathScope; createdAt: string; updatedAt: string;
};
export type RoadmapChangeset = {
  moduleRefs?: RoadmapModuleRefs;
  schemaVersion: 1; id: string; threadId: string; source?: { featureId?: string; iterationId?: string };
  repository: { baseCommit?: string; relatedCommits?: string[]; workingTree: "clean" | "dirty-related" | "dirty-unrelated" | "unknown" };
  scope: RoadmapPathScope & { changedContracts?: string[] };
  summary: string; status: "draft" | "verified" | "superseded"; verificationIds?: string[]; createdAt: string;
};
export type RoadmapProjectEvent = {
  schemaVersion: 1; eventId: string; type: "feature.changeset.created" | "feature.contract.changed" | "feature.verification.failed" | "feature.handoff.updated" | "project.architecture.changed";
  source: { threadId?: string; changesetId?: string; featureId?: string; iterationId?: string };
  scope: { changedPaths: string[]; changedContracts?: string[]; relatedFeatureIds?: string[] };
  summary: string; impactPolicy?: "review-dependent-features" | "project-notice"; createdAt: string;
};
export type RoadmapAttention = {
  schemaVersion: 1; attentionId: string; eventId: string; targetFeatureId: string;
  reason: { kind: "path" | "contract" | "dependency" | "manual"; matched: string; confidence: "low" | "medium" | "high" };
  status: "open" | "acknowledged" | "reviewing" | "resolved" | "dismissed" | "stale";
  moduleAnalysis?: { projectId: string; analysisId: string };
  requiredAction?: string; createdAt: string; updatedAt: string;
};
export type RoadmapEvidenceSummary = { verified: number; failed: number; stale: number; informational: number; total: number; uncoveredCriteria: string[] };
export type RoadmapHandoff = {
  moduleReview?: RoadmapModuleReview[];
  moduleRefs?: RoadmapModuleRefs;
  schemaVersion: 1; id: string; threadId: string; changesetIds?: string[]; primaryFocus?: { featureId?: string; iterationId?: string };
  repository: { baseCommit?: string; relatedCommits?: string[]; workingTree: "clean" | "dirty-related" | "dirty-unrelated" | "unknown" };
  completedForPrimaryFocus: string[]; discoveredOutsidePrimaryFocus: string[];
  projectAttention?: Array<{ attentionId: string; targetFeatureId: string; status: RoadmapAttention["status"] }>;
  evidenceSummary?: RoadmapEvidenceSummary;
  continueFrom: string[]; decisionsToPreserve: string[]; verification: Array<{ command: string; status: "passed" | "failed" | "skipped"; exitCode?: number; note?: string }>;
  blockers: string[]; createdAt: string;
};
export const ACCEPTANCE_POLICIES = ["optional", "handoff-required", "completion-required"] as const;
export type AcceptancePolicy = (typeof ACCEPTANCE_POLICIES)[number];
export const FEATURE_PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type FeaturePriority = (typeof FEATURE_PRIORITIES)[number];
export const BUS_STATUSES = ["open", "acknowledged", "in-progress", "blocked", "completed", "declined"] as const;
export type RoadmapBusStatus = (typeof BUS_STATUSES)[number];
export type RoadmapFeatureHumanNote = {
  schemaVersion: 1; id: string; featureId: string; body: string;
  status: "open" | "resolved"; authorType: "human" | "agent"; author?: string;
  createdAt: string; updatedAt: string;
};
export const ROADMAP_PROJECT_BUS_TARGET = "__project__";
export type RoadmapBusRequest = {
  schemaVersion: 1; id: string; sourceFeatureId?: string; targetFeatureId: string;
  threadId?: string; iterationId?: string; title: string; body: string;
  priority: FeaturePriority; status: RoadmapBusStatus;
  authorType: "human" | "agent"; author?: string; createdAt: string; updatedAt: string;
  resolutionNote?: string;
};
export type RoadmapFeatureOrigin = { featureId: string; iterationId?: string };
export type RoadmapProgramSummary = { total: number; active: number; shipped: number; deferred: number; needsAttention: number; archived: number };
export type RoadmapFeature = {
  categoryId?: string | null;
  moduleRefs?: RoadmapModuleRefs;
  kind?: "feature" | "program";
  programId?: string | null;
  origin?: RoadmapFeatureOrigin;
  id: string; title: string; status: string;
  phase?: string; progress?: number; priority?: FeaturePriority; acceptancePolicy?: AcceptancePolicy; currentStage?: string; summary?: string; why?: string;
  scope?: string[]; outOfScope?: string[]; stages?: RoadmapStage[]; iterations?: RoadmapIteration[]; updates?: RoadmapUpdate[];
  links?: RoadmapLink[]; images?: RoadmapFeatureImage[]; acceptanceCriteria?: Array<string | RoadmapAcceptanceCriterion>; evidence?: RoadmapEvidence[]; notePath?: string; resumePoint?: string; nextActions?: string[];
  lastWorkedAt?: string; updatedAt?: string; modifiedAt?: string; order?: number; archivedAt?: string;
  ownership?: RoadmapFeatureOwnership;
  dependencies?: string[];
  watch?: RoadmapFeatureWatch;
};
export type RoadmapFeatureSummary = Pick<RoadmapFeature,
  "categoryId" | "moduleRefs" | "kind" | "programId" | "origin" | "id" | "title" | "status" | "phase" | "progress" | "priority" | "acceptancePolicy" | "currentStage" | "summary" | "updatedAt" | "modifiedAt" | "order" | "archivedAt" | "notePath"
> & { programSummary?: RoadmapProgramSummary; featurePath: string; currentIteration?: Pick<RoadmapIteration, "id" | "title" | "status" | "progress">; evidenceSummary?: Pick<RoadmapEvidenceSummary, "verified" | "failed" | "stale" | "informational" | "total"> };
export type RoadmapDocument = {
  categories?: RoadmapCategory[];
  version: number; updatedAt: string; statusOrder: string[]; stageStatusOrder: string[];
  features: RoadmapFeature[];
};
export type RoadmapIndex = Omit<RoadmapDocument, "features"> & { features: RoadmapFeatureSummary[] };
export const FEATURE_STATUSES = ["now", "ongoing", "next", "planned", "exploring", "deferred", "shipped"];
export const ACTIVE_FEATURE_STATUSES = ["now", "ongoing"];
export const STAGE_STATUSES = ["planned", "next", "now", "done", "blocked", "cut"];
export const ITERATION_STATUSES = ["planned", "ongoing", "shipped", "deferred"];
export const ITERATION_PATCH_FIELDS = ["title", "status", "progress", "goal", "acceptanceCriteria", "evidence"];

export class RoadmapError extends Error {
  constructor(message: string, public status = 422, public code = "invalid_input") { super(message); }
}
export function todayIsoDate(): string { return new Date().toISOString().slice(0, 10); }
export function record(value: unknown, name = "input"): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RoadmapError(`${name} must be an object`);
  return value as Record<string, unknown>;
}
export function text(value: unknown, name: string, required = false, max = 20000): string {
  if (typeof value !== "string" || (required && !value.trim())) throw new RoadmapError(`${name} must be ${required ? "a non-empty" : "a"} string`);
  if (value.length > max) throw new RoadmapError(`${name} exceeds ${max} characters`);
  return value;
}
export function validateFeatureId(id: unknown): asserts id is string {
  if (typeof id !== "string" || id.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new RoadmapError("id must use kebab-case (maximum 100 characters)");
}
export function assertFeatureStatus(status: string): void {
  if (!FEATURE_STATUSES.includes(status)) throw new RoadmapError(`invalid feature status: ${status}`);
}
export function assertStageStatus(status: string): void {
  if (!STAGE_STATUSES.includes(status)) throw new RoadmapError(`invalid stage status: ${status}`);
}
export function assertIterationStatus(status: string): void {
  if (!ITERATION_STATUSES.includes(status)) throw new RoadmapError(`invalid iteration status: ${status}`);
}
export function date(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new RoadmapError(`${field} must be a valid YYYY-MM-DD date`);
  return value;
}
export function safeHref(value: unknown, field: string): string {
  const href = text(value, field, true, 2048);
  if (/\s|[\\\x00-\x1f]/.test(href) || href.startsWith("//") || /^(?!https?:)[a-z][a-z0-9+.-]*:/i.test(href)) throw new RoadmapError(`${field} must be a relative path or HTTP(S) URL`);
  return href;
}
export function knownFields(value: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw new RoadmapError(`unknown or read-only field: ${key}`);
}
export const PATCH_FIELDS = ["categoryId", "kind", "programId", "title", "status", "acceptancePolicy", "phase", "progress", "currentStage", "summary", "why", "scope", "outOfScope", "stages", "links", "images", "acceptanceCriteria", "evidence", "resumePoint", "nextActions", "lastWorkedAt", "order", "priority", "ownership", "dependencies", "watch", "moduleRefs"];
function timestamp(value: unknown, field: string): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new RoadmapError(`${field} must be a valid ISO timestamp`);
  return value;
}
function validateAcceptanceCriteria(value: unknown, field: string): asserts value is Array<string | RoadmapAcceptanceCriterion> {
  if (!Array.isArray(value)) throw new RoadmapError(`${field} must be an array`);
  const ids = new Set<string>();
  for (const item of value) {
    if (typeof item === "string") { text(item, field, true, 1000); continue; }
    const criterion = record(item, `${field} item`);
    knownFields(criterion, ["id", "statement", "status", "evidenceIds", "notes"]);
    validateContextId(criterion.id, `${field}.id`);
    if (ids.has(criterion.id)) throw new RoadmapError(`duplicate acceptance criterion id: ${criterion.id}`);
    ids.add(criterion.id);
    text(criterion.statement, `${field}.statement`, true, 2000);
    if (criterion.status !== undefined && !ACCEPTANCE_CRITERION_STATUSES.includes(criterion.status as RoadmapAcceptanceCriterionStatus)) throw new RoadmapError(`invalid ${field}.status`);
    if (criterion.evidenceIds !== undefined) {
      if (!Array.isArray(criterion.evidenceIds)) throw new RoadmapError(`${field}.evidenceIds must be a string array`);
      for (const id of criterion.evidenceIds) validateContextId(id, `${field}.evidenceIds`);
    }
    if (criterion.notes !== undefined) text(criterion.notes, `${field}.notes`, false, 4000);
  }
}
function validateEvidence(value: unknown, field: string): asserts value is RoadmapEvidence[] {
  if (!Array.isArray(value)) throw new RoadmapError(`${field} must be an array`);
  const ids = new Set<string>();
  for (const item of value) {
    const evidence = record(item, `${field} item`);
    knownFields(evidence, ["id", "kind", "status", "summary", "command", "src", "capturedAt", "revision", "featureId", "iterationId", "threadId", "changesetId", "environment", "limitations", "staleReason", "invalidatedAt"]);
    validateContextId(evidence.id, `${field}.id`);
    if (ids.has(evidence.id)) throw new RoadmapError(`duplicate evidence id: ${evidence.id}`);
    ids.add(evidence.id);
    if (!EVIDENCE_KINDS.includes(evidence.kind as RoadmapEvidenceKind)) throw new RoadmapError(`invalid ${field}.kind`);
    if (!EVIDENCE_STATUSES.includes(evidence.status as RoadmapEvidenceStatus)) throw new RoadmapError(`invalid ${field}.status`);
    text(evidence.summary, `${field}.summary`, true, 4000);
    if (evidence.command !== undefined) text(evidence.command, `${field}.command`, false, 4000);
    if (evidence.src !== undefined) safeHref(evidence.src, `${field}.src`);
    timestamp(evidence.capturedAt, `${field}.capturedAt`);
    for (const key of ["revision", "featureId", "iterationId", "threadId", "changesetId"]) if (evidence[key] !== undefined) text(evidence[key], `${field}.${key}`, true, 300);
    if (evidence.environment !== undefined) {
      const environment = record(evidence.environment, `${field}.environment`);
      knownFields(environment, ["viewport", "browser", "os"]);
      for (const key of ["viewport", "browser", "os"]) if (environment[key] !== undefined) text(environment[key], `${field}.environment.${key}`, false, 300);
    }
    if (evidence.staleReason !== undefined) text(evidence.staleReason, `${field}.staleReason`, false, 2000);
    if (evidence.invalidatedAt !== undefined) timestamp(evidence.invalidatedAt, `${field}.invalidatedAt`);
    if (evidence.limitations !== undefined) {
      if (!Array.isArray(evidence.limitations)) throw new RoadmapError(`${field}.limitations must be a string array`);
      for (const limitation of evidence.limitations) text(limitation, `${field}.limitations`, false, 1000);
    }
  }
}
export function validateIteration(value: unknown): asserts value is RoadmapIteration {
  const iteration = record(value, "iteration");
  knownFields(iteration, ["id", "title", "status", "progress", "goal", "acceptanceCriteria", "evidence", "createdAt", "updatedAt"]);
  validateContextId(iteration.id, "iteration.id");
  text(iteration.title, "iteration.title", true, 180);
  assertIterationStatus(text(iteration.status, "iteration.status", true));
  if (typeof iteration.progress !== "number" || !Number.isFinite(iteration.progress) || iteration.progress < 0 || iteration.progress > 100) throw new RoadmapError("iteration.progress must be between 0 and 100");
  text(iteration.goal, "iteration.goal", true, 2000);
  validateAcceptanceCriteria(iteration.acceptanceCriteria, "iteration.acceptanceCriteria");
  if (iteration.evidence !== undefined) validateEvidence(iteration.evidence, "iteration.evidence");
  date(iteration.createdAt, "iteration.createdAt");
  date(iteration.updatedAt, "iteration.updatedAt");
}

export function validateFeature(value: unknown): asserts value is RoadmapFeature {
  const f = record(value, "feature");
  validateFeatureId(f.id);
  if (f.kind !== undefined && !["feature", "program"].includes(String(f.kind))) throw new RoadmapError("kind must be feature or program");
  if (f.programId !== undefined && f.programId !== null) validateFeatureId(f.programId);
  if (f.categoryId !== undefined && f.categoryId !== null) validateFeatureId(f.categoryId);
  if (f.origin !== undefined) {
    const origin = record(f.origin, "origin"); knownFields(origin, ["featureId", "iterationId"]);
    validateFeatureId(origin.featureId);
    if (origin.iterationId !== undefined) validateContextId(origin.iterationId, "origin.iterationId");
  }
  text(f.title, "title", true, 180);
  text(f.status, "status", true); assertFeatureStatus(f.status as string);
  if (f.priority !== undefined && !FEATURE_PRIORITIES.includes(f.priority as FeaturePriority)) throw new RoadmapError("invalid feature priority");
  if (f.acceptancePolicy !== undefined && !ACCEPTANCE_POLICIES.includes(f.acceptancePolicy as AcceptancePolicy)) throw new RoadmapError("invalid acceptance policy");
  for (const key of ["phase", "currentStage", "summary", "why", "resumePoint"]) if (f[key] !== undefined) text(f[key], key);
  if (f.progress !== undefined && (typeof f.progress !== "number" || !Number.isFinite(f.progress) || f.progress < 0 || f.progress > 100)) throw new RoadmapError("progress must be between 0 and 100");
  if (f.order !== undefined && (typeof f.order !== "number" || !Number.isFinite(f.order))) throw new RoadmapError("order must be a finite number");
  for (const key of ["lastWorkedAt", "updatedAt", "archivedAt"]) if (f[key] !== undefined) date(f[key], key);
  // Optional for legacy records; only the store assigns this canonical UTC timestamp.
  if (f.modifiedAt !== undefined && (typeof f.modifiedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(f.modifiedAt) || !Number.isFinite(Date.parse(f.modifiedAt)) || new Date(f.modifiedAt).toISOString() !== f.modifiedAt)) throw new RoadmapError("modifiedAt must be a valid UTC ISO timestamp with milliseconds");
  for (const key of ["scope", "outOfScope", "nextActions"]) {
    if (f[key] !== undefined) {
      if (!Array.isArray(f[key])) throw new RoadmapError(`${key} must be a string array`);
      for (const item of f[key] as unknown[]) text(item, key);
    }
  }
  if (f.notePath !== undefined) safeHref(f.notePath, "notePath");
  for (const key of ["stages", "iterations", "updates", "links", "images", "acceptanceCriteria", "evidence"]) if (f[key] !== undefined && !Array.isArray(f[key])) throw new RoadmapError(`${key} must be an array`);
  if (f.acceptanceCriteria !== undefined) validateAcceptanceCriteria(f.acceptanceCriteria, "acceptanceCriteria");
  if (f.evidence !== undefined) validateEvidence(f.evidence, "evidence");
  for (const value of (f.images ?? []) as unknown[]) {
    const image = record(value, "image"); knownFields(image, ["src", "alt", "caption"]);
    safeHref(image.src, "image.src"); text(image.alt, "image.alt", true, 240);
    if (image.caption !== undefined) text(image.caption, "image.caption", false, 500);
  }
  for (const key of ["dependencies"]) if (f[key] !== undefined) {
    if (!Array.isArray(f[key])) throw new RoadmapError(`${key} must be a string array`);
    for (const item of f[key] as unknown[]) text(item, key, true, 200);
  }
  if (f.moduleRefs !== undefined) validateModuleRefs(f.moduleRefs);
  for (const key of ["ownership", "watch"]) if (f[key] !== undefined) validateFeatureScope(f[key], key);
  const iterationIds = new Set<string>();
  for (const value of (f.iterations ?? []) as unknown[]) {
    validateIteration(value);
    const iteration = value as RoadmapIteration;
    if (iterationIds.has(iteration.id)) throw new RoadmapError(`duplicate iteration id: ${iteration.id}`);
    iterationIds.add(iteration.id);
  }
  const ids = new Set<string>();
  for (const value of (f.stages ?? []) as unknown[]) {
    const stage = record(value, "stage"); knownFields(stage, ["id", "title", "status", "updatedAt"]);
    validateFeatureId(stage.id); text(stage.title, "stage.title", true); assertStageStatus(text(stage.status, "stage.status", true));
    if (ids.has(stage.id)) throw new RoadmapError(`duplicate stage id: ${stage.id}`); ids.add(stage.id);
    if (stage.updatedAt !== undefined) date(stage.updatedAt, "stage.updatedAt");
  }
  for (const value of (f.updates ?? []) as unknown[]) validateUpdate(value);
  for (const value of (f.links ?? []) as unknown[]) {
    const link = record(value, "link"); knownFields(link, ["label", "href"]);
    text(link.label, "link.label", true); safeHref(link.href, "link.href");
  }
}

function validatePathArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new RoadmapError(`${field} must be a string array`);
  return value.map((item) => text(item, field, true, 1000));
}
function validateFeatureScope(value: unknown, field: string): void {
  const scope = record(value, field); knownFields(scope, ["paths", "contracts"]);
  if (scope.paths !== undefined) validatePathArray(scope.paths, `${field}.paths`);
  if (scope.contracts !== undefined) validatePathArray(scope.contracts, `${field}.contracts`);
}
export function validateContextId(id: unknown, field = "id"): asserts id is string {
  if (typeof id !== "string" || id.length > 160 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new RoadmapError(`${field} must use kebab-case (maximum 160 characters)`);
}
export function validatePathScope(value: unknown, field = "scope", allowContracts = false): asserts value is RoadmapPathScope {
  const scope = record(value, field); knownFields(scope, allowContracts ? ["primaryPaths", "observedPaths", "changedPaths", "scopeConfidence", "scopeNote", "changedContracts"] : ["primaryPaths", "observedPaths", "changedPaths", "scopeConfidence", "scopeNote"]);
  for (const key of ["primaryPaths", "observedPaths", "changedPaths"]) validatePathArray(scope[key], `${field}.${key}`);
  if (scope.scopeConfidence !== undefined && !["low", "medium", "high"].includes(String(scope.scopeConfidence))) throw new RoadmapError(`${field}.scopeConfidence is invalid`);
  if (scope.scopeNote !== undefined) text(scope.scopeNote, `${field}.scopeNote`, false, 4000);
}
export function validateThread(value: unknown): asserts value is RoadmapThread {
  const thread = record(value, "thread"); knownFields(thread, ["schemaVersion", "id", "status", "primaryFocus", "relatedFeatures", "scope", "createdAt", "updatedAt", "moduleRefs"]);
  if (thread.moduleRefs !== undefined) validateModuleRefs(thread.moduleRefs);
  if (thread.schemaVersion !== 1) throw new RoadmapError("thread.schemaVersion must be 1"); validateContextId(thread.id);
  if (!["active", "paused", "completed", "superseded"].includes(String(thread.status))) throw new RoadmapError("invalid thread status");
  if (thread.primaryFocus !== undefined) { const focus = record(thread.primaryFocus, "primaryFocus"); knownFields(focus, ["featureId", "iterationId", "objective"]); text(focus.objective, "primaryFocus.objective", true, 2000); if (focus.featureId !== undefined) validateFeatureId(focus.featureId); if (focus.iterationId !== undefined) validateContextId(focus.iterationId, "primaryFocus.iterationId"); }
  if (thread.relatedFeatures !== undefined) { if (!Array.isArray(thread.relatedFeatures)) throw new RoadmapError("relatedFeatures must be an array"); for (const item of thread.relatedFeatures) { const relation = record(item, "relatedFeature"); knownFields(relation, ["featureId", "relation", "reason"]); validateFeatureId(relation.featureId); if (!["potential-impact", "discovered-during-work", "explicit-follow-up"].includes(String(relation.relation))) throw new RoadmapError("invalid related feature relation"); if (relation.reason !== undefined) text(relation.reason, "relatedFeature.reason", false, 2000); } }
  validatePathScope(thread.scope); date(thread.createdAt, "thread.createdAt"); date(thread.updatedAt, "thread.updatedAt");
}
export function validateChangeset(value: unknown): asserts value is RoadmapChangeset {
  const item = record(value, "changeset"); knownFields(item, ["schemaVersion", "id", "threadId", "source", "repository", "scope", "summary", "status", "verificationIds", "createdAt", "moduleRefs"]);
  if (item.moduleRefs !== undefined) validateModuleRefs(item.moduleRefs);
  if (item.schemaVersion !== 1) throw new RoadmapError("changeset.schemaVersion must be 1"); validateContextId(item.id); validateContextId(item.threadId, "threadId");
  const repository = record(item.repository, "repository"); knownFields(repository, ["baseCommit", "relatedCommits", "workingTree"]); if (!["clean", "dirty-related", "dirty-unrelated", "unknown"].includes(String(repository.workingTree))) throw new RoadmapError("invalid repository.workingTree");
  if (repository.baseCommit !== undefined) text(repository.baseCommit, "repository.baseCommit", true, 200); if (repository.relatedCommits !== undefined) validatePathArray(repository.relatedCommits, "repository.relatedCommits");
  validatePathScope(item.scope, "scope", true); const scope = item.scope as Record<string, unknown>; if (scope.changedContracts !== undefined) validatePathArray(scope.changedContracts, "scope.changedContracts");
  text(item.summary, "summary", true, 4000); if (!["draft", "verified", "superseded"].includes(String(item.status))) throw new RoadmapError("invalid changeset status"); if (item.verificationIds !== undefined) validatePathArray(item.verificationIds, "verificationIds"); date(item.createdAt, "createdAt");
}
export function validateProjectEvent(value: unknown): asserts value is RoadmapProjectEvent {
  const item = record(value, "event"); knownFields(item, ["schemaVersion", "eventId", "type", "source", "scope", "summary", "impactPolicy", "createdAt"]); if (item.schemaVersion !== 1) throw new RoadmapError("event.schemaVersion must be 1"); validateContextId(item.eventId, "eventId");
  if (!["feature.changeset.created", "feature.contract.changed", "feature.verification.failed", "feature.handoff.updated", "project.architecture.changed"].includes(String(item.type))) throw new RoadmapError("invalid event type");
  const source = record(item.source, "event.source"); knownFields(source, ["threadId", "changesetId", "featureId", "iterationId"]); for (const key of ["threadId", "changesetId", "iterationId"]) if (source[key] !== undefined) validateContextId(source[key], `source.${key}`); if (source.featureId !== undefined) validateFeatureId(source.featureId);
  const scope = record(item.scope, "event.scope"); knownFields(scope, ["changedPaths", "changedContracts", "relatedFeatureIds"]); validatePathArray(scope.changedPaths, "event.scope.changedPaths"); for (const key of ["changedContracts", "relatedFeatureIds"]) if (scope[key] !== undefined) validatePathArray(scope[key], `event.scope.${key}`); if (item.impactPolicy !== undefined && !["review-dependent-features", "project-notice"].includes(String(item.impactPolicy))) throw new RoadmapError("invalid impact policy"); text(item.summary, "event.summary", true, 4000); date(item.createdAt, "event.createdAt");
}
export function validateAttention(value: unknown): asserts value is RoadmapAttention {
  const item = record(value, "attention"); knownFields(item, ["schemaVersion", "attentionId", "eventId", "targetFeatureId", "reason", "status", "requiredAction", "createdAt", "updatedAt", "moduleAnalysis"]); if (item.moduleAnalysis !== undefined) { const ref = record(item.moduleAnalysis, "moduleAnalysis"); knownFields(ref, ["projectId", "analysisId"]); validateFeatureId(ref.projectId); validateFeatureId(ref.analysisId); } if (item.schemaVersion !== 1) throw new RoadmapError("attention.schemaVersion must be 1"); validateContextId(item.attentionId, "attentionId"); validateContextId(item.eventId, "eventId"); validateFeatureId(item.targetFeatureId); const reason = record(item.reason, "attention.reason"); knownFields(reason, ["kind", "matched", "confidence"]); if (!["path", "contract", "dependency", "manual"].includes(String(reason.kind))) throw new RoadmapError("invalid attention reason"); text(reason.matched, "attention.reason.matched", true, 1000); if (!["low", "medium", "high"].includes(String(reason.confidence))) throw new RoadmapError("invalid attention confidence"); if (!["open", "acknowledged", "reviewing", "resolved", "dismissed", "stale"].includes(String(item.status))) throw new RoadmapError("invalid attention status"); if (item.requiredAction !== undefined) text(item.requiredAction, "requiredAction", false, 2000); date(item.createdAt, "attention.createdAt"); date(item.updatedAt, "attention.updatedAt");
}


export function validateHandoff(value: unknown): asserts value is RoadmapHandoff {
  const item = record(value, "handoff");
  knownFields(item, ["schemaVersion", "id", "threadId", "changesetIds", "primaryFocus", "repository", "completedForPrimaryFocus", "discoveredOutsidePrimaryFocus", "projectAttention", "evidenceSummary", "continueFrom", "decisionsToPreserve", "verification", "blockers", "createdAt", "moduleRefs", "moduleReview"]);
  if (item.moduleRefs !== undefined) validateModuleRefs(item.moduleRefs);
  if (item.moduleReview !== undefined) {
    if (!Array.isArray(item.moduleReview)) throw new RoadmapError("moduleReview must be an array");
    for (const value of item.moduleReview) { const review = record(value, "moduleReview"); knownFields(review, ["analysisId", "freshness", "findings", "recommendedChecks", "limitations"]); validateFeatureId(review.analysisId); if (!["current", "stale"].includes(String(review.freshness))) throw new RoadmapError("Invalid moduleReview freshness"); for (const key of ["findings", "recommendedChecks", "limitations"]) { if (!Array.isArray(review[key])) throw new RoadmapError(`moduleReview.${key} must be a string array`); for (const entry of review[key] as unknown[]) text(entry, `moduleReview.${key}`, true); } }
  }
  if (item.schemaVersion !== 1) throw new RoadmapError("handoff.schemaVersion must be 1"); validateContextId(item.id); validateContextId(item.threadId, "threadId");
  if (item.changesetIds !== undefined) validatePathArray(item.changesetIds, "changesetIds");
  if (item.primaryFocus !== undefined) { const focus = record(item.primaryFocus, "primaryFocus"); knownFields(focus, ["featureId", "iterationId"]); if (focus.featureId !== undefined) validateFeatureId(focus.featureId); if (focus.iterationId !== undefined) validateContextId(focus.iterationId, "primaryFocus.iterationId"); }
  const repository = record(item.repository, "repository"); knownFields(repository, ["baseCommit", "relatedCommits", "workingTree"]); if (!["clean", "dirty-related", "dirty-unrelated", "unknown"].includes(String(repository.workingTree))) throw new RoadmapError("invalid handoff repository.workingTree");
  for (const key of ["completedForPrimaryFocus", "discoveredOutsidePrimaryFocus", "continueFrom", "decisionsToPreserve", "blockers"]) validatePathArray(item[key], `handoff.${key}`);
  if (item.projectAttention !== undefined && !Array.isArray(item.projectAttention)) throw new RoadmapError("handoff.projectAttention must be an array");
  if (item.evidenceSummary !== undefined) { const summary = record(item.evidenceSummary, "handoff.evidenceSummary"); knownFields(summary, ["verified", "failed", "stale", "informational", "total", "uncoveredCriteria"]); for (const key of ["verified", "failed", "stale", "informational", "total"]) if (typeof summary[key] !== "number" || !Number.isInteger(summary[key]) || Number(summary[key]) < 0) throw new RoadmapError(`handoff.evidenceSummary.${key} must be a non-negative integer`); if (!Array.isArray(summary.uncoveredCriteria)) throw new RoadmapError("handoff.evidenceSummary.uncoveredCriteria must be an array"); }
  if (!Array.isArray(item.verification)) throw new RoadmapError("handoff.verification must be an array");
  for (const verification of item.verification) { const entry = record(verification, "verification"); knownFields(entry, ["command", "status", "exitCode", "note"]); text(entry.command, "verification.command", true, 2000); if (!["passed", "failed", "skipped"].includes(String(entry.status))) throw new RoadmapError("invalid verification status"); if (entry.exitCode !== undefined && (typeof entry.exitCode !== "number" || !Number.isInteger(entry.exitCode))) throw new RoadmapError("verification.exitCode must be an integer"); if (entry.note !== undefined) text(entry.note, "verification.note", false, 2000); }
  date(item.createdAt, "handoff.createdAt");
}

export function validateUpdate(value: unknown): asserts value is RoadmapUpdate {
  const update = record(value, "update"); knownFields(update, ["date", "kind", "text"]);
  date(update.date, "date"); text(update.kind, "kind", true, 100); text(update.text, "text", true);
}
export function assertOneCurrentStage(stages: RoadmapStage[]): void {
  if (stages.filter(stage => stage.status === "now").length > 1) throw new RoadmapError("a feature may have at most one current (now) stage");
}
export function validateFeatureHumanNote(value: unknown): asserts value is RoadmapFeatureHumanNote {
  const item = record(value, "feature note");
  knownFields(item, ["schemaVersion", "id", "featureId", "body", "status", "authorType", "author", "createdAt", "updatedAt"]);
  if (item.schemaVersion !== 1) throw new RoadmapError("feature note.schemaVersion must be 1");
  validateContextId(item.id, "note.id"); validateFeatureId(item.featureId);
  text(item.body, "note.body", true, 10000);
  if (!["open", "resolved"].includes(String(item.status))) throw new RoadmapError("invalid feature note status");
  if (!["human", "agent"].includes(String(item.authorType))) throw new RoadmapError("invalid feature note authorType");
  if (item.author !== undefined) text(item.author, "note.author", false, 200);
  date(item.createdAt, "note.createdAt"); date(item.updatedAt, "note.updatedAt");
}
export function validateRoadmapBusRequest(value: unknown): asserts value is RoadmapBusRequest {
  const item = record(value, "bus request");
  knownFields(item, ["schemaVersion", "id", "sourceFeatureId", "targetFeatureId", "threadId", "iterationId", "title", "body", "priority", "status", "authorType", "author", "createdAt", "updatedAt", "resolutionNote"]);
  if (item.schemaVersion !== 1) throw new RoadmapError("bus.schemaVersion must be 1");
  validateContextId(item.id, "bus.id");
  if (item.targetFeatureId !== ROADMAP_PROJECT_BUS_TARGET) validateFeatureId(item.targetFeatureId);
  if (item.sourceFeatureId !== undefined) validateFeatureId(item.sourceFeatureId);
  if (item.threadId !== undefined) validateContextId(item.threadId, "bus.threadId");
  if (item.iterationId !== undefined) validateContextId(item.iterationId, "bus.iterationId");
  text(item.title, "bus.title", true, 180); text(item.body, "bus.body", true, 10000);
  if (!FEATURE_PRIORITIES.includes(item.priority as FeaturePriority)) throw new RoadmapError("invalid bus priority");
  if (!BUS_STATUSES.includes(item.status as RoadmapBusStatus)) throw new RoadmapError("invalid bus status");
  if (!["human", "agent"].includes(String(item.authorType))) throw new RoadmapError("invalid bus authorType");
  if (item.author !== undefined) text(item.author, "bus.author", false, 200);
  if (item.resolutionNote !== undefined) text(item.resolutionNote, "bus.resolutionNote", false, 4000);
  date(item.createdAt, "bus.createdAt"); date(item.updatedAt, "bus.updatedAt");
}

export function findFeature(data: RoadmapDocument, id: string): RoadmapFeature {
  validateFeatureId(id);
  const feature = data.features.find(feature => feature.id === id);
  if (!feature) throw new RoadmapError(`feature not found: ${id}`, 404, "not_found");
  return feature;
}

// Human review contracts. Review data is stored separately from feature snapshots.
export const REVIEW_SESSION_STATUSES = ["open", "closed"] as const;
export const ANNOTATION_TYPES = ["issue", "suggestion", "decision", "question"] as const;
export const ANNOTATION_STATUSES = ["open", "accepted", "rejected", "resolved", "stale"] as const;
export type ReviewSessionStatus = (typeof REVIEW_SESSION_STATUSES)[number];
export type AnnotationType = (typeof ANNOTATION_TYPES)[number];
export type AnnotationStatus = (typeof ANNOTATION_STATUSES)[number];
export type ReviewTarget =
  | { type: "block"; assetId: string; blockId: string; contentHash?: string }
  | { type: "text-range"; assetId: string; blockId?: string; exact: string; prefix?: string; suffix?: string; contentHash?: string; start?: number; end?: number };
export type ReviewSession = { id: string; featureId: string; iterationId?: string; stageId?: string; title: string; status: ReviewSessionStatus; createdAt: string; updatedAt: string };
export type ReviewAnnotation = { id: string; sessionId: string; featureId: string; iterationId?: string; stageId?: string; target: ReviewTarget; type: AnnotationType; status: AnnotationStatus; body: string; createdAt: string; updatedAt: string };
export type ReviewSessionInput = Pick<ReviewSession, "featureId" | "iterationId" | "stageId" | "title">;
export type ReviewSessionPatch = Partial<Pick<ReviewSession, "iterationId" | "stageId" | "title" | "status">>;
export type ReviewAnnotationInput = Pick<ReviewAnnotation, "featureId" | "iterationId" | "stageId" | "target" | "type" | "body">;
export type ReviewAnnotationPatch = Partial<Pick<ReviewAnnotation, "iterationId" | "stageId" | "target" | "type" | "status" | "body">>;
export type Revisioned<T> = T & { revision: string };
export class ReviewError extends RoadmapError {}
function reviewEnum<T extends readonly string[]>(value: unknown, name: string, values: T): void { if (typeof value !== "string" || !values.includes(value)) throw new ReviewError(`invalid ${name}`); }
function reviewRequired(value: unknown, name: string, max = 20000): void { text(value, name, true, max); }
function reviewOptional(value: unknown, name: string, max = 160): void { if (value !== undefined) text(value, name, false, max); }
function reviewDate(value: unknown, name: string): void { if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new ReviewError(`${name} must be a valid ISO timestamp`); }
function reviewId(value: unknown, name: string): void { validateContextId(String(value), name); }
export function validateTarget(value: unknown): asserts value is ReviewTarget {
  const target = record(value, "target");
  if (target.type === "block") { knownFields(target, ["type", "assetId", "blockId", "contentHash"]); reviewRequired(target.assetId, "target.assetId", 500); reviewRequired(target.blockId, "target.blockId", 500); reviewOptional(target.contentHash, "target.contentHash", 256); return; }
  if (target.type === "text-range") { knownFields(target, ["type", "assetId", "blockId", "exact", "prefix", "suffix", "contentHash", "start", "end"]); reviewRequired(target.assetId, "target.assetId", 500); reviewRequired(target.exact, "target.exact", 10000); reviewOptional(target.blockId, "target.blockId", 500); reviewOptional(target.prefix, "target.prefix", 2000); reviewOptional(target.suffix, "target.suffix", 2000); reviewOptional(target.contentHash, "target.contentHash", 256); for (const key of ["start", "end"]) if (target[key] !== undefined && (!Number.isInteger(target[key]) || Number(target[key]) < 0)) throw new ReviewError(`target.${key} must be a non-negative integer`); return; }
  throw new ReviewError("target.type must be block or text-range");
}
export function validateSession(value: unknown): asserts value is ReviewSession { const item = record(value, "session"); knownFields(item, ["id", "featureId", "iterationId", "stageId", "title", "status", "createdAt", "updatedAt", "revision"]); reviewId(item.id, "session.id"); reviewId(item.featureId, "session.featureId"); reviewOptional(item.iterationId, "session.iterationId"); reviewOptional(item.stageId, "session.stageId"); reviewRequired(item.title, "session.title", 300); reviewEnum(item.status, "session.status", REVIEW_SESSION_STATUSES); reviewDate(item.createdAt, "session.createdAt"); reviewDate(item.updatedAt, "session.updatedAt"); }
export function validateAnnotation(value: unknown): asserts value is ReviewAnnotation { const item = record(value, "annotation"); knownFields(item, ["id", "sessionId", "featureId", "iterationId", "stageId", "target", "type", "status", "body", "createdAt", "updatedAt", "revision"]); reviewId(item.id, "annotation.id"); reviewId(item.sessionId, "annotation.sessionId"); reviewId(item.featureId, "annotation.featureId"); reviewOptional(item.iterationId, "annotation.iterationId"); reviewOptional(item.stageId, "annotation.stageId"); validateTarget(item.target); reviewEnum(item.type, "annotation.type", ANNOTATION_TYPES); reviewEnum(item.status, "annotation.status", ANNOTATION_STATUSES); reviewRequired(item.body, "annotation.body"); reviewDate(item.createdAt, "annotation.createdAt"); reviewDate(item.updatedAt, "annotation.updatedAt"); }

// Compatibility helpers used by the review storage adapter.
export function assertKnownFields(value: Record<string, unknown>, allowed: readonly string[]): void { knownFields(value, allowed); }
export function requiredText(value: unknown, name: string, max = 20000): string { return text(value, name, true, max); }
export function optionalText(value: unknown, name: string, max = 20000): string | undefined { return value === undefined ? undefined : text(value, name, false, max); }
export function validateDate(value: unknown, name: string): string { return date(value, name); }
export function validateId(value: unknown, name = "id"): asserts value is string { validateContextId(value, name); }

