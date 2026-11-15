import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  ACTIVE_FEATURE_STATUSES, FEATURE_STATUSES, STAGE_STATUSES, PATCH_FIELDS, RoadmapError,
  assertOneCurrentStage, assertStageStatus, date, findFeature, knownFields, record, text,
  todayIsoDate, validateFeature, validateFeatureId, validateUpdate, validateContextId, validateThread, validateChangeset, validateProjectEvent, validateAttention, validateHandoff,
  type RoadmapDocument, type RoadmapFeature, type RoadmapStage, type RoadmapUpdate, type RoadmapThread, type RoadmapChangeset, type RoadmapProjectEvent, type RoadmapAttention, type RoadmapHandoff,
} from "./model.ts";
import { projectAttentions, projectIndex, renderRoadmapMarkdown } from "./projection.ts";
import { deriveAttentions } from "./impact.ts";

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
  const threadsRoot = join(root, "threads");
  const changesetsRoot = join(root, "changesets");
  const eventsRoot = join(root, "events");
  const attentionsRoot = join(root, "attentions");
  const handoffsRoot = join(root, "handoffs");
  function atomicWrite(path: string, value: string) {
    mkdirSync(dirname(path), { recursive: true });
    const temp = `${path}.${randomUUID()}.tmp`;
    try { writeFileSync(temp, value, { encoding: "utf8", flag: "wx" }); renameSync(temp, path); }
    finally { if (existsSync(temp)) unlinkSync(temp); }
  }
  function writeJson(path: string, value: unknown) { atomicWrite(path, `${JSON.stringify(value, null, 2)}\n`); }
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
      statusOrder: [...FEATURE_STATUSES], stageStatusOrder: [...STAGE_STATUSES], features };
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
    validateFeature(feature);
    writeJson(featurePath(feature.id), feature);
    try { rebuildUnlocked(); }
    catch (error) { throw new RoadmapError(`Feature saved, but projection generation failed. Run bun run roadmap:reindex. ${error instanceof Error ? error.message : ""}`, 500, "projection_failed"); }
    return feature;
  }
  function mutation(id: string, change: (feature: RoadmapFeature) => void, expectedRevision?: string) {
    return locked(() => {
      const feature = findFeature(read(), id);
      if (expectedRevision !== undefined && expectedRevision !== "*" && expectedRevision !== featureRevision(feature)) throw new RoadmapError("Feature changed since it was read. Reload before saving.", 412, "revision_conflict");
      change(feature); return commit(feature);
    });
  }
  function list(options: { status?: string; includeArchived?: boolean } = {}) {
    if (options.status && options.status !== "active" && !FEATURE_STATUSES.includes(options.status)) throw new RoadmapError(`invalid feature status: ${options.status}`);
    return read().features.filter(feature => (options.includeArchived || !feature.archivedAt) &&
      (!options.status || (options.status === "active" ? ACTIVE_FEATURE_STATUSES.includes(feature.status) : feature.status === options.status)));
  }
  function create(value: unknown) {
    const input = record(value); knownFields(input, ["id", ...PATCH_FIELDS]);
    validateFeatureId(input.id);
    const id = input.id;
    text(input.title, "title", true, 180); text(input.summary, "summary", true, 600);
    const feature: RoadmapFeature = {
      ...input, id, title: input.title as string, status: text(input.status, "status", true), summary: input.summary as string,
      phase: input.phase === undefined ? "Unphased" : input.phase as string,
      progress: input.progress === undefined ? 0 : input.progress as number,
      currentStage: input.currentStage === undefined ? "Not started" : input.currentStage as string,
      scope: input.scope === undefined ? [] : input.scope as string[], outOfScope: input.outOfScope === undefined ? [] : input.outOfScope as string[],
      nextActions: input.nextActions === undefined ? [] : input.nextActions as string[], stages: input.stages === undefined ? [] : input.stages as RoadmapStage[],
      links: input.links === undefined ? [] : input.links as RoadmapFeature["links"], updates: [],
      notePath: `./roadmap/features/${id}/note.md`, updatedAt: todayIsoDate(),
    };
    validateFeature(feature); assertOneCurrentStage(feature.stages ?? []);
    return locked(() => {
      if (existsSync(featurePath(id))) throw new RoadmapError(`feature already exists: ${id}`, 409, "duplicate_feature");
      const template = `# ${feature.title}\n\n## Context\n\n${feature.summary}\n\n## Decisions\n\n## Verification\n`;
      if (!existsSync(notePath(id))) atomicWrite(notePath(id), template);
      return commit(feature);
    });
  }
  function patch(id: string, value: unknown, revision?: string) {
    const input = record(value); knownFields(input, PATCH_FIELDS);
    return mutation(id, feature => {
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
  function setStage(id: string, stageId: string, value: unknown, revision?: string) {
    validateFeatureId(stageId);
    const input = record(value); knownFields(input, ["title", "status", "updatedAt"]);
    const status = text(input.status, "status", true); assertStageStatus(status);
    const updatedAt = input.updatedAt === undefined ? todayIsoDate() : date(input.updatedAt, "updatedAt");
    if (input.title !== undefined) text(input.title, "title", true);
    return mutation(id, feature => {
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
    const input = record(value, "thread"); knownFields(input, ["schemaVersion", "id", "status", "primaryFocus", "relatedFeatures", "scope", "createdAt", "updatedAt"]);
    const now = todayIsoDate(); const thread = { ...input, schemaVersion: 1, status: input.status ?? "active", scope: input.scope, createdAt: input.createdAt ?? now, updatedAt: input.updatedAt ?? now } as RoadmapThread;
    validateThread(thread); if (thread.primaryFocus?.featureId) findFeature(read(), thread.primaryFocus.featureId); return locked(() => { assertAvailable(threadsRoot, thread.id); writeContext(threadsRoot, thread.id, thread); return thread; });
  }
  function updateThread(id: string, patch: unknown, expectedRevision?: string) {
    return locked(() => { const current = readThreads().find((item) => item.id === id); if (!current) throw new RoadmapError(`thread not found: ${id}`, 404, "not_found"); if (expectedRevision && expectedRevision !== "*" && contextRevision(current) !== expectedRevision) throw new RoadmapError("Thread changed since it was read. Reload before saving.", 412, "revision_conflict"); const input = record(patch, "patch"); knownFields(input, ["status", "primaryFocus", "relatedFeatures", "scope"]); const next = { ...current, ...input, updatedAt: todayIsoDate() }; validateThread(next); writeContext(threadsRoot, id, next); return next; });
  }
  function createChangeset(value: unknown) {
    const input = record(value, "changeset"); const now = todayIsoDate(); const changeset = { ...input, schemaVersion: 1, status: input.status ?? "draft", createdAt: input.createdAt ?? now } as RoadmapChangeset;
    validateChangeset(changeset); if (!readThreads().some((item) => item.id === changeset.threadId)) throw new RoadmapError(`thread not found: ${changeset.threadId}`, 404, "not_found"); if (changeset.source?.featureId) findFeature(read(), changeset.source.featureId);
    return locked(() => { assertAvailable(changesetsRoot, changeset.id); writeContext(changesetsRoot, changeset.id, changeset); const event: RoadmapProjectEvent = { schemaVersion: 1, eventId: `event-${changeset.id}`, type: "feature.changeset.created", source: { threadId: changeset.threadId, changesetId: changeset.id, ...changeset.source }, scope: { changedPaths: changeset.scope.changedPaths, changedContracts: changeset.scope.changedContracts }, summary: changeset.summary, impactPolicy: "review-dependent-features", createdAt: now }; const result = recordProjectEventUnlocked(event); rebuildUnlocked(); return { changeset, event: result.event, attentions: result.attentions }; });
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
  function createHandoff(value: unknown) { const input = record(value, "handoff"); const handoff = { ...input, schemaVersion: 1, id: input.id ?? `handoff-${Date.now()}`, createdAt: input.createdAt ?? todayIsoDate() } as RoadmapHandoff; validateHandoff(handoff); if (!readThreads().some((item) => item.id === handoff.threadId)) throw new RoadmapError(`thread not found: ${handoff.threadId}`, 404, "not_found"); return locked(() => { assertAvailable(handoffsRoot, handoff.id); writeContext(handoffsRoot, handoff.id, handoff); return handoff; }); }
  return {
    read, list, get: (id: string) => findFeature(read(), id), create, patch, appendUpdate, setStage,
    createThread, updateThread, readThreads,
    createChangeset, readChangesets,
    recordProjectEvent, listEvents,
    listAttentions, updateAttention,
    createHandoff, readHandoffs,
    archive: (id: string, revision?: string) => mutation(id, feature => { feature.archivedAt = todayIsoDate(); }, revision),
    restore: (id: string, revision?: string) => mutation(id, feature => { delete feature.archivedAt; }, revision),
    reindex: () => locked(rebuildUnlocked),
    readMarkdown: () => readFileSync(markdownPath, "utf8"),
    readNote: (id: string) => { findFeature(read(), id); const path = notePath(id); if (!existsSync(path)) throw new RoadmapError("Feature has no note", 404, "not_found"); return readFileSync(path, "utf8"); },
  };
}
export type RoadmapStore = ReturnType<typeof createRoadmapStore>;
