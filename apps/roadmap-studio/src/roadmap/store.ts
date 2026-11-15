import { moduleAttentionTargets, moduleAttention } from "./module-routing.ts";
import { assertCategory, validateCategories, type RoadmapCategory } from "./categories.ts";
import { createModuleStore } from "./module-store.ts";
import { assertIterationWritable, featureRelations, extractedFeature, localEvidence, localIterations, validateRelations } from "./relations.ts";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  ACTIVE_FEATURE_STATUSES, FEATURE_STATUSES, STAGE_STATUSES, ITERATION_PATCH_FIELDS, PATCH_FIELDS, RoadmapError,
  assertOneCurrentStage, assertStageStatus, assertIterationStatus, date, findFeature, knownFields, record, text,
  todayIsoDate, validateFeature, validateFeatureId, validateIteration, validateUpdate, validateContextId, validateThread, validateChangeset, validateProjectEvent, validateAttention, validateHandoff, validateFeatureHumanNote, validateRoadmapBusRequest,
  type RoadmapModuleRefs, type RoadmapDocument, type RoadmapFeature, type RoadmapStage, type RoadmapIteration, type RoadmapEvidence, type RoadmapEvidenceSummary, type RoadmapUpdate, type RoadmapThread, type RoadmapChangeset, type RoadmapProjectEvent, type RoadmapAttention, type RoadmapHandoff, type RoadmapFeatureHumanNote, type RoadmapBusRequest,
} from "./model.ts";
import { projectAttentions, projectIndex, renderRoadmapMarkdown } from "./projection.ts";
import { deriveAttentions } from "./impact.ts";
import { createReviewStore } from "./reviews.ts";

export function featureRevision(feature: RoadmapFeature): string {
  return `"${createHash("sha256").update(JSON.stringify(feature)).digest("hex")}"`;
}
export function contextRevision(value: unknown): string { return `"${createHash("sha256").update(JSON.stringify(value)).digest("hex")}"`; }

