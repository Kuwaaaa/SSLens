import { realpathSync } from "node:fs";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import {
  FEATURE_STATUSES, STAGE_STATUSES, RoadmapError, featureRevision, projectIndex, record,
  summarizeFeature, type RoadmapStore,
} from "./roadmap-data.ts";

const MAX_BODY_BYTES = 256 * 1024;
const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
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
export function createRoadmapHandler(store: RoadmapStore, docsDirectory: string) {
  const docsRoot = resolve(docsDirectory);
  return async (req: Request): Promise<Response> => {
    try {
      const url = new URL(req.url);
      if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new RoadmapError("Local host required", 403, "forbidden_host");
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin) throw new RoadmapError("Cross-origin access is not allowed", 403, "forbidden_origin");
      if (req.headers.get("sec-fetch-site") === "cross-site") throw new RoadmapError("Cross-site access is not allowed", 403, "forbidden_origin");
      const pathname = url.pathname;
      if (pathname === "/api/roadmap") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        const data = store.read(); return json(projectIndex({ ...data, features: data.features.filter(feature => !feature.archivedAt) }));
      }
      if (pathname === "/api/roadmap/agent") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return new Response(store.readMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
      }
      if (pathname === "/api/roadmap/template") {
        const failure = method(req, ["GET"]); if (failure) return failure;
        return json({ required: ["id", "title", "status", "summary"], statuses: FEATURE_STATUSES, stageStatuses: STAGE_STATUSES,
          example: { id: "example-feature", title: "Example feature", status: "planned", summary: "The user-facing outcome of this feature.", nextActions: [] } });
      }
      if (pathname === "/api/roadmap/features") {
        const failure = method(req, ["GET", "POST"]); if (failure) return failure;
        if (req.method === "POST") return featureResponse(store.create(await readBody(req)), 201);
        const archived = url.searchParams.get("includeArchived");
        if (archived !== null && !["true", "false"].includes(archived)) throw new RoadmapError("includeArchived must be true or false");
        const items = store.list({ status: url.searchParams.get("status") ?? undefined, includeArchived: archived === "true" }).map(summarizeFeature);
        return json({ total: items.length, items });
      }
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
          if (req.method === "GET") return featureResponse(store.get(id));
          if (req.method === "DELETE") return featureResponse(store.archive(id, revision)); // reversible removal
          return featureResponse(store.patch(id, await readBody(req), revision));
        }
        if (action === "archive") return featureResponse(store.archive(id, revision));
        if (action === "restore") return featureResponse(store.restore(id, revision));
        if (action === "updates") return featureResponse(store.appendUpdate(id, await readBody(req), revision));
        if (action === "stages" && stageId) return featureResponse(store.setStage(id, stageId, await readBody(req), revision));
        return new Response(store.readNote(id), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
      }
      if (pathname.startsWith("/api/")) return json({ error: "Not found", code: "not_found" }, 404);
      const failure = method(req, ["GET", "HEAD"]); if (failure) return failure;
      let decoded: string;
      try { decoded = decodeURIComponent(pathname === "/" ? "/roadmap.html" : pathname); }
      catch { throw new RoadmapError("Invalid path encoding", 400, "invalid_path"); }
      const target = resolve(docsRoot, decoded.replace(/^\/+/, ""));
      const path = relative(docsRoot, target);
      if (isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`) || path.split(/[\\/]/).some(part => part.startsWith("."))) throw new RoadmapError("Forbidden path", 403, "forbidden_path");
      const type = contentTypes[extname(target)];
      if (!type) return new Response("Not found", { status: 404 });
      const file = Bun.file(target);
      if (!(await file.exists())) return new Response("Not found", { status: 404 });
      const realPath = relative(realpathSync(docsRoot), realpathSync(target));
      if (isAbsolute(realPath) || realPath === ".." || realPath.startsWith(`..${sep}`)) throw new RoadmapError("Forbidden path", 403, "forbidden_path");
      return new Response(req.method === "HEAD" ? null : file, { headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      if (error instanceof RoadmapError) return json({ error: error.message, code: error.code }, error.status);
      console.error("Roadmap request failed:", error);
      return json({ error: "Roadmap storage failed. Check the local server log.", code: "storage_error" }, 500);
    }
  };
}
