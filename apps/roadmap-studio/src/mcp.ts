import { defaultProjectsIndex, parseRoadmapArgs, resolveRoadmapConfig } from "./config.ts";
import { ACTIVE_FEATURE_STATUSES, RoadmapError, knownFields, record, findFeature, featureRevision, type RoadmapFeature, createRoadmapData } from "./data.ts";
import { createRoadmapProject, discoverRoadmapProjects, discoverRoadmapProjectsFromIndex, projectDescriptor, type RoadmapProject } from "./projects.ts";

const { options } = parseRoadmapArgs(process.argv.slice(2));
const config = resolveRoadmapConfig(options);
const defaultProject: RoadmapProject = {
  id: "default",
  name: "Current project",
  header: { eyebrow: "Roadmap", title: "What is becoming next.", lede: "A readable view of the current project work." },
  projectRoot: config.projectRoot,
  docsRoot: config.docsRoot,
  store: createRoadmapData(config).store,
};
const projectIndex = config.projectsIndex ?? (!config.projectsRoot ? defaultProjectsIndex(config.docsRoot) : undefined);
const projects = projectIndex ? discoverRoadmapProjectsFromIndex(projectIndex) : config.projectsRoot ? discoverRoadmapProjects(config.projectsRoot) : [defaultProject];
const projectMap = new Map(projects.map((project) => [project.id, project]));
let currentProject = projects[0] ?? defaultProject;
function currentStore() { return currentProject.store; }
function currentRoadmap() { return currentStore().read(); }
function projectFromParams(params: unknown): RoadmapProject {
  const projectId = isRecord(params) ? optionalText(params.projectId) : undefined;
  if ((config.projectsRoot || projectIndex) && !projectId) throw new RoadmapError("projectId is required when using multi-project discovery", 400, "project_required");
  if (!projectId) return currentProject;
  const project = projectMap.get(projectId);
  if (!project) throw new RoadmapError(`Unknown roadmap project: ${projectId}`, 404, "not_found");
  return project;
}
function withoutProjectId(params: unknown): unknown {
  if (!isRecord(params) || !("projectId" in params)) return params;
  const { projectId: _projectId, ...scoped } = params;
  return scoped;
}
function selectProject(params: unknown): void { currentProject = projectFromParams(params); }

type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
};

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
};

const decoder = new TextDecoder();
const encoder = new TextEncoder();
let buffer: Uint8Array = new Uint8Array(0);
let responseFraming: "content-length" | "ndjson" = "ndjson";

function appendBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.byteLength + right.byteLength);
  out.set(left);
  out.set(right, left.byteLength);
  return out;
}

function indexOfHeaderEnd(bytes: Uint8Array): number {
  for (let index = 0; index <= bytes.byteLength - 4; index += 1) {
    if (
      bytes[index] === 13
      && bytes[index + 1] === 10
      && bytes[index + 2] === 13
      && bytes[index + 3] === 10
    ) {
      return index;
    }
  }
  return -1;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}

function text(input: unknown, field: string): string {
  if (typeof input !== "string" || !input.trim()) throw new Error(`${field} required`);
  return input.trim();
}

function optionalText(input: unknown): string | undefined {
  return typeof input === "string" && input.trim() ? input.trim() : undefined;
}

