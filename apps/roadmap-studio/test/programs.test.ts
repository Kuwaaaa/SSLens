import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, featureRevision } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture() { const root = mkdtempSync(join(tmpdir(), "roadmap-programs-")); roots.push(root); return { root, store: createRoadmapStore(join(root, "docs")) }; }
const feature = (id: string, extra = {}) => ({ id, title: id, summary: id, status: "planned", ...extra });
function seed(store: ReturnType<typeof createRoadmapStore>) {
  store.create(feature("resources", { kind: "program" }));
  store.create(feature("source", { programId: "resources" }));
  store.createIteration("source", { id: "v2", title: "Next round", goal: "Improve the viewer", status: "ongoing", progress: 75, acceptanceCriteria: [{ id: "center", statement: "Centered", status: "verified", evidenceIds: ["screenshot"] }] });
  store.createEvidence("source", { id: "screenshot", kind: "screenshot", status: "passed", summary: "Old proof" }, "v2");
}

describe("programs, provenance and iteration extraction", () => {
  test("validates one-level project-local membership and preserves independent provenance", () => {
    const { store } = fixture(); seed(store);
    store.create(feature("second", { kind: "program" }));
    expect(() => store.patch("source", { programId: "source" })).toThrow(/programId/);
    expect(() => store.patch("source", { programId: "missing" })).toThrow(/programId/);
    expect(() => store.patch("resources", { programId: "second" })).toThrow(/program/);
    expect(() => store.patch("resources", { kind: "feature" })).toThrow(/Detach/);
    expect(() => store.createIteration("resources", { id: "v1" })).toThrow(/program/i);
    store.create(feature("derived", { origin: { featureId: "source" }, programId: "second" }));
    expect(store.getRelations("derived").origin?.id).toBe("source");
    expect(store.getRelations("derived").program?.id).toBe("second");
    expect(() => store.patch("derived", { origin: { featureId: "derived" } })).toThrow(/unknown|unsupported|allowed/i);
    expect(() => store.create(feature("bad", { origin: { featureId: "missing" } }))).toThrow(/origin/);
    store.patch("source", { programId: null });
    expect(store.getRelations("source").program).toBeNull();
    store.patch("resources", { kind: "feature" });
    store.archive("second");
    expect(() => store.patch("source", { programId: "second" })).toThrow(/archived/);
    store.patch("derived", { summary: "Existing archived membership remains readable" });
  });

  test("summaries derive live member status, attention and archives", () => {
    const { store } = fixture(); seed(store);
    store.create(feature("other", { programId: "resources", status: "ongoing", stages: [{ id: "verify", title: "Verify", status: "blocked" }] }));
    expect(store.getRelations("resources").programSummary).toEqual({ total: 2, active: 1, shipped: 0, deferred: 0, archived: 0, needsAttention: 1 });
    store.setStage("other", "verify", { status: "done" });
    store.patch("other", { status: "shipped" });
    expect(store.getRelations("resources").programSummary).toMatchObject({ shipped: 1, needsAttention: 0 });
    store.archive("other");
    expect(store.getRelations("resources").programSummary).toMatchObject({ total: 1, archived: 1, shipped: 0 });
    expect(store.getRelations("resources").members.find(item => item.id === "other")?.archivedAt).toBeTruthy();
  });

  test("extraction resets acceptance and freezes source history including evidence", () => {
    const { root, store } = fixture(); seed(store);
    const path = join(root, "docs/roadmap/features/source/feature.json");
    const bytes = readFileSync(path, "utf8");
    const revision = featureRevision(store.get("source"));
    expect(() => store.extractIteration("source", "v2", { id: "new" }, "outdated")).toThrow(/changed since/);
    const result = store.extractIteration("source", "v2", { id: "new" }, revision);
    expect(result).toMatchObject({ status: "planned", progress: 0, programId: "resources", origin: { featureId: "source", iterationId: "v2" }, acceptanceCriteria: [{ id: "center", statement: "Centered", status: "pending" }] });
    expect(result.evidence).toBeUndefined();
    expect(result.iterations).toBeUndefined();
    expect(readFileSync(path, "utf8")).toBe(bytes);
    expect(store.evidenceSummary(store.get("source")).total).toBe(0);
    expect(() => store.updateIteration("source", "v2", { progress: 100 })).toThrow(/extracted/);
    expect(() => store.createEvidence("source", { id: "new-proof", kind: "manual-observation", status: "informational", summary: "Wrong target" }, "v2")).toThrow(/extracted/);
    expect(() => store.updateEvidence("source", "screenshot", { summary: "Change old proof" }, "v2")).toThrow(/extracted/);
    expect(() => store.deleteEvidence("source", "screenshot", "v2")).toThrow(/extracted/);
    expect(() => store.patch("source", { iterations: [] })).toThrow(/read-only/);
    store.patch("source", { summary: "Can still improve source" });
    expect(store.getIteration("source", "v2").evidence?.[0].status).toBe("passed");
    store.archive("new");
    expect(() => store.extractIteration("source", "v2", { id: "duplicate" })).toThrow(/extracted/);
    expect(store.getRelations("source").extractedIterations[0].feature.archivedAt).toBeTruthy();
    expect(store.getRelations("new").origin?.id).toBe("source");
  });

  test("legacy feature-level iteration evidence remains frozen and new acceptance is independent", () => {
    const { store } = fixture(); seed(store);
    store.patch("source", { acceptancePolicy: "completion-required", evidence: [{ id: "legacy", iterationId: "v2", kind: "test", status: "passed", summary: "Legacy iteration proof", capturedAt: "2026-10-27T09:00:00.000Z" }] });
    store.extractIteration("source", "v2", { id: "separate" }, "*");
    expect(store.evidenceSummary(store.get("source")).total).toBe(0);
    expect(() => store.patch("separate", { status: "shipped" })).toThrow(/requires passed evidence/);
    expect(() => store.updateEvidence("source", "legacy", { status: "failed" })).toThrow(/extracted/);
    expect(() => store.deleteEvidence("source", "legacy")).toThrow(/extracted/);
    store.patch("source", { scope: ["Independent follow-up"] });
    expect(store.getEvidence("source", "legacy").status).toBe("passed");
    store.patch("source", { status: "shipped" });
    expect(store.get("separate").status).toBe("planned");
  });

  test("REST exposes relations, revision conflicts, methods and frozen iteration projections", async () => {
    const { root, store } = fixture(); seed(store);
    const handler = createRoadmapHandler(store, join(root, "docs"));
    const request = (path: string, method = "GET", body?: unknown, revision?: string) => handler(new Request(`http://localhost/api/roadmap${path}`, { method, headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
    expect((await request("/features/source/relations", "POST", {})).status).toBe(405);
    expect((await request("/features/source/iterations/v2/extract", "GET")).status).toBe(405);
    expect((await request("/features/source/iterations/v2/extract", "POST", { id: "new" }, "old")).status).toBe(412);
    const source = await request("/features/source");
    const created = await request("/features/source/iterations/v2/extract", "POST", { id: "new", programId: null }, source.headers.get("etag")!);
    expect(created.status).toBe(201);
    expect(created.headers.get("etag")).toBeTruthy();
    expect((await created.json()).programId).toBeNull();
    store.archive("new");
    const overview = await (await request("")).json();
    expect(overview.features.find((item: { id: string }) => item.id === "source").currentIteration).toBeUndefined();
    const relations = await (await request("/features/source/relations")).json();
    expect(relations.extractedIterations[0].feature.id).toBe("new");
    expect((await (await request("/template")).json()).kinds).toEqual(["feature", "program"]);
  });
});
