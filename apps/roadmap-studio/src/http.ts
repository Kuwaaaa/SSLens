import { projectModuleGraph } from "./roadmap/module-graph.ts";
import { graphAsset } from "./graph/assets.ts";
import { realpathSync } from "node:fs";
import { projectDescriptor, type RoadmapProject } from "./projects.ts";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import {
  FEATURE_STATUSES, STAGE_STATUSES, RoadmapError, featureRevision, projectIndex, record,
  summarizeFeature, contextRevision, type RoadmapStore, type RoadmapFeature,
} from "./data.ts";

type RoadmapErrorLike = { message: string; status: number; code: string };
function isRoadmapError(error: unknown): error is RoadmapErrorLike {
  return error instanceof RoadmapError || (typeof error === "object" && error !== null && typeof (error as { message?: unknown }).message === "string" && typeof (error as { status?: unknown }).status === "number" && typeof (error as { code?: unknown }).code === "string");
}

const MAX_BODY_BYTES = 256 * 1024;
const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
};
function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
}
function method(req: Request, allowed: string[]): Response | undefined {
  return allowed.includes(req.method) ? undefined : json({ error: "Method not allowed", code: "method_not_allowed" }, 405, { Allow: allowed.join(", ") });
}
async function readBody(req: Request) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new RoadmapError("Content-Type must be application/json", 415, "unsupported_media_type");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new RoadmapError("Body exceeds 256 KiB", 413, "body_too_large");
  const reader = req.body?.getReader();
  if (!reader) throw new RoadmapError("JSON body required", 400, "invalid_json");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new RoadmapError("Body exceeds 256 KiB", 413, "body_too_large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return record(JSON.parse(new TextDecoder().decode(bytes)), "request body"); }
  catch (error) { if (error instanceof RoadmapError) throw error; throw new RoadmapError("Invalid JSON body", 400, "invalid_json"); }
}
function featureResponse(feature: ReturnType<RoadmapStore["get"]>, status = 200) {
  return json(feature, status, { ETag: featureRevision(feature), ...(status === 201 ? { Location: `/api/roadmap/features/${feature.id}` } : {}) });
}