function jsonText(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function plainText(value: string): ToolResult {
  return { content: [{ type: "text", text: value }] };
}

function writeMessage(message: unknown): void {
  const body = JSON.stringify(message);
  if (responseFraming === "ndjson") {
    process.stdout.write(`${body}\n`);
    return;
  }

  const bytes = encoder.encode(body);
  process.stdout.write(`Content-Length: ${bytes.byteLength}\r\n\r\n${body}`);
}

function respond(id: JsonRpcRequest["id"], result: unknown): void {
  if (id === undefined) return;
  writeMessage({ jsonrpc: "2.0", id, result });
}

function fail(id: JsonRpcRequest["id"], error: unknown): void {
  if (id === undefined) return;
  writeMessage({
    jsonrpc: "2.0",
    id,
    error: {
      code: -32603,
      message: error instanceof Error ? error.message : "internal error",
    },
  });
}

function summarizeFeature(feature: RoadmapFeature): Record<string, unknown> {
  return {
    id: feature.id,
    revision: featureRevision(feature),
    title: feature.title,
    kind: feature.kind ?? "feature",
    categoryId: feature.categoryId,
    programId: feature.programId,
    origin: feature.origin,
    organization: currentStore().getRelations(feature.id),
    moduleRefs: feature.moduleRefs,
    status: feature.status,
    phase: feature.phase,
    progress: feature.progress,
    currentStage: feature.currentStage,
    resumePoint: feature.resumePoint,
    nextActions: feature.nextActions,
    lastWorkedAt: feature.lastWorkedAt,
    updatedAt: feature.updatedAt,
    modifiedAt: feature.modifiedAt,
    priority: feature.priority ?? "normal",
    acceptancePolicy: feature.acceptancePolicy ?? "optional",
    evidence: currentStore().evidenceSummary(feature),
  };
}

function agentBrief(feature: RoadmapFeature, store = currentStore()): string {
  return `# ${feature.title}

Feature ID: ${feature.id}
Kind: ${feature.kind ?? "feature"}
Category: ${feature.categoryId ?? "Uncategorized"}
Organization (live state; distinguish from historical narrative): ${JSON.stringify(store.getRelations(feature.id))}
Status: ${feature.status}
Phase: ${feature.phase ?? "Unphased"}
Progress: ${feature.kind === "program" ? "See live member summary" : feature.progress ?? 0}
Current stage: ${feature.currentStage ?? "Not started"}
Last worked: ${feature.lastWorkedAt ?? "Unknown"}
Evidence: ${JSON.stringify(store.evidenceSummary(feature))}
Module associations (advisory): ${JSON.stringify(feature.moduleRefs ?? null)}
Module attention: ${JSON.stringify(store.listAttentions({featureId: feature.id}).filter(a => a.moduleAnalysis))}

## Resume Point

${feature.resumePoint ?? "None recorded."}

## Next Actions

${(feature.nextActions ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}

## Scope

${(feature.scope ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}

## Out Of Scope

${(feature.outOfScope ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}
`;
}

function listProjects(): ToolResult { return jsonText({ projects: projects.map(projectDescriptor), requiresProjectId: Boolean(config.projectsRoot || projectIndex) }); }

function listFeatures(params: unknown): ToolResult {
  const status = isRecord(params) ? optionalText(params.status) : undefined;
  const includeArchived = isRecord(params) ? params.includeArchived === true : false;
  return jsonText({ updatedAt: currentRoadmap().updatedAt, activeStatuses: ACTIVE_FEATURE_STATUSES,
    features: currentStore().list({ status, includeArchived }).map(summarizeFeature) });
}
function getFeature(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  const feature = currentStore().get(text(params.featureId, "featureId"));
  return jsonText({ ...feature, revision: featureRevision(feature) });
}
function appendUpdate(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  const { featureId, ...update } = params;
  return jsonText(currentStore().appendUpdate(text(featureId, "featureId"), update));
}
function setStageStatus(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  const { featureId, stageId, ...stage } = params;
  return jsonText(currentStore().setStage(text(featureId, "featureId"), text(stageId, "stageId"), stage));
}
function updateFeature(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  return jsonText(currentStore().patch(text(params.featureId, "featureId"), params.patch));
}

function createThread(params: unknown): ToolResult { return jsonText(currentStore().createThread(params)); }
function updateThread(params: unknown): ToolResult { if (!isRecord(params)) throw new RoadmapError("params object required"); const { threadId, ...patch } = params; return jsonText(currentStore().updateThread(text(threadId, "threadId"), patch)); }
function createChangeset(params: unknown): ToolResult { return jsonText(currentStore().createChangeset(params)); }
function listAttentions(params: unknown): ToolResult { const input = isRecord(params) ? params : {}; return jsonText(currentStore().listAttentions({ featureId: optionalText(input.featureId), status: optionalText(input.status) })); }
function updateAttention(params: unknown, status: "acknowledged" | "reviewing" | "resolved" | "dismissed"): ToolResult { if (!isRecord(params)) throw new RoadmapError("params object required"); return jsonText(currentStore().updateAttention(text(params.attentionId, "attentionId"), status)); }
function createHandoff(params: unknown): ToolResult { return jsonText(currentStore().createHandoff(params)); }
function listBus(params: unknown): ToolResult { const input = isRecord(params) ? params : {}; return jsonText(currentStore().listBus({ targetFeatureId: optionalText(input.targetFeatureId), sourceFeatureId: optionalText(input.sourceFeatureId) })); }
function getBus(params: unknown): ToolResult { if (!isRecord(params)) throw new RoadmapError("params object required"); return jsonText(currentStore().getBus(text(params.requestId, "requestId"))); }
function createBus(params: unknown): ToolResult { return jsonText(currentStore().createBus(params)); }
function updateBus(params: unknown): ToolResult { if (!isRecord(params)) throw new RoadmapError("params object required"); const { requestId, revision, ...patch } = params; return jsonText(currentStore().updateBus(text(requestId, "requestId"), patch, typeof revision === "string" ? revision : undefined)); }
function deleteBus(params: unknown): ToolResult { if (!isRecord(params)) throw new RoadmapError("params object required"); return jsonText(currentStore().deleteBus(text(params.requestId, "requestId"), typeof params.revision === "string" ? params.revision : undefined)); }
function readBusFeed(params: unknown): ToolResult { const input = isRecord(params) ? params : {}; return jsonText(currentStore().readBusFeed({ since: optionalText(input.since), targetFeatureId: optionalText(input.targetFeatureId), sourceFeatureId: optionalText(input.sourceFeatureId), limit: typeof input.limit === "number" ? input.limit : undefined })); }
function readAgentBusSummary(params: unknown): ToolResult { const input = isRecord(params) ? params : {}; return jsonText(currentStore().readAgentBusSummary({ featureId: optionalText(input.featureId), limit: typeof input.limit === "number" ? input.limit : undefined })); }
const idSchema = { type: "object", properties: { featureId: { type: "string" } }, required: ["featureId"], additionalProperties: false };
const tools: Array<{name: string; description: string; inputSchema: {type: string; properties: Record<string, unknown>; required?: string[]; additionalProperties: boolean}}> = [
  { name: "list_categories", description: "Read ordered project categories and exact revision.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "replace_categories", description: "Replace ordered categories; deletion clears memberships including archived Features. Requires exact collection revision.", inputSchema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } }, required: ["id", "name"], additionalProperties: false } }, revision: { type: "string" } }, required: ["items", "revision"], additionalProperties: false } },
  { name: "assign_categories", description: "Batch assign one optional category. All assignments are validated before writes; each requires the Feature revision.", inputSchema: { type: "object", properties: { assignments: { type: "array", items: { type: "object", properties: { featureId: { type: "string" }, categoryId: { type: ["string", "null"] }, revision: { type: "string" } }, required: ["featureId", "categoryId", "revision"], additionalProperties: false } } }, required: ["assignments"], additionalProperties: false } },
  { name: "get_feature_relations", description: "Read live program context, members, origin and extracted iteration targets. Historical narrative may be stale.", inputSchema: { type: "object", properties: { featureId: { type: "string" } }, required: ["featureId"], additionalProperties: false } },
  { name: "extract_iteration", description: "Extract an iteration to an independent feature. Keeps source history read-only; new acceptance starts pending without copied evidence.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" }, id: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, programId: { type: ["string", "null"] }, revision: { type: "string" } }, required: ["featureId", "iterationId", "id"], additionalProperties: false } },
  { name: "list_projects", description: "List registered local roadmap projects and whether projectId is required.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "list_features", description: 'List roadmap features. "active" includes now and ongoing; archived features are excluded by default.',
    inputSchema: { type: "object", properties: { status: { type: "string" }, includeArchived: { type: "boolean" } }, additionalProperties: false } },
  { name: "get_feature", description: "Read one complete roadmap feature by id.", inputSchema: idSchema },
  { name: "create_feature", description: "Register a feature folder, note template, index entry, and agent projection.",
    inputSchema: { type: "object", properties: { moduleRefs: { type: "object" },
      categoryId: { type: ["string", "null"] }, kind: { type: "string", enum: ["feature", "program"] }, programId: { type: ["string", "null"] }, origin: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" } }, required: ["featureId"], additionalProperties: false },
      id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, summary: { type: "string" },
      phase: { type: "string" }, why: { type: "string" }, currentStage: { type: "string" }, progress: { type: "number" },
      nextActions: { type: "array", items: { type: "string" } }, scope: { type: "array", items: { type: "string" } },
      outOfScope: { type: "array", items: { type: "string" } }, resumePoint: { type: "string" },
      order: { type: "number" }, links: { type: "array", items: { type: "object" } }, stages: { type: "array", items: { type: "object" } },
    }, required: ["id", "title", "status", "summary"], additionalProperties: false } },
  { name: "append_update", description: "Append a dated update and rebuild projections.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, kind: { type: "string" }, text: { type: "string" }, date: { type: "string" } }, required: ["featureId", "text"], additionalProperties: false } },
  { name: "set_stage_status", description: "Set or create a stage. A new now stage queues other current stages without declaring them complete.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, stageId: { type: "string" }, title: { type: "string" }, status: { type: "string" }, updatedAt: { type: "string" } }, required: ["featureId", "stageId", "status"], additionalProperties: false } },
  { name: "update_feature", description: "Patch feature planning fields through the shared domain boundary. IDs, paths, updates, and updatedAt are not patchable.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, patch: { type: "object" } }, required: ["featureId", "patch"], additionalProperties: false } },
  { name: "archive_feature", description: "Reversibly remove a feature from default lists, preserving its folder.", inputSchema: idSchema },
  { name: "restore_feature", description: "Restore an archived feature.", inputSchema: idSchema },
  { name: "create_thread", description: "Create an Agent work thread with a primary focus and soft project context.", inputSchema: { type: "object", properties: { moduleRefs: { type: "object" }, id: { type: "string" }, status: { type: "string" }, primaryFocus: { type: "object" }, relatedFeatures: { type: "array" }, scope: { type: "object" } }, required: ["id", "scope"], additionalProperties: false } },
  { name: "update_thread", description: "Update a thread without turning its focus into a hard boundary.", inputSchema: { type: "object", properties: { moduleRefs: { type: "object" }, threadId: { type: "string" }, status: { type: "string" }, primaryFocus: { type: "object" }, relatedFeatures: { type: "array" }, scope: { type: "object" } }, required: ["threadId"], additionalProperties: false } },
  { name: "create_changeset", description: "Record a feature-aware work unit and emit project impact events.", inputSchema: { type: "object", properties: { moduleRefs: { type: "object" }, id: { type: "string" }, threadId: { type: "string" }, source: { type: "object" }, repository: { type: "object" }, scope: { type: "object" }, summary: { type: "string" }, status: { type: "string" } }, required: ["id", "threadId", "repository", "scope", "summary"], additionalProperties: false } },
  { name: "list_attentions", description: "List project changes that may require a Feature review.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, status: { type: "string" } }, additionalProperties: false } },
  { name: "acknowledge_attention", description: "Mark a Feature attention as seen.", inputSchema: { type: "object", properties: { attentionId: { type: "string" } }, required: ["attentionId"], additionalProperties: false } },
  { name: "resolve_attention", description: "Mark a Feature attention as resolved.", inputSchema: { type: "object", properties: { attentionId: { type: "string" } }, required: ["attentionId"], additionalProperties: false } },
  { name: "create_handoff", description: "Persist a resumable handoff for the next Agent.", inputSchema: { type: "object", properties: { moduleRefs: { type: "object" }, id: { type: "string" }, threadId: { type: "string" }, repository: { type: "object" }, completedForPrimaryFocus: { type: "array" }, discoveredOutsidePrimaryFocus: { type: "array" }, continueFrom: { type: "array" }, decisionsToPreserve: { type: "array" }, verification: { type: "array" }, blockers: { type: "array" } }, required: ["threadId", "repository", "completedForPrimaryFocus", "discoveredOutsidePrimaryFocus", "continueFrom", "decisionsToPreserve", "verification", "blockers"], additionalProperties: false } },
  { name: "list_bus", description: "List project-scoped Roadmap Bus requests, optionally filtered by source or target Feature.", inputSchema: { type: "object", properties: { targetFeatureId: { type: "string" }, sourceFeatureId: { type: "string" } }, additionalProperties: false } },
  { name: "get_bus_request", description: "Read one Roadmap Bus request.", inputSchema: { type: "object", properties: { requestId: { type: "string" } }, required: ["requestId"], additionalProperties: false } },
  { name: "create_bus_request", description: "Create a cross-Feature collaboration request. Agent and human authors are supported.", inputSchema: { type: "object", properties: { id: { type: "string" }, sourceFeatureId: { type: "string" }, targetFeatureId: { type: "string" }, threadId: { type: "string" }, iterationId: { type: "string" }, title: { type: "string" }, body: { type: "string" }, priority: { type: "string", enum: ["urgent", "high", "normal", "low"] }, status: { type: "string" }, authorType: { type: "string", enum: ["human", "agent"] }, author: { type: "string" } }, required: ["targetFeatureId", "title", "body"], additionalProperties: false } },
  { name: "update_bus_request", description: "Update a Roadmap Bus request status or content with optional optimistic revision.", inputSchema: { type: "object", properties: { requestId: { type: "string" }, revision: { type: "string" }, status: { type: "string" }, title: { type: "string" }, body: { type: "string" }, priority: { type: "string" }, resolutionNote: { type: "string" } }, required: ["requestId"], additionalProperties: false } },
  { name: "delete_bus_request", description: "Delete a Roadmap Bus request with optional optimistic revision.", inputSchema: { type: "object", properties: { requestId: { type: "string" }, revision: { type: "string" } }, required: ["requestId"], additionalProperties: false } },
  { name: "read_bus_feed", description: "Read active Bus requests for Agent polling. Reuse the returned revision as since; unchanged feeds return no requests.", inputSchema: { type: "object", properties: { since: { type: "string" }, targetFeatureId: { type: "string" }, sourceFeatureId: { type: "string" }, limit: { type: "number" } }, additionalProperties: false } },
  { name: "read_agent_bus_summary", description: "Read the startup summary of unfinished Roadmap Bus requests and status counts for this project or Feature.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, limit: { type: "number" } }, additionalProperties: false } },
  { name: "list_review_sessions", description: "List human review sessions for a feature, iteration, or stage.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" }, stageId: { type: "string" } }, additionalProperties: false } },
  { name: "create_review_session", description: "Create a human review session for a feature iteration or stage.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" }, stageId: { type: "string" }, title: { type: "string" } }, required: ["featureId", "title"], additionalProperties: false } },
  { name: "update_review_session", description: "Update a human review session status or title.", inputSchema: { type: "object", properties: { sessionId: { type: "string" }, title: { type: "string" }, status: { type: "string" }, iterationId: { type: "string" }, stageId: { type: "string" }, revision: { type: "string" } }, required: ["sessionId"], additionalProperties: false } },
  { name: "list_review_annotations", description: "List annotations in a human review session.", inputSchema: { type: "object", properties: { sessionId: { type: "string" } }, required: ["sessionId"], additionalProperties: false } },
  { name: "create_review_annotation", description: "Create a document or text-range annotation in a human review session.", inputSchema: { type: "object", properties: { sessionId: { type: "string" }, featureId: { type: "string" }, iterationId: { type: "string" }, stageId: { type: "string" }, target: { type: "object" }, type: { type: "string" }, body: { type: "string" } }, required: ["sessionId", "featureId", "target", "type", "body"], additionalProperties: false } },
  { name: "update_review_annotation", description: "Update an annotation status or review content with optimistic revision checking.", inputSchema: { type: "object", properties: { sessionId: { type: "string" }, annotationId: { type: "string" }, status: { type: "string" }, target: { type: "object" }, type: { type: "string" }, body: { type: "string" }, iterationId: { type: "string" }, stageId: { type: "string" }, revision: { type: "string" } }, required: ["sessionId", "annotationId"], additionalProperties: false } },
  { name: "reconcile_review_annotations", description: "Mark anchored annotations stale when reviewed asset hashes changed.", inputSchema: { type: "object", properties: { sessionId: { type: "string" }, assets: { type: "object" } }, required: ["sessionId", "assets"], additionalProperties: false } },
  { name: "list_evidence", description: "List acceptance evidence for a feature or iteration.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" } }, required: ["featureId"], additionalProperties: false } },
  { name: "get_evidence", description: "Read one acceptance evidence record.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, evidenceId: { type: "string" }, iterationId: { type: "string" } }, required: ["featureId", "evidenceId"], additionalProperties: false } },
  { name: "create_evidence", description: "Create acceptance evidence for a feature or iteration.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, iterationId: { type: "string" }, evidence: { type: "object" }, revision: { type: "string" } }, required: ["featureId", "evidence"], additionalProperties: false } },
  { name: "update_evidence", description: "Update acceptance evidence with optimistic feature revision checking.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, evidenceId: { type: "string" }, iterationId: { type: "string" }, patch: { type: "object" }, revision: { type: "string" } }, required: ["featureId", "evidenceId", "patch"], additionalProperties: false } },
  { name: "delete_evidence", description: "Delete acceptance evidence with optimistic feature revision checking.", inputSchema: { type: "object", properties: { featureId: { type: "string" }, evidenceId: { type: "string" }, iterationId: { type: "string" }, revision: { type: "string" } }, required: ["featureId", "evidenceId"], additionalProperties: false } },
  { name: "export_agent_markdown", description: "Rebuild the overview index and agent Markdown from canonical feature folders.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
];
// Module declarations and reports are project-scoped, independent of Features.
tools.push(
  {name: "list_modules", description: "List canonical module declarations and their collection revision.", inputSchema: {type: "object", properties: {includeArchived: {type: "boolean"}}, additionalProperties: false}},
  {name: "get_module", description: "Read a module and its optimistic revision.", inputSchema: {type: "object", properties: {moduleId: {type: "string"}}, required: ["moduleId"], additionalProperties: false}},
  {name: "create_module", description: "Register a long-lived module including consumer-owned dependency assumptions.", inputSchema: {type: "object", properties: {module: {type: "object"}}, required: ["module"], additionalProperties: false}},
  {name: "replace_module", description: "Replace a module, including archive/restore lifecycle, with its exact current revision.", inputSchema: {type: "object", properties: {moduleId: {type: "string"}, module: {type: "object"}, revision: {type: "string"}}, required: ["moduleId", "module", "revision"], additionalProperties: false}},
  {name: "route_module_analysis", description: "Idempotently route an existing advisory report to explicitly associated active work. Preserves prior attention decisions; executes no checks.", inputSchema: {type: "object", properties: {analysisId: {type: "string"}}, required: ["analysisId"], additionalProperties: false}},
  {name: "analyze_module_impact", description: "Persist an advisory-only analysis against canonical declarations. Input snapshot identities are caller-supplied; no Git or commands run.", inputSchema: {type: "object", properties: {input: {type: "object"}, declarationsRevision: {type: "string"}}, required: ["input"], additionalProperties: false}},
  {name: "list_module_analyses", description: "Discover durable module impact reports even without an active Feature.", inputSchema: {type: "object", properties: {}, additionalProperties: false}},
  {name: "get_module_analysis", description: "Read historical declarations and recomputed findings with explicit declaration freshness.", inputSchema: {type: "object", properties: {analysisId: {type: "string"}, currentRevision: {type: "string"}}, required: ["analysisId"], additionalProperties: false}}
);
const toolSchemas = tools as Array<{ name: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } }>;
toolSchemas.forEach((tool) => {
  tool.inputSchema.properties = { ...(tool.inputSchema.properties ?? {}), projectId: { type: "string", description: "Project ID from list_projects when using --projects-root" } };
});
if (config.projectsRoot || projectIndex) {
  toolSchemas.filter((tool) => tool.name !== "list_projects").forEach((tool) => {
    tool.inputSchema.required = [...new Set([...(tool.inputSchema.required ?? []), "projectId"])];
  });
}
function callTool(name: string, args: unknown): ToolResult {
  if (name === "list_projects") return listProjects();
  selectProject(args);
  const scopedArgs = withoutProjectId(args);
  if (name === "list_categories") { knownFields(record(scopedArgs), []); return jsonText(currentStore().listCategories()); }
  if (name === "replace_categories") {
    const input = record(scopedArgs); knownFields(input, ["items", "revision"]);
    return jsonText(currentStore().replaceCategories({ items: input.items }, text(input.revision, "revision")));
  }
  if (name === "assign_categories") return jsonText(currentStore().assignCategories(scopedArgs));
  if (["list_modules", "get_module", "create_module", "replace_module", "analyze_module_impact", "list_module_analyses", "get_module_analysis", "route_module_analysis"].includes(name)) {
    const v = record(scopedArgs, "module tool arguments");
    const fields: Record<string, string[]> = {
      list_modules: ["includeArchived"], get_module: ["moduleId"], create_module: ["module"],
      replace_module: ["moduleId", "module", "revision"], analyze_module_impact: ["input", "declarationsRevision"],
      list_module_analyses: [], get_module_analysis: ["analysisId", "currentRevision"], route_module_analysis: ["analysisId"],
    };
    knownFields(v, fields[name]);
    const optionalRevision = (value: unknown, field: string) => value === undefined ? undefined : text(value, field);
    const modules = currentStore().modules, projectId = currentProject.id;
    if (name === "list_modules") {
      if (v.includeArchived !== undefined && typeof v.includeArchived !== "boolean") throw new RoadmapError("includeArchived must be boolean");
      return jsonText(modules.list(projectId, v.includeArchived === true));
    }
    if (name === "get_module") return jsonText(modules.get(projectId, text(v.moduleId, "moduleId")));
    if (name === "create_module") return jsonText(modules.create(projectId, v.module));
    if (name === "replace_module") return jsonText(modules.replace(projectId, text(v.moduleId, "moduleId"), v.module, text(v.revision, "revision")));
    if (name === "analyze_module_impact") return jsonText(modules.analyze(projectId, v.input, optionalRevision(v.declarationsRevision, "declarationsRevision")));
    if (name === "route_module_analysis") return jsonText(currentStore().routeModuleAnalysis(projectId, text(v.analysisId, "analysisId")));
    if (name === "list_module_analyses") return jsonText(modules.listAnalyses(projectId));
    return jsonText(modules.getAnalysis(projectId, text(v.analysisId, "analysisId"), optionalRevision(v.currentRevision, "currentRevision")));
  }
  if (name === "get_feature_relations") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().getRelations(text(v.featureId, "featureId"))); }
  if (name === "extract_iteration") { const v = scopedArgs as Record<string, unknown>; const { featureId, iterationId, revision, ...input } = v; return jsonText(currentStore().extractIteration(text(featureId, "featureId"), text(iterationId, "iterationId"), input, optionalText(revision))); }
  if (name === "list_evidence") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().listEvidence(text(v.featureId, "featureId"), optionalText(v.iterationId))); }
  if (name === "get_evidence") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().getEvidence(text(v.featureId, "featureId"), text(v.evidenceId, "evidenceId"), optionalText(v.iterationId))); }
  if (name === "create_evidence") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().createEvidence(text(v.featureId, "featureId"), v.evidence, optionalText(v.iterationId), optionalText(v.revision))); }
  if (name === "update_evidence") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().updateEvidence(text(v.featureId, "featureId"), text(v.evidenceId, "evidenceId"), v.patch, optionalText(v.iterationId), optionalText(v.revision))); }
  if (name === "delete_evidence") { const v = scopedArgs as Record<string, unknown>; return jsonText(currentStore().deleteEvidence(text(v.featureId, "featureId"), text(v.evidenceId, "evidenceId"), optionalText(v.iterationId), optionalText(v.revision))); }
  if (name === "list_features") return listFeatures(scopedArgs);
  if (name === "get_feature") return getFeature(scopedArgs);
  if (name === "append_update") return appendUpdate(scopedArgs);
  if (name === "set_stage_status") return setStageStatus(scopedArgs);
  if (name === "update_feature") return updateFeature(scopedArgs);
  if (name === "create_thread") return createThread(scopedArgs);
  if (name === "update_thread") return updateThread(scopedArgs);
  if (name === "create_changeset") return createChangeset(scopedArgs);
  if (name === "list_attentions") return listAttentions(scopedArgs);
  if (name === "acknowledge_attention") return updateAttention(scopedArgs, "acknowledged");
  if (name === "resolve_attention") return updateAttention(scopedArgs, "resolved");
  if (name === "create_handoff") return createHandoff(scopedArgs);
  if (name === "list_bus") return listBus(scopedArgs);
  if (name === "get_bus_request") return getBus(scopedArgs);
  if (name === "create_bus_request") return createBus(scopedArgs);
  if (name === "update_bus_request") return updateBus(scopedArgs);
  if (name === "delete_bus_request") return deleteBus(scopedArgs);
  if (name === "read_bus_feed") return readBusFeed(scopedArgs);
  if (name === "read_agent_bus_summary") return readAgentBusSummary(scopedArgs);
  if (name === "create_feature") return jsonText(currentStore().create(scopedArgs));
  if (name === "archive_feature" || name === "restore_feature") {
    if (!isRecord(args)) throw new RoadmapError("params object required");
    const id = text((scopedArgs as Record<string, unknown>).featureId, "featureId");
    return jsonText(name === "archive_feature" ? currentStore().archive(id) : currentStore().restore(id));
  }
  if (name === "list_review_sessions") return jsonText(currentStore().reviews.listSessions(scopedArgs as any));
  if (name === "create_review_session") return jsonText(currentStore().reviews.createSession(scopedArgs as any));
  if (name === "update_review_session") {
    const value = scopedArgs as Record<string, unknown>; const sessionId = text(value.sessionId, "sessionId"); const { revision: _revision, sessionId: _sessionId, ...patch } = value;
    return jsonText(currentStore().reviews.updateSession(sessionId, patch as any, typeof value.revision === "string" ? value.revision : undefined));
  }
  if (name === "list_review_annotations") { const value = scopedArgs as Record<string, unknown>; return jsonText(currentStore().reviews.listAnnotations(text(value.sessionId, "sessionId"))); }
  if (name === "create_review_annotation") { const value = scopedArgs as Record<string, unknown>; const sessionId = text(value.sessionId, "sessionId"); const { sessionId: _sessionId, ...input } = value; return jsonText(currentStore().reviews.createAnnotation(sessionId, input as any)); }
  if (name === "update_review_annotation") {
    const value = scopedArgs as Record<string, unknown>; const sessionId = text(value.sessionId, "sessionId"); const annotationId = text(value.annotationId, "annotationId"); const { revision: _revision, sessionId: _sessionId, annotationId: _annotationId, ...patch } = value;
    return jsonText(currentStore().reviews.updateAnnotation(sessionId, annotationId, patch as any, typeof value.revision === "string" ? value.revision : undefined));
  }
  if (name === "reconcile_review_annotations") {
    const value = scopedArgs as Record<string, unknown>; const assets = value.assets;
    if (!assets || typeof assets !== "object" || Array.isArray(assets)) throw new RoadmapError("assets must be an object");
    return jsonText(currentStore().reviews.reconcileAnnotations(text(value.sessionId, "sessionId"), assets as Record<string, string>));
  }  if (name === "export_agent_markdown") { currentStore().reindex(); return plainText("Rebuilt docs/roadmap.json and docs/roadmap.md"); }
  throw new RoadmapError(`unknown tool: ${name}`);
}

