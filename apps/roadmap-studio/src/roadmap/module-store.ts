import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { RoadmapError, knownFields, record, text, validateFeatureId } from "./model.ts";
import { validateModuleRecord, validateModuleChangeInput } from "./module-validation.ts";
import { analyzeModuleImpact } from "./module-impact.ts";
import type { ModuleRecord, ModuleChangeInput } from "./module-model.ts";

export function moduleRevision(value: unknown): string {
  return `"${createHash("sha256").update(JSON.stringify(value)).digest("hex")}"`;
}
type AnalysisSnapshot = {
  schemaVersion: 1; id: string; projectId: string; createdAt: string;
  declarationsRevision: string; input: ModuleChangeInput; modules: ModuleRecord[];
};
type Storage = { root: string; locked: <T>(operation: () => T) => T; writeJson: (path: string, value: unknown) => void; afterAnalysis?: (projectId: string, analysisId: string) => void };

// IO boundary: reuse the project's writer lock and atomic writes, not Feature lifecycle.
export function createModuleStore({ root, locked, writeJson, afterAnalysis }: Storage) {
  function directory(projectId: string, kind: "modules" | "module-analyses") {
    validateFeatureId(projectId); return join(root, kind, projectId);
  }
  function path(projectId: string, kind: "modules" | "module-analyses", id: string) {
    validateFeatureId(id); return join(directory(projectId, kind), `${id}.json`);
  }
  function readJson(file: string): unknown {
    try { return JSON.parse(readFileSync(file, "utf8")); }
    catch { throw new RoadmapError(`Cannot read module storage: ${file}`, 500, "storage_error"); }
  }
  function assertProject(value: {projectId: string}, projectId: string) {
    if (value.projectId !== projectId) throw new RoadmapError("Module project does not match selected project", 400, "project_mismatch");
  }
  function readModule(projectId: string, id: string): ModuleRecord {
    const file = path(projectId, "modules", id);
    if (!existsSync(file)) throw new RoadmapError(`Module not found: ${id}`, 404, "not_found");
    const value = readJson(file); validateModuleRecord(value); assertProject(value, projectId);
    if (value.id !== id) throw new RoadmapError("Stored module identity mismatch", 500, "storage_error");
    return value;
  }
  function all(projectId: string): ModuleRecord[] {
    const dir = directory(projectId, "modules");
    if (!existsSync(dir)) return [];
    return readdirSync(dir, {withFileTypes: true}).filter(e => e.isFile() && e.name.endsWith(".json"))
      .map(e => readModule(projectId, e.name.slice(0, -5))).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  }
  function list(projectId: string, includeArchived = false) {
    const modules = all(projectId);
    return {items: includeArchived ? modules : modules.filter(m => m.lifecycle === "active"), revision: moduleRevision(modules)};
  }
  function get(projectId: string, id: string) {
    const module = readModule(projectId, id); return {module, revision: moduleRevision(module)};
  }
  function create(projectId: string, value: unknown) {
    validateModuleRecord(value); assertProject(value, projectId);
    return locked(() => {
      const file = path(projectId, "modules", value.id);
      if (existsSync(file)) throw new RoadmapError(`Module already exists: ${value.id}`, 409, "duplicate_module");
      writeJson(file, value); return get(projectId, value.id);
    });
  }
  function replace(projectId: string, id: string, value: unknown, revision: string) {
    validateModuleRecord(value); assertProject(value, projectId);
    if (value.id !== id) throw new RoadmapError("Module id cannot change");
    text(revision, "revision", true, 300);
    return locked(() => {
      if (moduleRevision(readModule(projectId, id)) !== revision) throw new RoadmapError("Module changed; reload before updating", 412, "revision_conflict");
      writeJson(path(projectId, "modules", id), value); return get(projectId, id);
    });
  }
  function reportId(input: ModuleChangeInput, declarationsRevision: string) {
    return `analysis-${createHash("sha256").update(JSON.stringify({input, declarationsRevision})).digest("hex")}`;
  }
  function readSnapshot(projectId: string, id: string): AnalysisSnapshot {
    const file = path(projectId, "module-analyses", id);
    if (!existsSync(file)) throw new RoadmapError(`Module analysis not found: ${id}`, 404, "not_found");
    const value = record(readJson(file), "module analysis");
    knownFields(value, ["schemaVersion", "id", "projectId", "createdAt", "declarationsRevision", "input", "modules"]);
    if (value.schemaVersion !== 1 || value.id !== id || value.projectId !== projectId) throw new RoadmapError("Invalid stored module analysis identity", 500, "storage_error");
    text(value.createdAt, "createdAt", true);
    if (!Number.isFinite(Date.parse(value.createdAt as string))) throw new RoadmapError("Invalid analysis timestamp", 500, "storage_error");
    validateModuleChangeInput(value.input); assertProject(value.input, projectId);
    if (!Array.isArray(value.modules)) throw new RoadmapError("Invalid analysis modules", 500, "storage_error");
    const ids = new Set<string>();
    for (const module of value.modules) {
      validateModuleRecord(module); assertProject(module, projectId);
      if (ids.has(module.id)) throw new RoadmapError("Duplicate snapshot module", 500, "storage_error");
      ids.add(module.id);
    }
    if (moduleRevision(value.modules) !== value.declarationsRevision || reportId(value.input, value.declarationsRevision as string) !== id) throw new RoadmapError("Module analysis snapshot integrity mismatch", 500, "storage_error");
    return value as AnalysisSnapshot;
  }
  function getAnalysis(projectId: string, id: string, currentRevision?: string) {
    if (currentRevision !== undefined) text(currentRevision, "currentRevision", true, 300);
    const snapshot = readSnapshot(projectId, id);
    const declarationsFreshness = snapshot.declarationsRevision === moduleRevision(all(projectId)) ? "current" : "stale";
    const brief = analyzeModuleImpact(snapshot.modules, {...snapshot.input, ...(currentRevision === undefined ? {} : {currentRevision})});
    if (declarationsFreshness === "stale") {
      brief.freshness = "stale";
      brief.limitations.push("Module declarations changed since this report was captured; reanalyze. Historical declarations are retained, not silently replaced.");
    }
    brief.limitations.push("Snapshot identity and evidence are caller-supplied; current does not independently verify Git working-tree freshness. No commands or policy gates run.");
    return {...snapshot, declarationsFreshness, brief};
  }
  function analyze(projectId: string, input: unknown, expectedDeclarationsRevision?: string) {
    validateModuleChangeInput(input); assertProject(input, projectId);
    if (expectedDeclarationsRevision !== undefined) text(expectedDeclarationsRevision, "declarationsRevision", true, 300);
    const result = locked(() => {
      const modules = all(projectId), declarationsRevision = moduleRevision(modules);
      if (expectedDeclarationsRevision !== undefined && expectedDeclarationsRevision !== declarationsRevision) throw new RoadmapError("Module declarations changed; reload before analysis", 412, "revision_conflict");
      // Validate the full analysis before committing a snapshot. No commands run.
      analyzeModuleImpact(modules, input);
      const id = reportId(input, declarationsRevision), file = path(projectId, "module-analyses", id);
      if (!existsSync(file)) writeJson(file, {schemaVersion: 1, id, projectId, createdAt: new Date().toISOString(), declarationsRevision, input, modules});
      return getAnalysis(projectId, id);
    });
    // Routing has its own lock. A retry repairs partial delivery after persistence.
    afterAnalysis?.(projectId, result.id);
    return result;
  }
  function listAnalyses(projectId: string) {
    const dir = directory(projectId, "module-analyses");
    if (!existsSync(dir)) return [];
    return readdirSync(dir, {withFileTypes: true}).filter(e => e.isFile() && e.name.endsWith(".json")).map(e => {
      const snapshot = readSnapshot(projectId, e.name.slice(0, -5));
      return {id: snapshot.id, projectId, createdAt: snapshot.createdAt, revision: snapshot.input.revision, declarationsRevision: snapshot.declarationsRevision};
    }).sort((a,b) => a.id.localeCompare(b.id));
  }
  return {list, get, create, replace, analyze, getAnalysis, listAnalyses};
}