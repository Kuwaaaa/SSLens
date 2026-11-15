import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, contextRevision, featureRevision } from "../src/roadmap/store.ts";
import { createRoadmapStore as createLegacyStore } from "../../../scripts/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";
import { discoverRoadmapProjects } from "../src/projects.ts";

const roots: string[] = [];
function fixture() { const root = mkdtempSync(join(tmpdir(), "roadmap-modified-")); roots.push(root); return root; }
const input = (id = "feature") => ({ id, title: id, summary: "Feature outcome", status: "now" });
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

for (const [name, factory] of [["studio", createRoadmapStore], ["legacy", createLegacyStore]] as const) {
  describe(`${name} precise feature modification time`, () => {
    test("orders same-millisecond writes across features and store instances, and projects priority", () => {
      const root = fixture(); const store = factory(root);
      const clock = spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-27T12:00:00.123Z"));
      try {
        const first = store.create(input("first"));
        const second = factory(root).create({ ...input("second"), priority: "urgent" });
        const latest = factory(root).patch("first", { progress: 20 });
        expect(first.modifiedAt).toBe("2026-10-27T12:00:00.123Z");
        expect(second.modifiedAt! > first.modifiedAt!).toBe(true);
        expect(latest.modifiedAt! > second.modifiedAt!).toBe(true);
        expect(latest.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(latest.updatedAt).toBe(first.updatedAt);
        const projected = JSON.parse(readFileSync(join(root, "roadmap.json"), "utf8")).features;
        expect(projected.find((f: { id: string }) => f.id === "first").modifiedAt).toBe(latest.modifiedAt);
        expect(projected.find((f: { id: string }) => f.id === "first").priority).toBe("normal");
        expect(projected.find((f: { id: string }) => f.id === "second").priority).toBe("urgent");
        expect(store.readMarkdown()).toContain(`Modified: ${latest.modifiedAt}`);
        store.reindex();
        expect(store.get("first").modifiedAt).toBe(latest.modifiedAt);
      } finally { clock.mockRestore(); }
    });

    test("reads date-only legacy data without backfilling until a real mutation", () => {
      const root = fixture(); const store = factory(root);
      const original = store.create(input());
      const path = join(root, "roadmap/features/feature/feature.json");
      const { modifiedAt, ...legacy } = original;
      writeFileSync(path, JSON.stringify({ ...legacy, updatedAt: "2020-01-02", lastWorkedAt: "2020-01-01" }));
      expect(store.get("feature").modifiedAt).toBeUndefined();
      store.reindex();
      expect(store.get("feature").modifiedAt).toBeUndefined();
      const updated = store.patch("feature", { priority: "high" });
      expect(updated.modifiedAt).toMatch(/T.*\.\d{3}Z$/);
      expect(updated.lastWorkedAt).toBe("2020-01-01");
    });

    test("stamps stage/update/archive/restore, keeps historical dates, and rejects stale or forged writes", () => {
      const store = factory(fixture());
      const first = store.create(input());
      const stage = store.setStage("feature", "design", { title: "Design", status: "now", updatedAt: "2020-01-01" });
      expect(stage.modifiedAt! > first.modifiedAt!).toBe(true);
      expect(stage.stages![0].updatedAt).toBe("2020-01-01");
      const update = store.appendUpdate("feature", { date: "2020-01-02", text: "Historical update" });
      expect(update.modifiedAt! > stage.modifiedAt!).toBe(true);
      expect(update.lastWorkedAt).toBe("2020-01-02");
      const archived = store.archive("feature");
      const restored = store.restore("feature");
      expect(archived.modifiedAt! > update.modifiedAt!).toBe(true);
      expect(restored.modifiedAt! > archived.modifiedAt!).toBe(true);
      expect(() => store.patch("feature", { title: "Stale" }, featureRevision(first))).toThrow(/changed since/);
      expect(() => store.patch("feature", { modifiedAt: "2000-01-01T00:00:00.000Z" })).toThrow(/read-only/);
      expect(() => store.create({ ...input("forged"), modifiedAt: first.modifiedAt })).toThrow(/read-only/);
      expect(() => store.patch("feature", { progress: 101 })).toThrow();
      expect(store.get("feature")).toEqual(restored);
    });

    test("rejects malformed precise timestamps in canonical storage", () => {
      const root = fixture(); const store = factory(root); const feature = store.create(input());
      for (const modifiedAt of ["2026-10-27", "2026-02-30T00:00:00.000Z", 123]) {
        writeFileSync(join(root, "roadmap/features/feature/feature.json"), JSON.stringify({ ...feature, modifiedAt }));
        expect(() => store.read()).toThrow(/modifiedAt/);
      }
    });
  });
}

test("iteration mutations and human note CRUD advance their parent feature and its revision", () => {
  const root = fixture(); const store = createRoadmapStore(root);
  let before = store.create(input());
  const changed = () => {
    const next = store.get("feature");
    expect(next.modifiedAt! > before.modifiedAt!).toBe(true);
    expect(featureRevision(next)).not.toBe(featureRevision(before));
    const index = JSON.parse(readFileSync(join(root, "roadmap.json"), "utf8"));
    expect(index.features[0].modifiedAt).toBe(next.modifiedAt);
    before = next;
  };
  store.createIteration("feature", { id: "v1", title: "First release", goal: "Deliver outcome" }); changed();
  store.updateIteration("feature", "v1", { progress: 25 }); changed();
  const note = store.createFeatureNote("feature", { id: "feedback", body: "Review this" }); changed();
  const updated = store.updateFeatureNote("feature", note.id, { status: "resolved" }, contextRevision(note)); changed();
  expect(() => store.updateFeatureNote("feature", note.id, { body: "Stale" }, contextRevision(note))).toThrow(/changed since/);
  expect(store.get("feature")).toEqual(before);
  expect(() => store.deleteFeatureNote("feature", note.id, contextRevision(note))).toThrow(/changed since/);
  expect(store.get("feature")).toEqual(before);
  store.deleteFeatureNote("feature", note.id, contextRevision(updated)); changed();
});

test("HTTP exposes precise timestamps and priority while maintaining project isolation and ETags", async () => {
  const root = fixture();
  createRoadmapStore(join(root, "alpha/docs")).create(input());
  createRoadmapStore(join(root, "beta/docs")).create(input());
  const projects = discoverRoadmapProjects(root);
  const alphaBefore = projects.find(p => p.id === "alpha")!.store.get("feature");
  const handler = createRoadmapHandler(projects[0].store, projects[0].docsRoot, projects);
  const get = (path: string) => handler(new Request(`http://127.0.0.1:4177${path}`));
  const before = await get("/api/roadmap/features/feature?project=beta");
  const beta = await before.json();
  const patch = (body: unknown, revision: string) => handler(new Request("http://127.0.0.1:4177/api/roadmap/features/feature?project=beta", {
    method: "PATCH", headers: { "Content-Type": "application/json", "If-Match": revision }, body: JSON.stringify(body),
  }));
  const response = await patch({ priority: "urgent" }, before.headers.get("etag")!);
  expect(response.status).toBe(200);
  const updated = await response.json();
  expect(updated.modifiedAt > beta.modifiedAt).toBe(true);
  expect(response.headers.get("etag")).not.toBe(before.headers.get("etag"));
  expect((await patch({ priority: "low" }, before.headers.get("etag")!)).status).toBe(412);
  expect((await patch({ modifiedAt: "2000-01-01T00:00:00.000Z" }, response.headers.get("etag")!)).status).toBe(422);
  const index = await (await get("/api/roadmap?project=beta")).json();
  expect(index.features[0].modifiedAt).toBe(updated.modifiedAt);
  expect(index.features[0].priority).toBe("urgent");
  const alpha = await (await get("/api/roadmap/features/feature?project=alpha")).json();
  expect(alpha.priority).toBe("normal");
  expect(alpha.modifiedAt).toBe(alphaBefore.modifiedAt);
});
