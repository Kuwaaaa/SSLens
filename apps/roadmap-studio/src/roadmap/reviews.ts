import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  ANNOTATION_STATUSES, ANNOTATION_TYPES, REVIEW_SESSION_STATUSES, ReviewError,
  assertKnownFields, record, requiredText, optionalText, validateAnnotation, validateDate, validateId, validateSession, validateTarget,
  type AnnotationStatus, type AnnotationType, type ReviewAnnotation, type ReviewAnnotationInput, type ReviewAnnotationPatch,
  type ReviewSession, type ReviewSessionInput, type ReviewSessionPatch, type ReviewTarget, type Revisioned,
} from "./model.ts";

function now(): string { return new Date().toISOString(); }
function revision(value: unknown): string { return `\"${createHash("sha256").update(JSON.stringify(value)).digest("hex")}\"`; }
function makeId(prefix: string): string { return `${prefix}-${randomUUID()}`; }
function writeAtomic(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  try { writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx" }); renameSync(temp, path); }
  finally { if (existsSync(temp)) unlinkSync(temp); }
}
function readJson<T>(path: string): T { return JSON.parse(readFileSync(path, "utf8")) as T; }
function withRevision<T extends object>(value: T): Revisioned<T> { return { ...value, revision: revision(value) }; }
function checkRevision(actual: string, expected?: string): void {
  if (expected !== undefined && expected !== actual) throw new ReviewError("revision mismatch", 412, "revision_mismatch");
}

export type ReviewStoreOptions = { root: string };
export type ReviewSessionFilter = { featureId?: string; iterationId?: string; stageId?: string };

export function createReviewStore(options: ReviewStoreOptions) {
  const root = resolve(options.root);
  const sessionsRoot = join(root, "reviews", "sessions");
  const sessionPath = (id: string) => join(sessionsRoot, id, "session.json");
  const annotationsRoot = (id: string) => join(sessionsRoot, id, "annotations");
  const annotationPath = (sessionId: string, id: string) => join(annotationsRoot(sessionId), `${id}.json`);

  function readSession(id: string): ReviewSession {
    validateId(id, "sessionId");
    const path = sessionPath(id);
    if (!existsSync(path)) throw new ReviewError("review session not found", 404, "not_found");
    const value = readJson<ReviewSession>(path); validateSession(value); return value;
  }
  function listSessions(filter: ReviewSessionFilter = {}): Revisioned<ReviewSession>[] {
    if (!existsSync(sessionsRoot)) return [];
    for (const key of ["featureId", "iterationId", "stageId"] as const) if (filter[key] !== undefined) validateId(filter[key], key);
    return readdirSync(sessionsRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(entry => {
      try { const session = readSession(entry.name); return (!filter.featureId || session.featureId === filter.featureId) && (!filter.iterationId || session.iterationId === filter.iterationId) && (!filter.stageId || session.stageId === filter.stageId) ? [withRevision(session)] : []; }
      catch (error) { if (error instanceof ReviewError && error.code === "not_found") return []; throw error; }
    }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  function createSession(input: ReviewSessionInput): Revisioned<ReviewSession> {
    const value = record(input, "session input"); assertKnownFields(value, ["featureId", "iterationId", "stageId", "title"]);
    const session: ReviewSession = { id: makeId("review"), featureId: validateAndReturnId(value.featureId, "featureId"), iterationId: optionalId(value.iterationId, "iterationId"), stageId: optionalId(value.stageId, "stageId"), title: requiredText(value.title, "title", 300), status: "open", createdAt: now(), updatedAt: now() };
    writeAtomic(sessionPath(session.id), session); return withRevision(session);
  }
  function updateSession(id: string, patch: ReviewSessionPatch, expectedRevision?: string): Revisioned<ReviewSession> {
    const current = readSession(id); checkRevision(revision(current), expectedRevision);
    const value = record(patch, "session patch"); assertKnownFields(value, ["iterationId", "stageId", "title", "status"]);
    const next: ReviewSession = { ...current, ...(value.iterationId !== undefined ? { iterationId: optionalId(value.iterationId, "iterationId") } : {}), ...(value.stageId !== undefined ? { stageId: optionalId(value.stageId, "stageId") } : {}), ...(value.title !== undefined ? { title: requiredText(value.title, "title", 300) } : {}), ...(value.status !== undefined ? { status: enumValue(value.status, "status", REVIEW_SESSION_STATUSES) } : {}), updatedAt: now() };
    validateSession(next); writeAtomic(sessionPath(id), next); return withRevision(next);
  }
  function deleteSession(id: string, expectedRevision?: string): void {
    const current = readSession(id); checkRevision(revision(current), expectedRevision); rmSync(join(sessionsRoot, id), { recursive: true, force: false });
  }
  function readAnnotation(sessionId: string, id: string): ReviewAnnotation {
    readSession(sessionId); validateId(id, "annotationId"); const path = annotationPath(sessionId, id);
    if (!existsSync(path)) throw new ReviewError("annotation not found", 404, "not_found"); const value = readJson<ReviewAnnotation>(path); validateAnnotation(value); return value;
  }
  function listAnnotations(sessionId: string): Revisioned<ReviewAnnotation>[] {
    readSession(sessionId); const rootPath = annotationsRoot(sessionId); if (!existsSync(rootPath)) return [];
    return readdirSync(rootPath, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith(".json")).map(entry => { const value = readJson<ReviewAnnotation>(join(rootPath, entry.name)); validateAnnotation(value); return withRevision(value); }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  function createAnnotation(sessionId: string, input: ReviewAnnotationInput): Revisioned<ReviewAnnotation> {
    const session = readSession(sessionId); const value = record(input, "annotation input"); assertKnownFields(value, ["featureId", "iterationId", "stageId", "target", "type", "body"]);
    const annotation: ReviewAnnotation = { id: makeId("annotation"), sessionId, featureId: validateAndReturnId(value.featureId, "featureId"), iterationId: optionalId(value.iterationId, "iterationId") ?? session.iterationId, stageId: optionalId(value.stageId, "stageId") ?? session.stageId, target: (validateTarget(value.target), value.target as ReviewTarget), type: enumValue(value.type, "type", ANNOTATION_TYPES), status: "open", body: requiredText(value.body, "body", 20000), createdAt: now(), updatedAt: now() };
    if (annotation.featureId !== session.featureId) throw new ReviewError("annotation featureId must match its review session", 422, "feature_mismatch");
    writeAtomic(annotationPath(sessionId, annotation.id), annotation); return withRevision(annotation);
  }
  function updateAnnotation(sessionId: string, id: string, patch: ReviewAnnotationPatch, expectedRevision?: string): Revisioned<ReviewAnnotation> {
    const current = readAnnotation(sessionId, id); checkRevision(revision(current), expectedRevision); const value = record(patch, "annotation patch"); assertKnownFields(value, ["iterationId", "stageId", "target", "type", "body", "status"]);
    const next: ReviewAnnotation = { ...current, ...(value.iterationId !== undefined ? { iterationId: optionalId(value.iterationId, "iterationId") } : {}), ...(value.stageId !== undefined ? { stageId: optionalId(value.stageId, "stageId") } : {}), ...(value.target !== undefined ? { target: (validateTarget(value.target), value.target as ReviewTarget) } : {}), ...(value.type !== undefined ? { type: enumValue(value.type, "type", ANNOTATION_TYPES) } : {}), ...(value.body !== undefined ? { body: requiredText(value.body, "body", 20000) } : {}), ...(value.status !== undefined ? { status: enumValue(value.status, "status", ANNOTATION_STATUSES) } : {}), updatedAt: now() };
    validateAnnotation(next); writeAtomic(annotationPath(sessionId, id), next); return withRevision(next);
  }
  function deleteAnnotation(sessionId: string, id: string, expectedRevision?: string): void {
    const current = readAnnotation(sessionId, id); checkRevision(revision(current), expectedRevision); unlinkSync(annotationPath(sessionId, id));
  }
  function reconcileAnnotations(sessionId: string, assets: Record<string, string>): Revisioned<ReviewAnnotation>[] {
    const annotations = listAnnotations(sessionId);
    const changed: Revisioned<ReviewAnnotation>[] = [];
    for (const annotation of annotations) {
      const target = annotation.target;
      if (!target.contentHash || typeof assets[target.assetId] !== "string" || assets[target.assetId] === target.contentHash || annotation.status === "stale") continue;
      changed.push(updateAnnotation(sessionId, annotation.id, { status: "stale" }, annotation.revision));
    }
    return changed;
  }
  return { createSession, listSessions, getSession: (id: string) => withRevision(readSession(id)), updateSession, deleteSession, createAnnotation, listAnnotations, getAnnotation: (sessionId: string, id: string) => withRevision(readAnnotation(sessionId, id)), updateAnnotation, deleteAnnotation, reconcileAnnotations };
}
function validateAndReturnId(value: unknown, name: string): string { validateId(value, name); return value; }
function optionalId(value: unknown, name: string): string | undefined { return value === undefined ? undefined : validateAndReturnId(value, name); }
function enumValue<T extends readonly string[]>(value: unknown, name: string, values: T): T[number] { if (typeof value !== "string" || !values.includes(value)) throw new ReviewError(`invalid ${name}`); return value as T[number]; }
export type ReviewStore = ReturnType<typeof createReviewStore>;
export { ANNOTATION_STATUSES, ANNOTATION_TYPES, REVIEW_SESSION_STATUSES } from "./model.ts";