// Both the HTTP process and stdio MCP process share this filesystem lock.
// Single-feature commits are atomic; index/Markdown are recoverable projections.
export function createRoadmapStore(docsDirectory: string) {
  const docsRoot = resolve(docsDirectory);
  const root = join(docsRoot, "roadmap");
  const featuresRoot = join(root, "features");
  const indexPath = join(docsRoot, "roadmap.json");
  const markdownPath = join(docsRoot, "roadmap.md");
  const attentionsIndexPath = join(docsRoot, "roadmap-attentions.json");
  const lockPath = join(root, ".write-lock");
  const categoriesPath = join(root, "categories.json");
  const threadsRoot = join(root, "threads");
  const changesetsRoot = join(root, "changesets");
  const eventsRoot = join(root, "events");
  const attentionsRoot = join(root, "attentions");
  const handoffsRoot = join(root, "handoffs");
  const reviewStore = createReviewStore({ root });
  const moduleStore = createModuleStore({ root, locked, writeJson, afterAnalysis: routeModuleAnalysis });
  const busRoot = join(root, "bus");
  function atomicWrite(path: string, value: string) {
    mkdirSync(dirname(path), { recursive: true });
    const temp = `${path}.${randomUUID()}.tmp`;
    try { writeFileSync(temp, value, { encoding: "utf8", flag: "wx" }); renameSync(temp, path); }
    finally { if (existsSync(temp)) unlinkSync(temp); }
  }
  function writeJson(path: string, value: unknown) { atomicWrite(path, `${JSON.stringify(value, null, 2)}
`); }
  function locked<T>(operation: () => T): T {
    mkdirSync(root, { recursive: true });
    try { mkdirSync(lockPath); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new RoadmapError("Roadmap writer is busy. Retry; after a crashed writer, remove docs/roadmap/.write-lock only when all writers are stopped.", 409, "writer_busy");
      throw error;
    }
    try { return operation(); } finally { rmdirSync(lockPath); }
  }
  function contextPath(rootPath: string, id: string, extension = ".json") { validateContextId(id); return join(rootPath, `${id}${extension}`); }
  function readJsonFile<T>(path: string, validator: (value: unknown) => asserts value is T): T {
    const value: unknown = JSON.parse(readFileSync(path, "utf8")); validator(value); return value;
  }
  function readContextDirectory<T>(rootPath: string, validator: (value: unknown) => asserts value is T): T[] {
    if (!existsSync(rootPath)) return [];
    return readdirSync(rootPath, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".json")).map((entry) => readJsonFile(join(rootPath, entry.name), validator));
  }
  function writeContext(rootPath: string, id: string, value: unknown) { writeJson(contextPath(rootPath, id), value); }
  function featureNotesRoot(id: string) { validateFeatureId(id); return join(featuresRoot, id, "notes"); }
  function readFeatureNotes(id: string): RoadmapFeatureHumanNote[] { return readContextDirectory(featureNotesRoot(id), validateFeatureHumanNote).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  function readBus(): RoadmapBusRequest[] { return readContextDirectory(busRoot, validateRoadmapBusRequest).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  function busPath(id: string) { return contextPath(busRoot, id); }
  function assertAvailable(rootPath: string, id: string) { if (existsSync(contextPath(rootPath, id))) throw new RoadmapError(`context already exists: ${id}`, 409, "duplicate_context"); }
  function featurePath(id: string) { validateFeatureId(id); return join(featuresRoot, id, "feature.json"); }
  function notePath(id: string) { validateFeatureId(id); return join(featuresRoot, id, "note.md"); }
  function read(): RoadmapDocument {
    const features: RoadmapFeature[] = [];
    if (existsSync(featuresRoot)) {
      for (const entry of readdirSync(featuresRoot, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const path = join(featuresRoot, entry.name, "feature.json");
        if (!existsSync(path)) continue; // assets-only or interrupted registration directory
        try {
          validateFeatureId(entry.name);
          const feature: unknown = JSON.parse(readFileSync(path, "utf8"));
          validateFeature(feature);
          if (feature.id !== entry.name) throw new Error("feature id does not match its directory");
          features.push(feature);
        } catch (error) { throw new RoadmapError(`Invalid feature file ${entry.name}: ${error instanceof Error ? error.message : "read failed"}`, 500, "invalid_storage"); }
      }
    }
    features.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || a.id.localeCompare(b.id));
    return { version: 1, updatedAt: features.reduce((latest, feature) => feature.updatedAt && feature.updatedAt > latest ? feature.updatedAt : latest, "1970-01-01"),
      statusOrder: [...FEATURE_STATUSES], stageStatusOrder: [...STAGE_STATUSES], categories: listCategories().items, features };
  }
  function listCategories() {
    const value = existsSync(categoriesPath) ? record(JSON.parse(readFileSync(categoriesPath, "utf8")), "categories") : { schemaVersion: 1, items: [] };
    knownFields(value, ["schemaVersion", "items"]);
    if (value.schemaVersion !== 1) throw new RoadmapError("Unsupported category schema", 500, "invalid_storage");
    validateCategories(value.items);
    return { items: value.items, revision: contextRevision(value) };
  }
  function requireRevision(actual: string, expected: unknown) {
    if (typeof expected !== "string" || !expected) throw new RoadmapError("An exact revision is required", 428, "revision_required");
    if (actual !== expected) throw new RoadmapError("Data changed since it was read. Reload before saving.", 412, "revision_conflict");
  }
  // All input and revisions are checked before writes. Each canonical file is
  // atomic; as elsewhere in this store, a process crash can interrupt a batch.
  function saveCategoryMemberships(features: RoadmapFeature[], document: RoadmapDocument) {
    let latest = document.features.reduce((time, item) => Math.max(time, item.modifiedAt ? Date.parse(item.modifiedAt) : 0), Date.now() - 1);
    for (const feature of features) {
      feature.updatedAt = todayIsoDate();
      feature.modifiedAt = new Date(++latest).toISOString();
      writeJson(featurePath(feature.id), feature);
    }
  }
  function rebuildCategoryProjection() {
    try { rebuildUnlocked(); }
    catch (error) { throw new RoadmapError(`Categories saved, but projection generation failed. Run bun run roadmap:reindex. ${error instanceof Error ? error.message : ""}`, 500, "projection_failed"); }
  }
  function replaceCategories(value: unknown, expectedRevision?: string) {
    const input = record(value); knownFields(input, ["items"]); validateCategories(input.items);
    const items: RoadmapCategory[] = input.items;
    return locked(() => {
      requireRevision(listCategories().revision, expectedRevision);
      const document = read();
      const removed = document.features.filter(feature => feature.categoryId != null && !items.some(item => item.id === feature.categoryId));
      // Clear membership first so interruption never introduces dangling IDs.
      saveCategoryMemberships(removed.map(feature => ({ ...feature, categoryId: null })), document);
      writeJson(categoriesPath, { schemaVersion: 1, items });
      rebuildCategoryProjection();
      return listCategories();
    });
  }
  function assignCategories(value: unknown) {
    const input = record(value); knownFields(input, ["assignments"]);
    if (!Array.isArray(input.assignments) || !input.assignments.length || input.assignments.length > 500) throw new RoadmapError("assignments must contain 1-500 items");
    const assignments = input.assignments;
    return locked(() => {
      const document = read(), ids = new Set<string>();
      const features = assignments.map((value: unknown) => {
        const item = record(value, "assignment"); knownFields(item, ["featureId", "categoryId", "revision"]);
        validateFeatureId(item.featureId);
        if (ids.has(item.featureId)) throw new RoadmapError("Duplicate Feature assignment");
        ids.add(item.featureId);
        const feature = findFeature(document, item.featureId);
        requireRevision(featureRevision(feature), item.revision);
        if (item.categoryId !== null) validateFeatureId(item.categoryId);
        assertCategory(item.categoryId as string | null, document.categories ?? []);
        const next = { ...feature, categoryId: item.categoryId as string | null };
        validateFeature(next);
        return next;
      });
      saveCategoryMemberships(features, document);
      rebuildCategoryProjection();
      return features;
    });
  }
  function rebuildUnlocked() {
    const data = read();
    const attentions = projectAttentions(readAttentions());
    writeJson(indexPath, projectIndex(data));
    writeJson(attentionsIndexPath, attentions);
    atomicWrite(markdownPath, renderRoadmapMarkdown(data, attentions));
    return data;
  }
  function commit(feature: RoadmapFeature) {
    // Called under the shared writer lock. Persisted project timestamps keep rapid
    // writes ordered across features/processes, even within one clock millisecond.
    const latest = read().features.reduce((time, item) => Math.max(time, item.modifiedAt ? Date.parse(item.modifiedAt) : 0), 0);
    feature.modifiedAt = new Date(Math.max(Date.now(), latest + 1)).toISOString();
    feature.updatedAt = todayIsoDate();
    validateFeature(feature); assertModuleRefs(feature.moduleRefs); assertCategory(feature.categoryId, listCategories().items);
    validateRelations(feature, read().features);
    writeJson(featurePath(feature.id), feature);
    try { rebuildUnlocked(); }
    catch (error) { throw new RoadmapError(`Feature saved, but projection generation failed. Run bun run roadmap:reindex. ${error instanceof Error ? error.message : ""}`, 500, "projection_failed"); }
    return feature;
  }
  function invalidateEvidence(feature: RoadmapFeature, predicate: (evidence: RoadmapEvidence) => boolean, reason: string, invalidatedAt = new Date().toISOString()) {
    const invalidate = (items: RoadmapEvidence[] | undefined) => {
      for (const evidence of items ?? []) {
        if (!predicate(evidence) || evidence.status === "stale" || (evidence.iterationId && extractedFeature(read().features, feature.id, evidence.iterationId))) continue;
        evidence.status = "stale";
        evidence.staleReason = reason;
        evidence.invalidatedAt = invalidatedAt;
      }
    };
    invalidate(feature.evidence);
    for (const iteration of localIterations(feature, read().features)) invalidate(iteration.evidence);
  }
  function evidenceSummary(feature: RoadmapFeature) {
    const criteria = [...(feature.acceptanceCriteria ?? []), ...localIterations(feature, read().features).flatMap(iteration => iteration.acceptanceCriteria)].map((item, index) => typeof item === "string" ? { id: `criterion-${index + 1}`, statement: item, status: "pending" } : item);
    const evidence = localEvidence(feature, read().features);
    const counts = evidence.reduce((result, item) => { result[item.status] = (result[item.status] ?? 0) + 1; return result; }, {} as Record<string, number>);
    const evidenceIds = new Set(evidence.filter(item => item.status === "passed").map(item => item.id));
    const uncoveredCriteria = criteria.filter(item => !("evidenceIds" in item && item.evidenceIds?.some((id: string) => evidenceIds.has(id)))).map(item => item.id);
    return { verified: counts.passed ?? 0, failed: counts.failed ?? 0, stale: counts.stale ?? 0, informational: counts.informational ?? 0, total: evidence.length, uncoveredCriteria };
  }
  function assertAcceptancePolicy(feature: RoadmapFeature, boundary: "handoff" | "completion") {
    const policy = feature.acceptancePolicy ?? "optional";
    if ((boundary === "handoff" && policy !== "handoff-required" && policy !== "completion-required") || (boundary === "completion" && policy !== "completion-required")) return;
    const criteria = [...(feature.acceptanceCriteria ?? []), ...localIterations(feature, read().features).flatMap(iteration => iteration.acceptanceCriteria)];
    const evidence = localEvidence(feature, read().features);
    const passed = new Set(evidence.filter(item => item.status === "passed").map(item => item.id));
    const invalid = criteria.filter((item) => typeof item === "string" || !(item.evidenceIds ?? []).some(id => passed.has(id)));
    if (invalid.length) throw new RoadmapError(`${boundary} requires passed evidence for every structured acceptance criterion; uncovered: ${invalid.map(item => typeof item === "string" ? item : item.id).join(", ")}`, 422, "acceptance_evidence_required");
  }
  function mutation(id: string, change: (feature: RoadmapFeature) => void, expectedRevision?: string) {
    return locked(() => {
      const feature = findFeature(read(), id);
      const previousStatus = feature.status;
      if (expectedRevision !== undefined && expectedRevision !== "*" && expectedRevision !== featureRevision(feature)) throw new RoadmapError("Feature changed since it was read. Reload before saving.", 412, "revision_conflict");
      const extracted = (feature.iterations ?? []).filter(item => extractedFeature(read().features, id, item.id));
      const snapshot = (item: RoadmapIteration) => JSON.stringify({ iteration: (feature.iterations ?? []).find(next => next.id === item.id), evidence: (feature.evidence ?? []).filter(record => record.iterationId === item.id) });
      const snapshots = extracted.map(snapshot);
      change(feature);
      extracted.forEach((item, index) => { if (snapshot(item) !== snapshots[index]) assertIterationWritable(read().features, id, item.id); });
      if (previousStatus !== "shipped" && feature.status === "shipped") assertAcceptancePolicy(feature, "completion"); return commit(feature);
    });
  }
  function list(options: { status?: string; includeArchived?: boolean } = {}) {
    if (options.status && options.status !== "active" && !FEATURE_STATUSES.includes(options.status)) throw new RoadmapError(`invalid feature status: ${options.status}`);
    return read().features.filter(feature => (options.includeArchived || !feature.archivedAt) &&
      (!options.status || (options.status === "active" ? ACTIVE_FEATURE_STATUSES.includes(feature.status) : feature.status === options.status)));
  }
  function create(value: unknown) { return locked(() => createUnlocked(value)); }
  function createUnlocked(value: unknown) {
    const input = record(value); knownFields(input, ["id", "origin", ...PATCH_FIELDS]);
    validateFeatureId(input.id);
    const id = input.id;
    text(input.title, "title", true, 180); text(input.summary, "summary", true, 600);
    const feature: RoadmapFeature = {
      ...input, id, title: input.title as string, status: text(input.status, "status", true), summary: input.summary as string,
      phase: input.phase === undefined ? "Unphased" : input.phase as string,
      progress: input.progress === undefined ? 0 : input.progress as number,
      priority: input.priority === undefined ? "normal" : input.priority as RoadmapFeature["priority"],
      acceptancePolicy: input.acceptancePolicy === undefined ? "optional" : input.acceptancePolicy as RoadmapFeature["acceptancePolicy"],
      currentStage: input.currentStage === undefined ? "Not started" : input.currentStage as string,
      scope: input.scope === undefined ? [] : input.scope as string[], outOfScope: input.outOfScope === undefined ? [] : input.outOfScope as string[],
      nextActions: input.nextActions === undefined ? [] : input.nextActions as string[], stages: input.stages === undefined ? [] : input.stages as RoadmapStage[],
      links: input.links === undefined ? [] : input.links as RoadmapFeature["links"], images: input.images === undefined ? [] : input.images as RoadmapFeature["images"], updates: [],
      notePath: `./roadmap/features/${id}/note.md`, updatedAt: todayIsoDate(),
    };
    validateFeature(feature); assertModuleRefs(feature.moduleRefs); assertCategory(feature.categoryId, listCategories().items); assertOneCurrentStage(feature.stages ?? []); if (feature.status === "shipped") assertAcceptancePolicy(feature, "completion");
    validateRelations(feature, read().features);
    {
      if (existsSync(featurePath(id))) throw new RoadmapError(`feature already exists: ${id}`, 409, "duplicate_feature");
      const template = `# ${feature.title}

## Context

${feature.summary}

## Decisions

## Verification
`;
      if (!existsSync(notePath(id))) atomicWrite(notePath(id), template);
      return commit(feature);
    }
  }
  function listFeatureNotes(featureId: string) { findFeature(read(), featureId); return readFeatureNotes(featureId); }
  function createFeatureNote(featureId: string, value: unknown) {
    findFeature(read(), featureId); const input = record(value, "feature note");
    knownFields(input, ["id", "body", "authorType", "author", "status", "createdAt", "updatedAt"]);
    const now = todayIsoDate(); const note = { ...input, schemaVersion: 1, id: input.id ?? `note-${Date.now()}-${randomUUID().slice(0, 8)}`, featureId, body: input.body, status: input.status ?? "open", authorType: input.authorType ?? "human", createdAt: input.createdAt ?? now, updatedAt: now } as RoadmapFeatureHumanNote;
    validateFeatureHumanNote(note); return locked(() => { const dir = featureNotesRoot(featureId); assertAvailable(dir, note.id); writeContext(dir, note.id, note); commit(findFeature(read(), featureId)); return note; });
  }
  function updateFeatureNote(featureId: string, noteId: string, patch: unknown, expectedRevision?: string) {
    findFeature(read(), featureId); return locked(() => { const current = readFeatureNotes(featureId).find(item => item.id === noteId); if (!current) throw new RoadmapError(`feature note not found: ${noteId}`, 404, "not_found"); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Feature note changed since it was read. Reload before saving.", 412, "revision_conflict"); const input = record(patch, "feature note patch"); knownFields(input, ["body", "status", "author", "authorType"]); const next = { ...current, ...input, updatedAt: todayIsoDate() }; validateFeatureHumanNote(next); writeContext(featureNotesRoot(featureId), noteId, next); commit(findFeature(read(), featureId)); return next; });
  }
  function deleteFeatureNote(featureId: string, noteId: string, expectedRevision?: string) {
    findFeature(read(), featureId); return locked(() => { const current = readFeatureNotes(featureId).find(item => item.id === noteId); if (!current) throw new RoadmapError(`feature note not found: ${noteId}`, 404, "not_found"); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Feature note changed since it was read. Reload before deleting.", 412, "revision_conflict"); unlinkSync(contextPath(featureNotesRoot(featureId), noteId)); commit(findFeature(read(), featureId)); return current; });
  }
  function listBus(options: { targetFeatureId?: string; sourceFeatureId?: string } = {}) { if (options.targetFeatureId && options.targetFeatureId !== "__project__") findFeature(read(), options.targetFeatureId); if (options.sourceFeatureId) findFeature(read(), options.sourceFeatureId); return readBus().filter(item => (!options.targetFeatureId || item.targetFeatureId === options.targetFeatureId) && (!options.sourceFeatureId || item.sourceFeatureId === options.sourceFeatureId)); }
  function getBus(id: string) { const item = readBus().find(entry => entry.id === id); if (!item) throw new RoadmapError(`bus request not found: ${id}`, 404, "not_found"); return item; }
  function readBusFeed(options: { since?: string; targetFeatureId?: string; sourceFeatureId?: string; limit?: number } = {}) {
    const items = listBus({ targetFeatureId: options.targetFeatureId, sourceFeatureId: options.sourceFeatureId });
    const revision = contextRevision(items);
    const active = items.filter(item => !["completed", "declined"].includes(item.status));
    const changed = !options.since || options.since !== revision;
    const limit = Math.max(1, Math.min(100, options.limit ?? 50));
    return { revision, changed, checkedAt: new Date().toISOString(), totalActive: active.length, requests: (changed ? active : []).slice(0, limit) };
  }
  function readAgentBusSummary(options: { featureId?: string; limit?: number } = {}) {
    if (options.featureId) findFeature(read(), options.featureId);
    const feed = readBusFeed({ targetFeatureId: options.featureId, limit: options.limit });
    const all = listBus({ targetFeatureId: options.featureId });
    const counts = Object.fromEntries(["open", "acknowledged", "in-progress", "blocked", "completed", "declined"].map(status => [status, all.filter(item => item.status === status).length]));
    return { revision: feed.revision, checkedAt: feed.checkedAt, featureId: options.featureId, activeCount: feed.totalActive, counts, requests: feed.requests };
  }
  function createBus(value: unknown) { const input = record(value, "bus request"); knownFields(input, ["id", "sourceFeatureId", "targetFeatureId", "threadId", "iterationId", "title", "body", "priority", "status", "authorType", "author", "createdAt", "updatedAt", "resolutionNote"]); const now = todayIsoDate(); const item = { ...input, schemaVersion: 1, id: input.id ?? `bus-${Date.now()}-${randomUUID().slice(0, 8)}`, status: input.status ?? "open", priority: input.priority ?? "normal", authorType: input.authorType ?? "human", createdAt: input.createdAt ?? now, updatedAt: now } as RoadmapBusRequest; validateRoadmapBusRequest(item); if (item.targetFeatureId !== "__project__") findFeature(read(), item.targetFeatureId); if (item.sourceFeatureId) findFeature(read(), item.sourceFeatureId); return locked(() => { assertAvailable(busRoot, item.id); writeContext(busRoot, item.id, item); return item; }); }
  function updateBus(id: string, patch: unknown, expectedRevision?: string) { return locked(() => { const current = getBus(id); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Bus request changed since it was read. Reload before saving.", 412, "revision_conflict"); const input = record(patch, "bus request patch"); knownFields(input, ["sourceFeatureId", "targetFeatureId", "threadId", "iterationId", "title", "body", "priority", "status", "authorType", "author", "resolutionNote"]); const next = { ...current, ...input, updatedAt: todayIsoDate() }; validateRoadmapBusRequest(next); if (next.targetFeatureId !== "__project__") findFeature(read(), next.targetFeatureId); if (next.sourceFeatureId) findFeature(read(), next.sourceFeatureId); writeContext(busRoot, id, next); return next; }); }
  function deleteBus(id: string, expectedRevision?: string) { return locked(() => { const current = getBus(id); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Bus request changed since it was read. Reload before deleting.", 412, "revision_conflict"); unlinkSync(busPath(id)); return current; }); }
  function patch(id: string, value: unknown, revision?: string) {
    const input = record(value); knownFields(input, PATCH_FIELDS);
    return mutation(id, feature => {
      const verificationFields = ["progress", "currentStage", "stages", "iterations", "acceptanceCriteria", "scope", "outOfScope"];
      if (verificationFields.some(key => key in input)) invalidateEvidence(feature, () => true, `Feature ${id} changed in a verification-relevant field; re-run verification.`);
      Object.assign(feature, input);
      if (input.summary !== undefined) text(input.summary, "summary", true, 600);
      if (input.stages !== undefined) { validateFeature(feature); assertOneCurrentStage(feature.stages ?? []); }
    }, revision);
  }
  function appendUpdate(id: string, value: unknown, revision?: string) {
    const input = record(value); knownFields(input, ["date", "kind", "text"]);
    const update = { ...input, date: input.date === undefined ? todayIsoDate() : input.date,
      kind: input.kind === undefined ? "update" : input.kind };
    validateUpdate(update);
    return mutation(id, feature => {
      feature.updates = [...(feature.updates ?? []), update as RoadmapUpdate];
      // Historical backfills do not move the last-worked clock backwards.
      feature.lastWorkedAt = feature.lastWorkedAt && feature.lastWorkedAt > update.date ? feature.lastWorkedAt : update.date;
    }, revision);
  }
  function listIterations(featureId: string): RoadmapIteration[] {
    return [...(findFeature(read(), featureId).iterations ?? [])];
  }
  function getIteration(featureId: string, iterationId: string): RoadmapIteration {
    validateContextId(iterationId, "iterationId");
    const iteration = listIterations(featureId).find(item => item.id === iterationId);
    if (!iteration) throw new RoadmapError(`iteration not found: ${iterationId}`, 404, "not_found");
    return iteration;
  }
  function createIteration(featureId: string, value: unknown, revision?: string): RoadmapIteration {
    const input = record(value, "iteration");
    knownFields(input, ["id", ...ITERATION_PATCH_FIELDS, "createdAt", "updatedAt"]);
    validateContextId(input.id, "iteration.id");
    if (getKind(featureId) === "program") throw new RoadmapError("Programs organize features; create an iteration on a feature");
    const now = todayIsoDate();
    const iteration = {
      id: input.id,
      title: text(input.title, "iteration.title", true, 180),
      status: text(input.status === undefined ? "planned" : input.status, "iteration.status", true),
      progress: input.progress === undefined ? 0 : input.progress,
      goal: text(input.goal, "iteration.goal", true, 2000),
      acceptanceCriteria: input.acceptanceCriteria === undefined ? [] : input.acceptanceCriteria,
      ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
      createdAt: input.createdAt === undefined ? now : input.createdAt,
      updatedAt: input.updatedAt === undefined ? now : input.updatedAt,
    } as RoadmapIteration;
    validateIteration(iteration);
    return mutation(featureId, feature => {
      const iterations = feature.iterations ?? [];
      if (iterations.some(item => item.id === iteration.id)) throw new RoadmapError(`iteration already exists: ${iteration.id}`, 409, "duplicate_iteration");
      iterations.push(iteration);
      feature.iterations = iterations;
    }, revision).iterations!.find(item => item.id === iteration.id)!;
  }
  function updateIteration(featureId: string, iterationId: string, value: unknown, revision?: string): RoadmapIteration {
    validateContextId(iterationId, "iterationId");
    const input = record(value, "iteration patch");
    knownFields(input, ITERATION_PATCH_FIELDS);
    return mutation(featureId, feature => {
      assertIterationWritable(read().features, featureId, iterationId);
      const iteration = (feature.iterations ?? []).find(item => item.id === iterationId);
      if (!iteration) throw new RoadmapError(`iteration not found: ${iterationId}`, 404, "not_found");
      if (["status", "progress", "goal", "acceptanceCriteria"].some(key => key in input)) invalidateEvidence(feature, evidence => evidence.iterationId === iterationId, `Iteration ${iterationId} changed; re-run its verification.`);
      Object.assign(iteration, input, { updatedAt: todayIsoDate() });
      validateIteration(iteration);
    }, revision).iterations!.find(item => item.id === iterationId)!;
  }

  function getKind(id: string) { return findFeature(read(), id).kind ?? "feature"; }
  function extractIteration(featureId: string, iterationId: string, value: unknown, revision?: string) {
    return locked(() => {
      const source = findFeature(read(), featureId);
      if (revision && revision !== "*" && revision !== featureRevision(source)) throw new RoadmapError("Feature changed since it was read. Reload before saving.", 412, "revision_conflict");
      if (source.archivedAt) throw new RoadmapError("Restore the source feature before extracting an iteration");
      assertIterationWritable(read().features, featureId, iterationId);
      const iteration = getIteration(featureId, iterationId);
      const input = record(value, "iteration extraction"); knownFields(input, ["id", "title", "summary", "programId"]);
      const criteria = iteration.acceptanceCriteria.map(item => typeof item === "string" ? item : { id: item.id, statement: item.statement, status: "pending" });
      return createUnlocked({ id: input.id, title: input.title ?? iteration.title, summary: input.summary ?? iteration.goal.slice(0, 600),
        kind: "feature", status: "planned", progress: 0, programId: input.programId === undefined ? source.programId : input.programId,
        origin: { featureId, iterationId }, acceptancePolicy: source.acceptancePolicy ?? "optional", acceptanceCriteria: criteria,
        currentStage: "Extracted; scope and verification need review", scope: [iteration.goal],
        links: [{ label: "Source feature history", href: `./roadmap/features/${featureId}/note.md` }],
        resumePoint: `Extracted from ${featureId} / ${iterationId}. Read the source goal, decisions and historical evidence before continuing. Historical evidence is not new verification; review scope and rerun acceptance checks.`,
        nextActions: ["Review the extracted scope and acceptance criteria", "Continue work here; the source iteration is retained as read-only history"] });
    });
  }

  const EVIDENCE_FIELDS = ["id", "kind", "status", "summary", "command", "src", "capturedAt", "revision", "featureId", "iterationId", "threadId", "changesetId", "environment", "limitations", "staleReason", "invalidatedAt"];
  function evidenceCollection(feature: RoadmapFeature, iterationId?: string): RoadmapEvidence[] {
    if (!iterationId) return feature.evidence ?? [];
    const iteration = (feature.iterations ?? []).find(item => item.id === iterationId);
    if (!iteration) throw new RoadmapError(`iteration not found: ${iterationId}`, 404, "not_found");
    return iteration.evidence ?? [];
  }
  function listEvidence(featureId: string, iterationId?: string): RoadmapEvidence[] {
    return [...evidenceCollection(findFeature(read(), featureId), iterationId)];
  }
  function getEvidence(featureId: string, evidenceId: string, iterationId?: string): RoadmapEvidence {
    validateContextId(evidenceId, "evidenceId");
    const evidence = listEvidence(featureId, iterationId).find(item => item.id === evidenceId);
    if (!evidence) throw new RoadmapError(`evidence not found: ${evidenceId}`, 404, "not_found");
    return evidence;
  }
  function createEvidence(featureId: string, value: unknown, iterationId?: string, revision?: string): RoadmapEvidence {
    const input = record(value, "evidence");
    knownFields(input, EVIDENCE_FIELDS.filter(field => field !== "featureId" && field !== "iterationId"));
    const evidence = { ...input, id: input.id ?? `evidence-${Date.now()}-${randomUUID().slice(0, 8)}`, featureId, ...(iterationId ? { iterationId } : {}), capturedAt: input.capturedAt ?? new Date().toISOString() } as RoadmapEvidence;
    validateContextId(evidence.id, "evidence.id");
    if (!evidence.kind || !evidence.status || !evidence.summary) throw new RoadmapError("evidence.kind, status, and summary are required", 400, "invalid_evidence");
    mutation(featureId, feature => {
      if (iterationId) assertIterationWritable(read().features, featureId, iterationId);
      const collection = evidenceCollection(feature, iterationId);
      if (collection.some(item => item.id === evidence.id)) throw new RoadmapError(`evidence already exists: ${evidence.id}`, 409, "duplicate_evidence");
      collection.push(evidence);
      if (iterationId) (feature.iterations ?? []).find(item => item.id === iterationId)!.evidence = collection;
      else feature.evidence = collection;
      validateFeature(feature);
    }, revision);
    return getEvidence(featureId, evidence.id, iterationId);
  }
  function updateEvidence(featureId: string, evidenceId: string, patch: unknown, iterationId?: string, revision?: string): RoadmapEvidence {
    validateContextId(evidenceId, "evidenceId");
    const input = record(patch, "evidence patch");
    knownFields(input, EVIDENCE_FIELDS.filter(field => !["id", "featureId", "iterationId"].includes(field)));
    mutation(featureId, feature => {
      if (iterationId) assertIterationWritable(read().features, featureId, iterationId);
      const evidence = evidenceCollection(feature, iterationId).find(item => item.id === evidenceId);
      if (!evidence) throw new RoadmapError(`evidence not found: ${evidenceId}`, 404, "not_found");
      Object.assign(evidence, input);
      if (input.status !== undefined && input.status !== "stale") {
        delete evidence.staleReason;
        delete evidence.invalidatedAt;
      }
      validateFeature(feature);
    }, revision);
    return getEvidence(featureId, evidenceId, iterationId);
  }
  function deleteEvidence(featureId: string, evidenceId: string, iterationId?: string, revision?: string): RoadmapEvidence {
    validateContextId(evidenceId, "evidenceId");
    let removed: RoadmapEvidence | undefined;
    mutation(featureId, feature => {
      if (iterationId) assertIterationWritable(read().features, featureId, iterationId);
      const collection = evidenceCollection(feature, iterationId);
      const index = collection.findIndex(item => item.id === evidenceId);
      if (index < 0) throw new RoadmapError(`evidence not found: ${evidenceId}`, 404, "not_found");
      removed = collection.splice(index, 1)[0];
      if (iterationId) (feature.iterations ?? []).find(item => item.id === iterationId)!.evidence = collection;
      else feature.evidence = collection;
      validateFeature(feature);
    }, revision);
    return removed!;
  }

  function setStage(id: string, stageId: string, value: unknown, revision?: string) {
    validateFeatureId(stageId);
    const input = record(value); knownFields(input, ["title", "status", "updatedAt"]);
    const status = text(input.status, "status", true); assertStageStatus(status);
    const updatedAt = input.updatedAt === undefined ? todayIsoDate() : date(input.updatedAt, "updatedAt");
    if (input.title !== undefined) text(input.title, "title", true);
    return mutation(id, feature => {
      invalidateEvidence(feature, evidence => !evidence.iterationId, `Feature stage ${stageId} changed; re-run feature-level verification.`);
      const stages = feature.stages ?? [];
      let stage = stages.find(stage => stage.id === stageId);
      if (!stage) { stage = { id: stageId, title: text(input.title, "title", true), status }; stages.push(stage); }
      if (input.title !== undefined) stage.title = input.title as string;
      stage.status = status; stage.updatedAt = updatedAt;
      if (status === "now") {
        // Selecting a current stage queues previous ones; it does not claim completion.
        for (const other of stages) if (other.id !== stageId && other.status === "now") { other.status = "next"; other.updatedAt = updatedAt; }
      }
      feature.stages = stages;
      const current = stages.find(stage => stage.status === "now");
      feature.currentStage = current?.title ?? "No current stage";
      feature.lastWorkedAt = feature.lastWorkedAt && feature.lastWorkedAt > updatedAt ? feature.lastWorkedAt : updatedAt;
    }, revision);
  }
  function readThreads() { return readContextDirectory<RoadmapThread>(threadsRoot, validateThread); }
  function readChangesets() { return readContextDirectory<RoadmapChangeset>(changesetsRoot, validateChangeset); }
  function readEvents() { return readContextDirectory<RoadmapProjectEvent>(eventsRoot, validateProjectEvent).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  function readAttentions() { return readContextDirectory<RoadmapAttention>(attentionsRoot, validateAttention); }
  function readHandoffs() { return readContextDirectory<RoadmapHandoff>(handoffsRoot, validateHandoff); }
  function createThread(value: unknown) {
    const input = record(value, "thread"); knownFields(input, ["schemaVersion", "id", "status", "primaryFocus", "relatedFeatures", "scope", "createdAt", "updatedAt", "moduleRefs"]);
    const now = todayIsoDate(); const thread = { ...input, schemaVersion: 1, status: input.status ?? "active", scope: input.scope, createdAt: input.createdAt ?? now, updatedAt: input.updatedAt ?? now } as RoadmapThread;
    validateThread(thread); assertModuleRefs(thread.moduleRefs); if (thread.primaryFocus?.featureId) findFeature(read(), thread.primaryFocus.featureId); return locked(() => { assertAvailable(threadsRoot, thread.id); writeContext(threadsRoot, thread.id, thread); return thread; });
  }
  function updateThread(id: string, patch: unknown, expectedRevision?: string) {
    return locked(() => { const current = readThreads().find((item) => item.id === id); if (!current) throw new RoadmapError(`thread not found: ${id}`, 404, "not_found"); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Thread changed since it was read. Reload before saving.", 412, "revision_conflict"); const input = record(patch, "patch"); knownFields(input, ["status", "primaryFocus", "relatedFeatures", "scope", "moduleRefs"]); const next = { ...current, ...input, updatedAt: todayIsoDate() }; validateThread(next); assertModuleRefs(next.moduleRefs); if (next.primaryFocus?.featureId) findFeature(read(), next.primaryFocus.featureId); writeContext(threadsRoot, id, next); return next; });
  }
  function createChangeset(value: unknown) {
    const input = record(value, "changeset"); const now = todayIsoDate(); const changeset = { ...input, schemaVersion: 1, status: input.status ?? "draft", createdAt: input.createdAt ?? now } as RoadmapChangeset;
    validateChangeset(changeset); assertModuleRefs(changeset.moduleRefs); if (!readThreads().some((item) => item.id === changeset.threadId)) throw new RoadmapError(`thread not found: ${changeset.threadId}`, 404, "not_found"); if (changeset.source?.featureId) findFeature(read(), changeset.source.featureId);
    return locked(() => { assertAvailable(changesetsRoot, changeset.id); writeContext(changesetsRoot, changeset.id, changeset); if (changeset.status === "verified" && changeset.source?.featureId) { const feature = findFeature(read(), changeset.source.featureId); invalidateEvidence(feature, evidence => !changeset.source?.iterationId || evidence.iterationId === changeset.source.iterationId, `Changeset ${changeset.id} was verified; re-run evidence against the new implementation.`); commit(feature); } const event: RoadmapProjectEvent = { schemaVersion: 1, eventId: `event-${changeset.id}`, type: "feature.changeset.created", source: { threadId: changeset.threadId, changesetId: changeset.id, ...changeset.source }, scope: { changedPaths: changeset.scope.changedPaths, changedContracts: changeset.scope.changedContracts }, summary: changeset.summary, impactPolicy: "review-dependent-features", createdAt: now }; const result = recordProjectEventUnlocked(event); rebuildUnlocked(); return { changeset, event: result.event, attentions: result.attentions }; });
  }
  function recordProjectEventUnlocked(event: RoadmapProjectEvent) {
    validateProjectEvent(event); assertAvailable(eventsRoot, event.eventId); writeContext(eventsRoot, event.eventId, event); const attentions = deriveAttentions(event, read().features, event.createdAt, readAttentions()); for (const attention of attentions) writeContext(attentionsRoot, attention.attentionId, attention); return { event, attentions };
  }
  function recordProjectEvent(value: unknown) { const event = value as RoadmapProjectEvent; validateProjectEvent(event); return locked(() => { const result = recordProjectEventUnlocked(event); rebuildUnlocked(); return result; }); }
  function listEvents() { return readEvents(); }
  function listAttentions(options: { featureId?: string; status?: string } = {}) { return readAttentions().filter((item) => (!options.featureId || item.targetFeatureId === options.featureId) && (!options.status || item.status === options.status)); }
  function updateAttention(id: string, status: RoadmapAttention["status"], expectedRevision?: string) {
    return locked(() => { const current = readAttentions().find((item) => item.attentionId === id); if (!current) throw new RoadmapError(`attention not found: ${id}`, 404, "not_found"); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Attention changed since it was read. Reload before saving.", 412, "revision_conflict"); const next = { ...current, status, updatedAt: todayIsoDate() }; validateAttention(next); writeContext(attentionsRoot, id, next); rebuildUnlocked(); return next; });
  }
  function assertModuleRefs(refs?: RoadmapModuleRefs) {
    if (!refs) return;
    for (const id of refs.moduleIds) moduleStore.get(refs.projectId, id);
    for (const id of refs.analysisIds) moduleStore.getAnalysis(refs.projectId, id);
  }
  function routeModuleAnalysis(projectId: string, analysisId: string) {
    return locked(() => {
      const report = moduleStore.getAnalysis(projectId, analysisId);
      const targets = report.brief.findings.length ? moduleAttentionTargets(projectId, analysisId, report.brief, read().features, readThreads(), readChangesets()) : [];
      const now = todayIsoDate(), existing = readAttentions();
      const attentions: RoadmapAttention[] = [];
      for (const featureId of targets) {
        const proposed = moduleAttention(projectId, analysisId, featureId, report.brief.freshness === "stale", now);
        const previous = existing.find(a => a.attentionId === proposed.attentionId);
        // Never reopen or overwrite a human decision on replay.
        const attention = previous && report.brief.freshness === "stale" && ["open", "reviewing"].includes(previous.status)
          ? {...previous, status: "stale" as const, updatedAt: now} : previous ?? proposed;
        validateAttention(attention);
        if (!previous || attention !== previous) writeContext(attentionsRoot, attention.attentionId, attention);
        attentions.push(attention);
      }
      if (attentions.length) {
        const eventId = attentions[0].eventId;
        if (!readEvents().some(e => e.eventId === eventId)) {
          const event: RoadmapProjectEvent = {schemaVersion: 1, eventId, type: "project.architecture.changed", source: {},
            scope: {changedPaths: report.input.paths.map(p => p.path)}, summary: `Advisory module analysis ${analysisId} (${projectId}); no checks executed.`, impactPolicy: "project-notice", createdAt: now};
          validateProjectEvent(event); writeContext(eventsRoot, eventId, event);
        }
        rebuildUnlocked();
      }
      return {projectId, analysisId, freshness: report.brief.freshness, attentions};
    });
  }
  function createHandoff(value: unknown) {
    const input = record(value, "handoff");
    if (input.moduleReview !== undefined) throw new RoadmapError("moduleReview is generated and read-only");
    return locked(() => {
      const thread = readThreads().find(t => t.id === input.threadId);
      if (!thread) throw new RoadmapError(`thread not found: ${input.threadId}`, 404, "not_found");
      const primaryFocus = input.primaryFocus;
      const focusFeature = primaryFocus && typeof primaryFocus === "object" && !Array.isArray(primaryFocus) && typeof (primaryFocus as Record<string, unknown>).featureId === "string" ? findFeature(read(), (primaryFocus as Record<string, unknown>).featureId as string) : undefined;
      // Explicit input wins; otherwise inherit the thread, then its primary Feature.
      const moduleFeature = focusFeature ?? (thread.primaryFocus?.featureId ? findFeature(read(), thread.primaryFocus.featureId) : undefined);
      const moduleRefs = input.moduleRefs ?? thread.moduleRefs ?? moduleFeature?.moduleRefs;
      const handoff = {...input, ...(primaryFocus ? {primaryFocus} : {}), ...(moduleRefs ? {moduleRefs} : {}),
        ...(focusFeature && input.evidenceSummary === undefined ? {evidenceSummary: evidenceSummary(focusFeature)} : {}),
        schemaVersion: 1, id: input.id ?? `handoff-${Date.now()}`, createdAt: input.createdAt ?? todayIsoDate()} as RoadmapHandoff;
      validateHandoff(handoff); assertModuleRefs(handoff.moduleRefs);
      if (handoff.moduleRefs && moduleFeature) {
        const refs = handoff.moduleRefs;
        const routedReports = readAttentions().filter(a => a.targetFeatureId === moduleFeature.id && a.moduleAnalysis?.projectId === refs.projectId)
          .map(a => a.moduleAnalysis!.analysisId).filter(id => moduleStore.getAnalysis(refs.projectId, id).brief.findings.some(f => f.moduleId && refs.moduleIds.includes(f.moduleId)));
        handoff.moduleRefs = {...refs, analysisIds: [...new Set([...refs.analysisIds, ...routedReports])].sort()};
      }
      if (focusFeature) assertAcceptancePolicy(focusFeature, "handoff");
      if (handoff.moduleRefs) handoff.moduleReview = handoff.moduleRefs.analysisIds.map(id => {
        const {brief} = moduleStore.getAnalysis(handoff.moduleRefs!.projectId, id);
        return {analysisId: id, freshness: brief.freshness, findings: brief.findings.map(f => f.reason),
          recommendedChecks: [...new Set([...brief.localChecks, ...brief.findings.flatMap(f => f.checks)].map(c => c.instruction))], limitations: brief.limitations};
      });
      validateHandoff(handoff); assertAvailable(handoffsRoot, handoff.id); writeContext(handoffsRoot, handoff.id, handoff); return handoff;
    });
  }

  return {
    listCategories, replaceCategories, assignCategories,
    getRelations: (id: string) => featureRelations(findFeature(read(), id), read().features),
    read, list, get: (id: string) => findFeature(read(), id), create, patch, appendUpdate, setStage, listIterations, getIteration, createIteration, updateIteration, extractIteration,
    createThread, updateThread, readThreads,
    createChangeset, readChangesets,
    recordProjectEvent, listEvents,
    listAttentions, updateAttention,
    createHandoff, readHandoffs,
    listFeatureNotes, createFeatureNote, updateFeatureNote, deleteFeatureNote,
    listEvidence, getEvidence, createEvidence, updateEvidence, deleteEvidence, evidenceSummary,
    listBus, getBus, readBusFeed, readAgentBusSummary, createBus, updateBus, deleteBus,
    modules: moduleStore,
    routeModuleAnalysis,
    reviews: reviewStore,
    archive: (id: string, revision?: string) => mutation(id, feature => { feature.archivedAt = todayIsoDate(); }, revision),
    restore: (id: string, revision?: string) => mutation(id, feature => { delete feature.archivedAt; }, revision),
    reindex: () => locked(rebuildUnlocked),
    readMarkdown: () => readFileSync(markdownPath, "utf8"),
    readNote: (id: string) => { findFeature(read(), id); const path = notePath(id); if (!existsSync(path)) throw new RoadmapError("Feature has no note", 404, "not_found"); return readFileSync(path, "utf8"); },
  };
}
export type RoadmapStore = ReturnType<typeof createRoadmapStore>;