// Transport-only adapter. Domain rules and persistence live in the Roadmap module.
export function createRoadmapHandler(store: any, docsDirectory: string, projects: RoadmapProject[] = []) {
  const docsRoot = resolve(docsDirectory);
  const projectMap = new Map(projects.map(project => [project.id, project]));
  return async (req: Request): Promise<Response> => {
    try {
      const url = new URL(req.url);
      if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new RoadmapError("Local host required", 403, "forbidden_host");
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin) throw new RoadmapError("Cross-origin access is not allowed", 403, "forbidden_origin");
      if (req.headers.get("sec-fetch-site") === "cross-site") throw new RoadmapError("Cross-site access is not allowed", 403, "forbidden_origin");
      const pathname = url.pathname;
      if (pathname.startsWith('/roadmap-assets/')) {
        const failure = method(req, ['GET', 'HEAD']); if (failure) return failure;
        const name = pathname.slice('/roadmap-assets/'.length), asset = await graphAsset(name);
        if (!asset) return new Response('Not found', { status: 404 });
        return new Response(req.method === 'HEAD' ? null : asset, { headers: { 'Content-Type': name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (pathname === "/api/roadmap/projects") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json(projects.length ? projects.map(projectDescriptor) : [{ id: "default", name: "Current project", header: { eyebrow: "Roadmap", title: "What is becoming next.", lede: "A readable view of the current project work." }, projectRoot: docsRoot.replace(/[\\/]docs$/, ""), docsRoot }]);
      }
      const projectId = url.searchParams.get("project");
      const selectedProject = projectId ? projectMap.get(projectId) : undefined;
      if (projectId && !selectedProject && !(projectId === "default" && !projects.length)) throw new RoadmapError(`Unknown roadmap project: ${projectId}`, 404, "not_found");
      const activeStore = selectedProject?.store ?? store;
      const activeDocsRoot = selectedProject?.docsRoot ?? docsRoot;
      // The HTML shell is the Roadmap Studio application, so it must stay shared
      // across projects. Project docs only provide project-scoped data/documents.
      const staticShellRoot = docsRoot;
      if (pathname === "/api/roadmap") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        const data = activeStore.read(); const index = projectIndex(data); return json({ ...index, categoryRevision: activeStore.listCategories?.().revision, categoryFeatureRevisions: Object.fromEntries(data.features.map((feature: RoadmapFeature) => [feature.id, featureRevision(feature)])), features: index.features.filter(feature => !feature.archivedAt), project: selectedProject ? projectDescriptor(selectedProject) : { id: "default", name: "Current project", header: { eyebrow: "Roadmap", title: "What is becoming next.", lede: "A readable view of the current project work." } }, attentions: activeStore.listAttentions({ status: "open" }), handoffs: activeStore.readHandoffs().sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8) });
      }
      if (pathname === "/api/roadmap/categories" || pathname === "/api/roadmap/categories/assign") {
        if (projects.length && !projectId) throw new RoadmapError("project is required for category APIs", 400, "project_required");
        if (!activeStore.listCategories) throw new RoadmapError("Category operations require the current Roadmap Studio store", 501, "unsupported_store");
        if (pathname.endsWith("/assign")) {
          const failure = method(req, ["POST"]); if (failure) return failure;
          return json(activeStore.assignCategories(await readBody(req)));
        }
        const failure = method(req, ["GET", "PUT"]); if (failure) return failure;
        const result = req.method === "GET" ? activeStore.listCategories() : activeStore.replaceCategories(await readBody(req), req.headers.get("if-match") ?? undefined);
        return json(result, 200, { ETag: result.revision });
      }
      if (pathname === "/api/roadmap/agent") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return new Response(activeStore.readMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
      }
      if (pathname === "/api/roadmap/template") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json({ projectRegistration: { required: ["id", "name", "projectRoot", "header"], header: { required: ["eyebrow", "title", "lede"] } }, required: ["id", "title", "status", "summary"], kinds: ["feature", "program"], relationships: { categoryId: "One project-local primary category id; null clears membership", programId: "Same-project program id; null detaches", origin: "Immutable source featureId and optional iterationId" }, statuses: FEATURE_STATUSES, stageStatuses: STAGE_STATUSES,
          example: { id: "example-feature", title: "Example feature", status: "planned", summary: "The user-facing outcome of this feature.", images: [{ src: "./roadmap/features/example-feature/assets/screenshot.png", alt: "Describe the feature screenshot", caption: "Optional caption" }], nextActions: [] } });
      }
      if (pathname === "/api/roadmap/modules" || pathname === "/api/roadmap/module-analyses" || /^\/api\/roadmap\/(modules|module-analyses)\/[^/]+$/.test(pathname) || /^\/api\/roadmap\/module-analyses\/[^/]+\/route$/.test(pathname)) {
        if (projects.length && !projectId) throw new RoadmapError("project is required for module APIs", 400, "project_required");
        const scope = selectedProject?.id ?? "default";
        const modules = activeStore.modules;
        if (pathname === "/api/roadmap/modules/graph") {
          const failure = method(req, ["GET"]); if (failure) return failure;
          const archived = url.searchParams.get("includeArchived");
          if (archived !== null && !["true", "false"].includes(archived)) throw new RoadmapError("includeArchived must be true or false");
          const result = modules.list(scope, true);
          return json({...projectModuleGraph(scope, result.items, archived === "true"), declarationsRevision: result.revision}, 200, {ETag: result.revision});
        }
        if (pathname === "/api/roadmap/modules") {
          const failure = method(req, ["GET", "POST"]); if (failure) return failure;
          if (req.method === "POST") { const result = modules.create(scope, await readBody(req)); return json(result, 201, {ETag: result.revision}); }
          const archived = url.searchParams.get("includeArchived");
          if (archived !== null && !["true", "false"].includes(archived)) throw new RoadmapError("includeArchived must be true or false");
          const result = modules.list(scope, archived === "true"); return json(result, 200, {ETag: result.revision});
        }
        if (pathname === "/api/roadmap/module-analyses") {
          const failure = method(req, ["GET", "POST"]); if (failure) return failure;
          if (req.method === "GET") return json(modules.listAnalyses(scope));
          return json(modules.analyze(scope, await readBody(req), req.headers.get("if-match") ?? undefined), 201);
        }
        if (/^\/api\/roadmap\/module-analyses\/[^/]+\/route$/.test(pathname)) {
          const failure = method(req, ["POST"]); if (failure) return failure;
          let analysisId: string;
          try { analysisId = decodeURIComponent(pathname.split("/").at(-2)!); } catch { throw new RoadmapError("Invalid path encoding", 400, "invalid_path"); }
          return json(activeStore.routeModuleAnalysis(scope, analysisId));
        }
        let id: string;
        try { id = decodeURIComponent(pathname.split("/").at(-1)!); }
        catch { throw new RoadmapError("Invalid path encoding", 400, "invalid_path"); }
        if (pathname.startsWith("/api/roadmap/module-analyses/")) {
          const failure = method(req, ["GET"]); if (failure) return failure;
          return json(modules.getAnalysis(scope, id, url.searchParams.get("currentRevision") ?? undefined));
        }
        const failure = method(req, ["GET", "PUT"]); if (failure) return failure;
        if (req.method === "PUT") {
          const revision = req.headers.get("if-match");
          if (!revision) throw new RoadmapError("If-Match is required", 428, "revision_required");
          const result = modules.replace(scope, id, await readBody(req), revision); return json(result, 200, {ETag: result.revision});
        }
        const result = modules.get(scope, id); return json(result, 200, {ETag: result.revision});
      }
      if (pathname === "/api/roadmap/features") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") return featureResponse(activeStore.create(await readBody(req)), 201);
        const archived = url.searchParams.get("includeArchived");
        if (archived !== null && !["true", "false"].includes(archived)) throw new RoadmapError("includeArchived must be true or false");
        const allFeatures = activeStore.read().features;
        const items = activeStore.list({ status: url.searchParams.get("status") ?? undefined, includeArchived: archived === "true" }).map((feature: RoadmapFeature) => summarizeFeature(feature, allFeatures));
        return json({ total: items.length, items });
      }
      if (pathname === "/api/roadmap/threads") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") { const thread = activeStore.createThread(await readBody(req)); return json(thread, 201, { ETag: contextRevision(thread), Location: `/api/roadmap/threads/${thread.id}` }); }
        return json(activeStore.readThreads());
      }
      const threadMatch = pathname.match(/^\/api\/roadmap\/threads\/([^/]+)$/);
      if (threadMatch) {
        const id = decodeURIComponent(threadMatch[1]); const failure = method(req, ["GET", "PATCH"]); if (failure) return failure;
        if (req.method === "GET") { const thread = activeStore.readThreads().find((item: any) => item.id === id); if (!thread) throw new RoadmapError("Thread not found", 404, "not_found"); return json(thread, 200, { ETag: contextRevision(thread) }); }
        const thread = activeStore.updateThread(id, await readBody(req), req.headers.get("if-match") ?? undefined); return json(thread, 200, { ETag: contextRevision(thread) });
      }
      if (pathname === "/api/roadmap/changesets") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") { const result = activeStore.createChangeset(await readBody(req)); return json(result, 201); }
        return json(activeStore.readChangesets());
      }
      if (pathname === "/api/roadmap/events") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") return json(activeStore.recordProjectEvent(await readBody(req)), 201);
        return json(activeStore.listEvents());
      }
      if (pathname === "/api/roadmap/attentions") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json(activeStore.listAttentions({ featureId: url.searchParams.get("featureId") ?? undefined, status: url.searchParams.get("status") ?? undefined }));
      }
      const attentionMatch = pathname.match(/^\/api\/roadmap\/attentions\/([^/]+)\/(acknowledge|review|resolve|dismiss)$/);
      if (attentionMatch) {
        const failure = method(req, ["POST"]); if (failure) return failure;
        const status = ({ acknowledge: "acknowledged", review: "reviewing", resolve: "resolved", dismiss: "dismissed" } as const)[attentionMatch[2] as "acknowledge" | "review" | "resolve" | "dismiss"];
        const attention = activeStore.updateAttention(decodeURIComponent(attentionMatch[1]), status, req.headers.get("if-match") ?? undefined); return json(attention, 200, { ETag: contextRevision(attention) });
      }
      if (pathname === "/api/roadmap/handoffs") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") { const handoff = activeStore.createHandoff(await readBody(req)); return json(handoff, 201, { ETag: contextRevision(handoff), Location: `/api/roadmap/handoffs/${handoff.id}` }); }
        return json(activeStore.readHandoffs());
      }
      const evidenceMatch = pathname.match(/^\/api\/roadmap\/features\/([^/]+)(?:\/iterations\/([^/]+))?\/evidence(?:\/([^/]+))?$/);
      if (evidenceMatch) {
        const featureId = decodeURIComponent(evidenceMatch[1]);
        const pathIterationId = evidenceMatch[2] ? decodeURIComponent(evidenceMatch[2]) : undefined;
        const evidenceId = evidenceMatch[3] ? decodeURIComponent(evidenceMatch[3]) : undefined;
        const queryIterationId = url.searchParams.get("iteration") ?? undefined;
        if (pathIterationId && queryIterationId && pathIterationId !== queryIterationId) throw new RoadmapError("Iteration path and query parameter disagree", 400, "invalid_path");
        const iterationId = pathIterationId ?? queryIterationId;
        const revision = req.headers.get("if-match") ?? undefined;
        if (!evidenceId) {
          const failure = method(req, ["GET", "POST"]); if (failure) return failure;
          if (req.method === "GET") return json(activeStore.listEvidence(featureId, iterationId));
          const value = activeStore.createEvidence(featureId, await readBody(req), iterationId, revision);
          return json(value, 201, { ETag: contextRevision(value), Location: `${pathname}/${encodeURIComponent(value.id)}${iterationId ? `?iteration=${encodeURIComponent(iterationId)}` : ""}` });
        }
        const failure = method(req, ["GET", "PATCH", "DELETE"]); if (failure) return failure;
        if (req.method === "GET") { const value = activeStore.getEvidence(featureId, evidenceId, iterationId); return json(value, 200, { ETag: contextRevision(value) }); }
        if (req.method === "DELETE") { const value = activeStore.deleteEvidence(featureId, evidenceId, iterationId, revision); return json(value, 200, { ETag: contextRevision(value) }); }
        const value = activeStore.updateEvidence(featureId, evidenceId, await readBody(req), iterationId, revision);
        return json(value, 200, { ETag: contextRevision(value) });
      }
      const relationsMatch = pathname.match(/^\/api\/roadmap\/features\/([^/]+)\/relations$/);
      if (relationsMatch) {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json(activeStore.getRelations(decodeURIComponent(relationsMatch[1])));
      }
      const extractMatch = pathname.match(/^\/api\/roadmap\/features\/([^/]+)\/iterations\/([^/]+)\/extract$/);
      if (extractMatch) {
        const failure = method(req, ["POST"]); if (failure) return failure;
        return featureResponse(activeStore.extractIteration(decodeURIComponent(extractMatch[1]), decodeURIComponent(extractMatch[2]), await readBody(req), req.headers.get("if-match") ?? undefined), 201);
      }
      const iterationMatch = pathname.match(/^\/api\/roadmap\/features\/([^/]+)\/iterations(?:\/([^/]+))?$/);
      if (iterationMatch) {
        const featureId = decodeURIComponent(iterationMatch[1]);
        const iterationId = iterationMatch[2] ? decodeURIComponent(iterationMatch[2]) : undefined;
        if (!iterationId) {
          const failure = method(req, ["GET", "POST"]); if (failure) return failure;
          if (req.method === "POST") { const value = activeStore.createIteration(featureId, await readBody(req), req.headers.get("if-match") ?? undefined); return json(value, 201, { ETag: contextRevision(value) }); }
          return json(activeStore.listIterations(featureId));
        }
        const failure = method(req, ["GET", "PATCH"]); if (failure) return failure;
        if (req.method === "GET") return json(activeStore.getIteration(featureId, iterationId), 200, { ETag: contextRevision(activeStore.getIteration(featureId, iterationId)) });
        const value = activeStore.updateIteration(featureId, iterationId, await readBody(req), req.headers.get("if-match") ?? undefined); return json(value, 200, { ETag: contextRevision(value) });
      }
      if (pathname === "/api/roadmap/reviews/sessions") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") { const value = activeStore.reviews.createSession(await readBody(req) as any); return json(value, 201, { ETag: value.revision, Location: `/api/roadmap/reviews/sessions/${value.id}` }); }
        return json(activeStore.reviews.listSessions({ featureId: url.searchParams.get("featureId") ?? undefined, iterationId: url.searchParams.get("iterationId") ?? undefined, stageId: url.searchParams.get("stageId") ?? undefined }));
      }
      const reviewSessionMatch = pathname.match(/^\/api\/roadmap\/reviews\/sessions\/([^/]+)$/);
      if (reviewSessionMatch) {
        const id = decodeURIComponent(reviewSessionMatch[1]); const failure = method(req, ["GET", "PATCH", "DELETE"]); if (failure) return failure;
        if (req.method === "GET") { const value = activeStore.reviews.getSession(id); return json(value, 200, { ETag: value.revision }); }
        if (req.method === "DELETE") { activeStore.reviews.deleteSession(id, req.headers.get("if-match") ?? undefined); return new Response(null, { status: 204 }); }
        const value = activeStore.reviews.updateSession(id, await readBody(req), req.headers.get("if-match") ?? undefined); return json(value, 200, { ETag: value.revision });
      }
      const reviewAnnotationsPath = pathname.match(/^\/api\/roadmap\/reviews\/sessions\/([^/]+)\/annotations(?:\/([^/]+))?$/);
      if (reviewAnnotationsPath) {
        const sessionId = decodeURIComponent(reviewAnnotationsPath[1]); const annotationId = reviewAnnotationsPath[2] ? decodeURIComponent(reviewAnnotationsPath[2]) : undefined;
        if (annotationId === "reconcile") {
          const failure = method(req, ["POST"]); if (failure) return failure;
          const body = await readBody(req) as any;
          if (!body || typeof body.assets !== "object" || Array.isArray(body.assets)) throw new RoadmapError("assets must be an object", 422, "invalid_assets");
          return json(activeStore.reviews.reconcileAnnotations(sessionId, body.assets));
        }
        if (!annotationId) {
          const failure = method(req, ["GET", "POST"]); if (failure) return failure;
          if (req.method === "POST") { const value = activeStore.reviews.createAnnotation(sessionId, await readBody(req) as any); return json(value, 201, { ETag: value.revision }); }
          return json(activeStore.reviews.listAnnotations(sessionId));
        }
        const failure = method(req, ["GET", "PATCH", "DELETE"]); if (failure) return failure;
        if (req.method === "GET") { const value = activeStore.reviews.getAnnotation(sessionId, annotationId); return json(value, 200, { ETag: value.revision }); }
        if (req.method === "DELETE") { activeStore.reviews.deleteAnnotation(sessionId, annotationId, req.headers.get("if-match") ?? undefined); return new Response(null, { status: 204 }); }
        const value = activeStore.reviews.updateAnnotation(sessionId, annotationId, await readBody(req), req.headers.get("if-match") ?? undefined); return json(value, 200, { ETag: value.revision });
      }
      const notesMatch = pathname.match(/^\/api\/roadmap\/features\/([^/]+)\/notes(?:\/([^/]+))?$/);
      if (notesMatch) {
        const featureId = decodeURIComponent(notesMatch[1]); const noteId = notesMatch[2] ? decodeURIComponent(notesMatch[2]) : undefined;
        if (!noteId) { const failure = method(req, ["GET", "POST"]); if (failure) return failure; if (req.method === "GET") return json(activeStore.listFeatureNotes(featureId)); const value = activeStore.createFeatureNote(featureId, await readBody(req)); return json(value, 201, { ETag: contextRevision(value), Location: `/api/roadmap/features/${featureId}/notes/${value.id}` }); }
        const failure = method(req, ["PATCH", "DELETE"]); if (failure) return failure; const revision = req.headers.get("if-match") ?? undefined;
        if (req.method === "DELETE") { activeStore.deleteFeatureNote(featureId, noteId, revision); return new Response(null, { status: 204 }); }
        const value = activeStore.updateFeatureNote(featureId, noteId, await readBody(req), revision); return json(value, 200, { ETag: contextRevision(value) });
      }
      if (pathname === "/api/roadmap/bus") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") { const value = activeStore.createBus(await readBody(req)); return json(value, 201, { ETag: contextRevision(value), Location: `/api/roadmap/bus/${value.id}` }); }
        return json(activeStore.listBus({ targetFeatureId: url.searchParams.get("targetFeatureId") ?? undefined, sourceFeatureId: url.searchParams.get("sourceFeatureId") ?? undefined }));
      }
      if (pathname === "/api/roadmap/bus/feed") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json(activeStore.readBusFeed({
          since: url.searchParams.get("since") ?? undefined,
          targetFeatureId: url.searchParams.get("targetFeatureId") ?? undefined,
          sourceFeatureId: url.searchParams.get("sourceFeatureId") ?? undefined,
          limit: Number(url.searchParams.get("limit") ?? 50),
        }));
      }
      if (pathname === "/api/roadmap/bus/agent-summary") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json(activeStore.readAgentBusSummary({
          featureId: url.searchParams.get("featureId") ?? undefined,
          limit: Number(url.searchParams.get("limit") ?? 50),
        }));
      }
      const busMatch = pathname.match(/^\/api\/roadmap\/bus\/([^/]+)$/);
      if (busMatch) { const id = decodeURIComponent(busMatch[1]); const failure = method(req, ["GET", "PATCH", "DELETE"]); if (failure) return failure; if (req.method === "GET") { const value = activeStore.getBus(id); return json(value, 200, { ETag: contextRevision(value) }); } const revision = req.headers.get("if-match") ?? undefined; if (req.method === "DELETE") { activeStore.deleteBus(id, revision); return new Response(null, { status: 204 }); } const value = activeStore.updateBus(id, await readBody(req), revision); return json(value, 200, { ETag: contextRevision(value) }); }
      const match = pathname.match(/^\/api\/roadmap\/features\/([^/]+)(?:\/(archive|restore|updates|note|stages)(?:\/([^/]+))?)?$/);
      if (match) {
        let id: string; let stageId: string | undefined;
        try { id = decodeURIComponent(match[1]); stageId = match[3] ? decodeURIComponent(match[3]) : undefined; }
        catch { throw new RoadmapError("Invalid path encoding", 400, "invalid_path"); }
        const action = match[2]; const revision = req.headers.get("if-match") ?? undefined;
        const allowed = !action ? ["GET", "PATCH", "DELETE"] : action === "note" ? ["GET"] : action === "stages" && stageId ? ["PUT"] : ["archive", "restore", "updates"].includes(action) && !stageId ? ["POST"] : [];
        if (!allowed.length) return json({ error: "Not found", code: "not_found" }, 404);
        const failure = method(req, allowed); if (failure) return failure;
        if (!action) {
          if (req.method === "GET") return featureResponse(activeStore.get(id));
          if (req.method === "DELETE") return featureResponse(activeStore.archive(id, revision)); // reversible removal
          return featureResponse(activeStore.patch(id, await readBody(req), revision));
        }
        if (action === "archive") return featureResponse(activeStore.archive(id, revision));
        if (action === "restore") return featureResponse(activeStore.restore(id, revision));
        if (action === "updates") return featureResponse(activeStore.appendUpdate(id, await readBody(req), revision));
        if (action === "stages" && stageId) return featureResponse(activeStore.setStage(id, stageId, await readBody(req), revision));
        return new Response(activeStore.readNote(id), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
      }
      if (pathname.startsWith("/api/")) return json({ error: "Not found", code: "not_found" }, 404);
      const failure = method(req, ["GET", "HEAD"]); if (failure) return failure;
      let decoded: string;
      try { decoded = decodeURIComponent(pathname === "/" ? "/roadmap.html" : pathname); }
      catch { throw new RoadmapError("Invalid path encoding", 400, "invalid_path"); }
      const staticRoot = decoded.endsWith(".html") ? staticShellRoot : activeDocsRoot;
      const target = resolve(staticRoot, decoded.replace(/^\/+/, ""));
      const path = relative(staticRoot, target);
      if (isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`) || path.split(/[\\/]/).some(part => part.startsWith("."))) throw new RoadmapError("Forbidden path", 403, "forbidden_path");
      const type = contentTypes[extname(target)];
      if (!type) return new Response("Not found", { status: 404 });
      const file = Bun.file(target);
      if (!(await file.exists())) return new Response("Not found", { status: 404 });
      const realPath = relative(realpathSync(staticRoot), realpathSync(target));
      if (isAbsolute(realPath) || realPath === ".." || realPath.startsWith(`..${sep}`)) throw new RoadmapError("Forbidden path", 403, "forbidden_path");
      return new Response(req.method === "HEAD" ? null : file, { headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      if (isRoadmapError(error)) return json({ error: error.message, code: error.code }, error.status);
      console.error("Roadmap request failed:", error);
      return json({ error: "Roadmap storage failed. Check the local server log.", code: "storage_error" }, 500);
    }
  };
}



