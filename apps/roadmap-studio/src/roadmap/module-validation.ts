import { knownFields, record, RoadmapError, safeHref, text, validateFeatureId } from "./model.ts";
import { validateModulePath } from "./module-paths.ts";
import type { ModuleChangeInput, ModuleRecord } from "./module-model.ts";

function list(value: unknown, field: string, max = 1000): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new RoadmapError(`${field} must be an array of at most ${max} items`);
  return value;
}
function strings(value: unknown, field: string, ids = false): string[] {
  const items = list(value, field);
  for (const item of items) ids ? validateFeatureId(item) : text(item, field, true, 2000);
  if (new Set(items).size !== items.length) throw new RoadmapError(`duplicate ${field}`);
  return items as string[];
}
function oneOf(value: unknown, values: readonly string[], field: string) {
  if (typeof value !== "string" || !values.includes(value)) throw new RoadmapError(`invalid ${field}`);
}
function version(value: unknown) { if (value !== 1) throw new RoadmapError("unsupported module schemaVersion"); }
function evidence(value: unknown) {
  for (const item of list(value, "evidence", 100)) {
    const e = record(item, "evidence"); knownFields(e, ["source", "revision"]);
    safeHref(e.source, "evidence.source");
    if (e.revision !== undefined) text(e.revision, "evidence.revision", true, 300);
  }
}
function reviewed(value: Record<string, unknown>) {
  oneOf(value.reviewState, ["declared", "inferred", "reviewed"], "reviewState");
  if (value.verifiedRevision !== undefined) text(value.verifiedRevision, "verifiedRevision", true, 300);
  evidence(value.evidence);
}
function checks(value: unknown) {
  uniqueRecords(value, "checks", check => {
    knownFields(check, ["id", "instruction", "evidence"]);
    text(check.instruction, "check.instruction", true, 2000); evidence(check.evidence);
  });
}
function uniqueRecords(value: unknown, field: string, validate: (item: Record<string, unknown>) => void) {
  const seen = new Set<string>();
  for (const item of list(value, field)) {
    const entry = record(item, field); validateFeatureId(entry.id);
    if (seen.has(entry.id)) throw new RoadmapError(`duplicate ${field} id: ${entry.id}`);
    seen.add(entry.id); validate(entry);
  }
}
const reviewFields = ["reviewState", "verifiedRevision", "evidence"];
export function validateModuleRecord(value: unknown): asserts value is ModuleRecord {
  const m = record(value, "module");
  knownFields(m, ["schemaVersion", "projectId", "id", "title", "responsibility", "nonResponsibilities", "paths", "lifecycle", "contracts", "dependencies"]);
  version(m.schemaVersion); validateFeatureId(m.projectId); validateFeatureId(m.id);
  text(m.title, "module.title", true, 180); text(m.responsibility, "module.responsibility", true, 4000);
  strings(m.nonResponsibilities, "nonResponsibilities");
  const paths = strings(m.paths, "paths"); for (const path of paths) validateModulePath(path, true);
  oneOf(m.lifecycle, ["active", "archived"], "module.lifecycle");
  uniqueRecords(m.contracts, "contracts", c => {
    knownFields(c, ["id", "promise", "invariants", "checks", ...reviewFields]); reviewed(c);
    text(c.promise, "contract.promise", true, 4000); strings(c.invariants, "invariants"); checks(c.checks);
  });
  const contractIds = new Set((m.contracts as {id: string}[]).map(c => c.id));
  uniqueRecords(m.dependencies, "dependencies", d => {
    knownFields(d, ["id", "providerModuleId", "contractId", "reason", "triggers", "exposesContracts", "checks", ...reviewFields]);
    validateFeatureId(d.providerModuleId); validateFeatureId(d.contractId); reviewed(d);
    text(d.reason, "dependency.reason", true, 4000); checks(d.checks);
    const triggers = strings(d.triggers, "triggers");
    if (!triggers.length) throw new RoadmapError("dependency.triggers cannot be empty");
    for (const trigger of triggers) oneOf(trigger, ["any", "shape", "behavior", "persistence"], "dependency trigger");
    for (const id of strings(d.exposesContracts, "exposesContracts", true)) if (!contractIds.has(id)) throw new RoadmapError(`exposesContracts references unknown local contract: ${id}`);
  });
}
export function validateModuleChangeInput(value: unknown): asserts value is ModuleChangeInput {
  const input = record(value, "module change input");
  knownFields(input, ["schemaVersion", "projectId", "revision", "currentRevision", "paths", "changes", "maxDepth"]);
  version(input.schemaVersion); validateFeatureId(input.projectId); text(input.revision, "revision", true, 300);
  if (input.currentRevision !== undefined) text(input.currentRevision, "currentRevision", true, 300);
  if (input.maxDepth !== undefined && (!Number.isInteger(input.maxDepth) || (input.maxDepth as number) < 1 || (input.maxDepth as number) > 32)) throw new RoadmapError("maxDepth must be an integer between 1 and 32");
  for (const item of list(input.paths, "paths", 10000)) {
    const p = record(item, "path"); knownFields(p, ["path", "kind"]); validateModulePath(p.path);
    oneOf(p.kind, ["planned", "staged", "unstaged", "untracked"], "path.kind");
  }
  const classifications = new Map<string, string>();
  for (const item of list(input.changes, "changes")) {
    const c = record(item, "change");
    knownFields(c, c.kind === "internal" ? ["moduleId", "kind", "evidence"] : ["moduleId", "kind", "evidence", "contractId", "trigger"]);
    validateFeatureId(c.moduleId); oneOf(c.kind, ["internal", "contract"], "change.kind"); evidence(c.evidence);
    if (c.kind === "contract") { validateFeatureId(c.contractId); oneOf(c.trigger, ["shape", "behavior", "persistence", "unknown"], "change.trigger"); }
    if (classifications.has(c.moduleId) && classifications.get(c.moduleId) !== c.kind) throw new RoadmapError("internal and contract classifications conflict for the same module");
    classifications.set(c.moduleId, c.kind as string);
  }
}