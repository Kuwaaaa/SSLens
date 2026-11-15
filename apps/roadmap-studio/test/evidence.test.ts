import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, featureRevision } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";

let root: string;
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); });

const screenshot = { id: "desktop", kind: "screenshot", status: "passed", summary: "Centered at desktop width", src: "./assets/evidence/desktop.png", capturedAt: "2026-10-27T09:00:00.000Z" };

describe("roadmap acceptance evidence resources", () => {
  test("supports feature and iteration evidence CRUD through the store", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-evidence-crud-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "viewer", title: "Viewer", status: "ongoing", summary: "Viewer" });
    store.createIteration("viewer", { id: "v1", title: "First pass", status: "ongoing", progress: 20, goal: "Make it verifiable", acceptanceCriteria: [] });
    const featureEvidence = store.createEvidence("viewer", screenshot);
    const iterationEvidence = store.createEvidence("viewer", { ...screenshot, id: "mobile", summary: "Centered on mobile" }, "v1");
    expect(store.listEvidence("viewer")).toEqual([featureEvidence]);
    expect(store.listEvidence("viewer", "v1")).toEqual([iterationEvidence]);
    const before = store.get("viewer");
    expect(store.updateEvidence("viewer", "desktop", { status: "informational" }, undefined, featureRevision(before)).status).toBe("informational");
    expect(() => store.updateEvidence("viewer", "desktop", { summary: "stale" }, undefined, featureRevision(before))).toThrow(/changed since it was read/);
    expect(store.deleteEvidence("viewer", "mobile", "v1").id).toBe("mobile");
    expect(store.listEvidence("viewer", "v1")).toEqual([]);
  });

  test("exposes feature and iteration evidence over REST", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-evidence-http-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "viewer", title: "Viewer", status: "planned", summary: "Viewer" });
    store.createIteration("viewer", { id: "v1", title: "First pass", status: "planned", progress: 0, goal: "Verify", acceptanceCriteria: [] });
    const handler = createRoadmapHandler(store, join(root, "docs"));
    const create = await handler(new Request("http://127.0.0.1/api/roadmap/features/viewer/evidence?iteration=v1", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(screenshot) }));
    expect(create.status).toBe(201);
    const list = await handler(new Request("http://127.0.0.1/api/roadmap/features/viewer/evidence?iteration=v1"));
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual([expect.objectContaining({ id: "desktop", iterationId: "v1" })]);
    const evidence = await handler(new Request("http://127.0.0.1/api/roadmap/features/viewer/evidence/desktop?iteration=v1"));
    expect(evidence.headers.get("etag")).toBeTruthy();
  });
  test("marks verification evidence stale only for verification-relevant changes and includes handoff summaries", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-evidence-stale-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "viewer", title: "Viewer", status: "ongoing", summary: "Viewer", acceptanceCriteria: [{ id: "centered", statement: "Centered", evidenceIds: ["desktop"] }] });
    store.createIteration("viewer", { id: "v1", title: "First pass", status: "ongoing", progress: 20, goal: "Verify", acceptanceCriteria: [{ id: "mobile", statement: "Mobile", evidenceIds: ["mobile"] }] });
    store.createEvidence("viewer", screenshot);
    store.createEvidence("viewer", { ...screenshot, id: "mobile" }, "v1");
    store.appendUpdate("viewer", { text: "Added context", kind: "note" });
    expect(store.getEvidence("viewer", "desktop").status).toBe("passed");
    store.patch("viewer", { progress: 30 });
    expect(store.getEvidence("viewer", "desktop").status).toBe("stale");
    expect(store.getEvidence("viewer", "desktop").staleReason).toMatch(/verification-relevant/);
    expect(store.getEvidence("viewer", "mobile", "v1").status).toBe("stale");
    const feature = store.get("viewer");
    store.updateEvidence("viewer", "desktop", { status: "passed" }, undefined, featureRevision(feature));
    expect(store.getEvidence("viewer", "desktop").staleReason).toBeUndefined();
    store.createThread({ id: "thread-viewer", primaryFocus: { featureId: "viewer", objective: "Continue viewer" }, scope: { primaryPaths: [], observedPaths: [], changedPaths: [] } });
    const handoff = store.createHandoff({ threadId: "thread-viewer", primaryFocus: { featureId: "viewer" }, repository: { workingTree: "clean" }, completedForPrimaryFocus: [], discoveredOutsidePrimaryFocus: [], continueFrom: [], decisionsToPreserve: [], verification: [], blockers: [] });
    expect(handoff.evidenceSummary).toEqual(expect.objectContaining({ verified: 1, stale: 1, uncoveredCriteria: ["mobile"] }));
  });

  test("supports optional, handoff-required, and completion-required policies", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-evidence-policy-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "handoff", title: "Handoff", status: "ongoing", summary: "Handoff", acceptancePolicy: "handoff-required", acceptanceCriteria: [{ id: "ready", statement: "Ready", evidenceIds: ["check"] }] });
    store.createThread({ id: "thread-handoff", primaryFocus: { featureId: "handoff", objective: "Continue" }, scope: { primaryPaths: [], observedPaths: [], changedPaths: [] } });
    const handoffInput = { threadId: "thread-handoff", primaryFocus: { featureId: "handoff" }, repository: { workingTree: "clean" }, completedForPrimaryFocus: [], discoveredOutsidePrimaryFocus: [], continueFrom: [], decisionsToPreserve: [], verification: [], blockers: [] };
    expect(() => store.createHandoff(handoffInput)).toThrow(/passed evidence/);
    store.createEvidence("handoff", { id: "check", kind: "command", status: "passed", summary: "Check passed", command: "bun test", capturedAt: "2026-10-27T09:00:00.000Z" });
    expect(store.createHandoff(handoffInput).evidenceSummary?.uncoveredCriteria).toEqual([]);

    store.create({ id: "completion", title: "Completion", status: "ongoing", summary: "Completion", acceptancePolicy: "completion-required", acceptanceCriteria: [{ id: "done", statement: "Done", evidenceIds: ["done-check"] }] });
    expect(() => store.patch("completion", { status: "shipped" })).toThrow(/completion requires passed evidence/);
    store.createEvidence("completion", { id: "done-check", kind: "test", status: "passed", summary: "Tests passed", capturedAt: "2026-10-27T09:00:00.000Z" });
    expect(store.patch("completion", { status: "shipped" }).status).toBe("shipped");
  });

});