function projectResources(project: RoadmapProject) {
  const roadmap = project.store.read();
  const prefix = `roadmap://projects/${encodeURIComponent(project.id)}`;
  return [
    { uri: `${prefix}/roadmap`, name: `${project.name} Roadmap JSON`, mimeType: "application/json" },
    { uri: `${prefix}/roadmap/agent`, name: `${project.name} Agent Roadmap Markdown`, mimeType: "text/markdown" },
    { uri: `${prefix}/bus/agent-summary`, name: `${project.name} Agent Bus Startup Summary`, mimeType: "application/json" },
    ...roadmap.features.map((feature) => ({ uri: `${prefix}/features/${encodeURIComponent(feature.id)}`, name: `${project.name}: ${feature.title}`, mimeType: "application/json" })),
    ...roadmap.features.map((feature) => ({ uri: `${prefix}/features/${encodeURIComponent(feature.id)}/agent-brief`, name: `${project.name}: ${feature.title} Agent Brief`, mimeType: "text/markdown" })),
  ];
}

function resourcesList() {
  if (config.projectsRoot) return { resources: projects.flatMap(projectResources) };
  return { resources: projectResources(currentProject).map((resource) => ({ ...resource, uri: resource.uri.replace(/^roadmap:\/\/projects\/[^/]+/, "roadmap://") })) };
}

