// Domain contracts and validation. No filesystem, transport, or UI dependencies.
export type RoadmapStage = { id: string; title: string; status: string; updatedAt?: string };
export type RoadmapUpdate = { date: string; kind: string; text: string };
export type RoadmapLink = { label: string; href: string };
export type RoadmapFeature = {
  id: string; title: string; status: string;
  phase?: string; progress?: number; currentStage?: string; summary?: string; why?: string;
  scope?: string[]; outOfScope?: string[]; stages?: RoadmapStage[]; updates?: RoadmapUpdate[];
  links?: RoadmapLink[]; notePath?: string; resumePoint?: string; nextActions?: string[];
  lastWorkedAt?: string; updatedAt?: string; order?: number; archivedAt?: string;
};
export type RoadmapFeatureSummary = Pick<RoadmapFeature,
  "id" | "title" | "status" | "phase" | "progress" | "currentStage" | "summary" | "updatedAt" | "order" | "archivedAt" | "notePath"
> & { featurePath: string };
export type RoadmapDocument = {
  version: number; updatedAt: string; statusOrder: string[]; stageStatusOrder: string[];
  features: RoadmapFeature[];
};
export type RoadmapIndex = Omit<RoadmapDocument, "features"> & { features: RoadmapFeatureSummary[] };
export const FEATURE_STATUSES = ["now", "ongoing", "next", "planned", "exploring", "deferred", "shipped"];
export const ACTIVE_FEATURE_STATUSES = ["now", "ongoing"];
export const STAGE_STATUSES = ["planned", "next", "now", "done", "blocked", "cut"];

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
export const PATCH_FIELDS = ["title", "status", "phase", "progress", "currentStage", "summary", "why", "scope", "outOfScope", "stages", "links", "resumePoint", "nextActions", "lastWorkedAt", "order"];
export function validateFeature(value: unknown): asserts value is RoadmapFeature {
  const f = record(value, "feature");
  validateFeatureId(f.id);
  text(f.title, "title", true, 180);
  text(f.status, "status", true); assertFeatureStatus(f.status as string);
  for (const key of ["phase", "currentStage", "summary", "why", "resumePoint"]) if (f[key] !== undefined) text(f[key], key);
  if (f.progress !== undefined && (typeof f.progress !== "number" || !Number.isFinite(f.progress) || f.progress < 0 || f.progress > 100)) throw new RoadmapError("progress must be between 0 and 100");
  if (f.order !== undefined && (typeof f.order !== "number" || !Number.isFinite(f.order))) throw new RoadmapError("order must be a finite number");
  for (const key of ["lastWorkedAt", "updatedAt", "archivedAt"]) if (f[key] !== undefined) date(f[key], key);
  for (const key of ["scope", "outOfScope", "nextActions"]) {
    if (f[key] !== undefined) {
      if (!Array.isArray(f[key])) throw new RoadmapError(`${key} must be a string array`);
      for (const item of f[key] as unknown[]) text(item, key);
    }
  }
  if (f.notePath !== undefined) safeHref(f.notePath, "notePath");
  for (const key of ["stages", "updates", "links"]) if (f[key] !== undefined && !Array.isArray(f[key])) throw new RoadmapError(`${key} must be an array`);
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
export function validateUpdate(value: unknown): asserts value is RoadmapUpdate {
  const update = record(value, "update"); knownFields(update, ["date", "kind", "text"]);
  date(update.date, "date"); text(update.kind, "kind", true, 100); text(update.text, "text", true);
}
export function assertOneCurrentStage(stages: RoadmapStage[]): void {
  if (stages.filter(stage => stage.status === "now").length > 1) throw new RoadmapError("a feature may have at most one current (now) stage");
}
export function findFeature(data: RoadmapDocument, id: string): RoadmapFeature {
  validateFeatureId(id);
  const feature = data.features.find(feature => feature.id === id);
  if (!feature) throw new RoadmapError(`feature not found: ${id}`, 404, "not_found");
  return feature;
}
