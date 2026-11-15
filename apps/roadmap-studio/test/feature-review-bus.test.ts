import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRoadmapStore, contextRevision, featureRevision } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";

let root = "";
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = ""; });

describe("feature review and roadmap bus", () => {
  test("persists priority, feature notes, and cross-feature requests", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-review-bus-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "source", title: "Source", status: "ongoing", summary: "Source feature", priority: "high" });
    store.create({ id: "target", title: "Target", status: "planned", summary: "Target feature" });
    expect(store.get("source").priority).toBe("high");
    const note = store.createFeatureNote("target", { body: "Please preserve the handoff context.", authorType: "human" });
    expect(store.listFeatureNotes("target")[0].body).toContain("handoff");
    expect(store.updateFeatureNote("target", note.id, { status: "resolved" }, contextRevision(note)).status).toBe("resolved");
    const request = store.createBus({ sourceFeatureId: "source", targetFeatureId: "target", title: "Coordinate contract change", body: "Review the shared contract.", priority: "urgent", authorType: "agent" });
    const projectRequest = store.createBus({ targetFeatureId: "__project__", title: "Project-wide review", body: "Review the shared direction.", authorType: "human" });
    expect(store.getBus(projectRequest.id).targetFeatureId).toBe("__project__");
    expect(store.listBus({ targetFeatureId: "__project__" })).toHaveLength(1);
    expect(store.listBus({ targetFeatureId: "target" })[0].status).toBe("open");
    expect(store.updateBus(request.id, { status: "in-progress" }, contextRevision(request)).status).toBe("in-progress");
    const firstFeed = store.readBusFeed();
    expect(firstFeed.changed).toBe(true);
    expect(firstFeed.requests[0].id).toBe(request.id);
    expect(store.readBusFeed({ since: firstFeed.revision }).changed).toBe(false);
    expect(store.readAgentBusSummary({ featureId: "target" }).activeCount).toBe(1);
    expect(() => store.updateBus(request.id, { status: "completed" }, contextRevision(request))).toThrow();
  });

  test("exposes project-scoped note and bus routes with revision headers", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-review-http-"));
    const docs = join(root, "docs"); const store = createRoadmapStore(docs);
    store.create({ id: "source", title: "Source", status: "ongoing", summary: "Source" });
    store.create({ id: "target", title: "Target", status: "planned", summary: "Target" });
    const handler = createRoadmapHandler(store, docs);
    const request = async (path: string, method = "GET", body?: unknown, headers?: HeadersInit) => handler(new Request(`http://127.0.0.1:4177${path}`, { method, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(headers || {}) }, body: body === undefined ? undefined : JSON.stringify(body) }));
    const noteResponse = await request("/api/roadmap/features/source/notes", "POST", { body: "Follow up", authorType: "human" });
    expect(noteResponse.status).toBe(201);
    expect((await request("/api/roadmap/features/source/notes")).status).toBe(200);
    const busResponse = await request("/api/roadmap/bus", "POST", { sourceFeatureId: "source", targetFeatureId: "target", title: "Request", body: "Please coordinate.", authorType: "human" });
    expect(busResponse.status).toBe(201);
    const bus = await busResponse.json();
    expect((await request(`/api/roadmap/bus/${bus.id}`, "PATCH", { status: "acknowledged" }, { "If-Match": "stale" })).status).toBe(412);
    const current = store.getBus(bus.id);
    const updated = await request(`/api/roadmap/bus/${bus.id}`, "PATCH", { status: "acknowledged" }, { "If-Match": contextRevision(current) });
    expect(updated.status).toBe(200);
    expect((await updated.json()).status).toBe("acknowledged");
    const feed = await request("/api/roadmap/bus/feed");
    expect(feed.status).toBe(200);
    const feedValue = await feed.json();
    expect(feedValue.requests).toHaveLength(1);
    const unchanged = await request(`/api/roadmap/bus/feed?since=${encodeURIComponent(feedValue.revision)}`);
    expect((await unchanged.json()).changed).toBe(false);
    const summary = await request("/api/roadmap/bus/agent-summary?featureId=target");
    expect((await summary.json()).activeCount).toBe(1);
  });
});
