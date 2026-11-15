import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReviewStore } from "../src/roadmap/reviews.ts";

test("review store persists sessions and anchored annotations", () => {
  const store = createReviewStore({ root: mkdtempSync(join(tmpdir(), "roadmap-review-")) });
  const session = store.createSession({ featureId: "feature-a", iterationId: "v1", title: "Human review" });
  const annotation = store.createAnnotation(session.id, { featureId: "feature-a", iterationId: "v1", target: { type: "text-range", assetId: "note.md", exact: "needs review", contentHash: "abc" }, type: "issue", body: "Clarify this section." });
  expect(store.listSessions({ featureId: "feature-a" })).toHaveLength(1);
  expect(store.listAnnotations(session.id)[0].status).toBe("open");
  expect(() => store.updateAnnotation(session.id, annotation.id, { status: "resolved" }, '"stale"')).toThrow();
  expect(store.updateAnnotation(session.id, annotation.id, { status: "resolved" }, annotation.revision).status).toBe("resolved");
});


test("reconcileAnnotations marks anchored annotations stale when an asset hash changes", () => {
  const store = createReviewStore({ root: mkdtempSync(join(tmpdir(), "roadmap-review-reconcile-")) });
  const session = store.createSession({ featureId: "feature-a", title: "Markdown review" });
  const annotation = store.createAnnotation(session.id, { featureId: "feature-a", target: { type: "text-range", assetId: "note.md", exact: "old text", contentHash: "hash-v1" }, type: "suggestion", body: "Update this paragraph." });
  expect(store.reconcileAnnotations(session.id, { "note.md": "hash-v2" })[0].status).toBe("stale");
  expect(store.reconcileAnnotations(session.id, { "note.md": "hash-v2" })).toHaveLength(0);
  expect(store.updateAnnotation(session.id, annotation.id, { status: "open" }).status).toBe("open");
});