function resourceRead(uri: string) {
  let project = currentProject;
  let resourceUri = uri;
  const scoped = uri.match(/^roadmap:\/\/projects\/([^/]+)(\/.*)$/);
  if (scoped) {
    const projectId = decodeURIComponent(scoped[1]);
    project = projectMap.get(projectId) ?? (() => { throw new RoadmapError(`Unknown roadmap project: ${projectId}`, 404, "not_found"); })();
    resourceUri = `roadmap://${scoped[2].replace(/^\//, "")}`;
  }
  const roadmap = project.store.read();
  if (resourceUri === "roadmap://roadmap") {
    return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(roadmap, null, 2) }] };
  }
  if (resourceUri === "roadmap://roadmap/agent") {
    return { contents: [{ uri, mimeType: "text/markdown", text: project.store.readMarkdown() }] };
  }
  if (resourceUri === "roadmap://bus/agent-summary") {
    return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(project.store.readAgentBusSummary(), null, 2) }] };
  }

  const featureMatch = resourceUri.match(/^roadmap:\/\/features\/([^/]+)(\/agent-brief)?$/);
  if (!featureMatch) throw new Error(`unknown resource: ${uri}`);
  const feature = findFeature(roadmap, decodeURIComponent(featureMatch[1]));
  if (featureMatch[2]) {
    return { contents: [{ uri, mimeType: "text/markdown", text: agentBrief(feature, project.store) }] };
  }
  return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(feature, null, 2) }] };
}

