import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, featureRevision } from "../src/roadmap/store.ts";

let root: string;
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); });

describe("roadmap feature iterations", () => {
  test("supports multiple iterations and preserves the feature relationship", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-iterations-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "composer", title: "Composer", status: "shipped", summary: "Composer work" });

    const v1 = store.createIteration("composer", {
      id: "v1", title: "Initial release", status: "shipped", progress: 100,
      goal: "Ship the initial composer", acceptanceCriteria: ["Composer opens", "Composer saves"],
    });
    const v11 = store.createIteration("composer", {
      id: "v1-1", title: "Review follow-up", status: "ongoing", progress: 40,
      goal: "Address review findings", acceptanceCriteria: ["Resolve the open findings"],
    });

    expect(v1.status).toBe("shipped");
    expect(v11.status).toBe("ongoing");
    expect(store.listIterations("composer").map(item => item.id)).toEqual(["v1", "v1-1"]);
    expect(store.get("composer").iterations).toHaveLength(2);
    expect(JSON.parse(readFileSync(join(root, "docs", "roadmap", "features", "composer", "feature.json"), "utf8")).iterations).toHaveLength(2);
  });

  test("accepts structured criteria and revision-aware evidence while preserving legacy strings", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-evidence-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "viewer", title: "Viewer", status: "ongoing", summary: "Viewer" });
    const iteration = store.createIteration("viewer", {
      id: "v1", title: "Evidence slice", status: "ongoing", progress: 50, goal: "Make the viewer verifiable",
      acceptanceCriteria: [{ id: "centered", statement: "The image is centered", status: "verified", evidenceIds: ["desktop"] }],
      evidence: [{ id: "desktop", kind: "screenshot", status: "passed", summary: "Centered image at desktop width", src: "./assets/evidence/desktop.png", capturedAt: "2026-10-27T09:00:00.000Z", revision: "abc123", iterationId: "v1", environment: { viewport: "1440x900", browser: "Chromium" }, limitations: ["Desktop only"] }],
    });
    expect(iteration.acceptanceCriteria[0]).toEqual(expect.objectContaining({ id: "centered", status: "verified" }));
    expect(iteration.evidence?.[0]).toEqual(expect.objectContaining({ id: "desktop", kind: "screenshot" }));
  });

  test("updates an iteration through the feature revision and rejects stale writes", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-iterations-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "feature", title: "Feature", status: "ongoing", summary: "Feature" });
    store.createIteration("feature", { id: "v1-1", title: "Follow-up", status: "ongoing", progress: 10, goal: "Improve it", acceptanceCriteria: [] });
    const before = store.get("feature");

    const updated = store.updateIteration("feature", "v1-1", { progress: 75, status: "shipped" }, featureRevision(before));
    expect(updated.progress).toBe(75);
    expect(updated.status).toBe("shipped");
    expect(() => store.updateIteration("feature", "v1-1", { progress: 80 }, featureRevision(before))).toThrow(/changed since it was read/);
  });

  test("reads legacy features without iterations and validates iteration input", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-iterations-"));
    const store = createRoadmapStore(join(root, "docs"));
    store.create({ id: "legacy", title: "Legacy", status: "planned", summary: "Legacy feature" });
    expect(store.listIterations("legacy")).toEqual([]);
    expect(() => store.createIteration("legacy", { id: "v1", title: "Bad", status: "ongoing", progress: 101, goal: "Goal", acceptanceCriteria: [] })).toThrow(/between 0 and 100/);
    expect(() => store.createIteration("legacy", { id: "v1", title: "Bad", status: "ongoing", progress: 0, goal: "Goal", acceptanceCriteria: [1] })).toThrow(/string|object/);
    expect(() => store.createIteration("legacy", { id: "v2", title: "Bad evidence", status: "ongoing", progress: 0, goal: "Goal", acceptanceCriteria: [], evidence: [{ id: "e1", kind: "screenshot", status: "passed", summary: "Bad timestamp", capturedAt: "2026-10-27" }] })).toThrow(/timestamp/);
  });
});