async function handleRequest(request: JsonRpcRequest): Promise<void> {
  try {
    if (request.method === "initialize") {
      respond(request.id, {
        protocolVersion: "2024-11-05",
        capabilities: { resources: {}, tools: {} },
        serverInfo: { name: "lumen-roadmap", version: "0.1.0" },
      });
      return;
    }
    if (request.method === "notifications/initialized") return;
    if (request.method === "tools/list") {
      respond(request.id, { tools });
      return;
    }
    if (request.method === "tools/call") {
      if (!isRecord(request.params)) throw new Error("params object required");
      try {
        respond(request.id, callTool(text(request.params.name, "name"), request.params.arguments ?? {}));
      } catch (error) {
        respond(request.id, { ...plainText(error instanceof Error ? error.message : "Tool failed"), isError: true });
      }
      return;
    }
    if (request.method === "resources/list") {
      respond(request.id, resourcesList());
      return;
    }
    if (request.method === "resources/read") {
      if (!isRecord(request.params)) throw new Error("params object required");
      respond(request.id, resourceRead(text(request.params.uri, "uri")));
      return;
    }
    respond(request.id, {});
  } catch (err) {
    fail(request.id, err);
  }
}

function parseContentLengthMessages(messages: JsonRpcRequest[]): boolean {
  const headerEnd = indexOfHeaderEnd(buffer);
  if (headerEnd === -1) return false;

  const header = decoder.decode(buffer.slice(0, headerEnd));
  const match = header.match(/Content-Length:\s*(\d+)/i);
  if (!match) throw new Error("missing Content-Length header");

  const length = Number(match[1]);
  const bodyStart = headerEnd + 4;
  if (buffer.byteLength < bodyStart + length) return false;

  const body = decoder.decode(buffer.slice(bodyStart, bodyStart + length));
  buffer = buffer.slice(bodyStart + length);
  responseFraming = "content-length";
  messages.push(JSON.parse(body) as JsonRpcRequest);
  return true;
}

function parseNdjsonMessage(messages: JsonRpcRequest[]): boolean {
  const lineEnd = buffer.indexOf(10);
  if (lineEnd === -1) return false;

  const lineBytes = buffer.slice(0, lineEnd);
  buffer = buffer.slice(lineEnd + 1);
  const line = decoder.decode(lineBytes).trim();
  if (!line) return true;

  responseFraming = "ndjson";
  messages.push(JSON.parse(line) as JsonRpcRequest);
  return true;
}

function readMessages(): JsonRpcRequest[] {
  const messages: JsonRpcRequest[] = [];
  while (true) {
    if (buffer.length === 0) return messages;

    const prefix = decoder.decode(buffer.slice(0, Math.min(buffer.byteLength, 15)));
    const parsed = prefix.toLowerCase().startsWith("content-length:")
      ? parseContentLengthMessages(messages)
      : parseNdjsonMessage(messages);

    if (!parsed) return messages;
  }
}

const reader = Bun.stdin.stream().getReader();
while (true) {
  const chunk = await reader.read();
  if (chunk.done) break;
  buffer = appendBytes(buffer, chunk.value);
  for (const message of readMessages()) {
    await handleRequest(message);
  }
}





