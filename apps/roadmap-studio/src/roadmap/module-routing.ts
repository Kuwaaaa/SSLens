import { createHash } from "node:crypto";
import { ACTIVE_FEATURE_STATUSES, type RoadmapFeature, type RoadmapThread, type RoadmapChangeset, type RoadmapModuleRefs, type RoadmapAttention } from "./model.ts";
import type { ModuleImpactBrief } from "./module-model.ts";

// Explicit work associations only. Existing Feature dependency/watch routing stays separate.
export function moduleAttentionTargets(projectId: string, analysisId: string, brief: ModuleImpactBrief, features: RoadmapFeature[], threads: RoadmapThread[], changesets: RoadmapChangeset[] = []) {
  const affected = new Set(brief.findings.flatMap(f => f.moduleId ? [f.moduleId] : []));
  const matches = (refs?: RoadmapModuleRefs) => refs?.projectId === projectId &&
    (refs.analysisIds.includes(analysisId) || refs.moduleIds.some(id => affected.has(id)));
  const threadFeatures = new Set(threads.filter(t => t.status === "active" && matches(t.moduleRefs)).flatMap(t => t.primaryFocus?.featureId ? [t.primaryFocus.featureId] : []));
  for (const changeset of changesets) {
    const thread = threads.find(t => t.id === changeset.threadId && t.status === "active");
    const featureId = changeset.source?.featureId ?? thread?.primaryFocus?.featureId;
    if (thread && featureId && changeset.status !== "superseded" && matches(changeset.moduleRefs)) threadFeatures.add(featureId);
  }
  return features.filter(f => !f.archivedAt && f.kind !== "program" && ACTIVE_FEATURE_STATUSES.includes(f.status) &&
    (matches(f.moduleRefs) || threadFeatures.has(f.id))).map(f => f.id).sort();
}
export function moduleAttention(projectId: string, analysisId: string, featureId: string, stale: boolean, now: string): RoadmapAttention {
  const key = createHash("sha256").update(JSON.stringify([projectId, analysisId, featureId])).digest("hex");
  return {
    schemaVersion: 1, attentionId: `module-attention-${key}`, eventId: `module-event-${analysisId.slice(9)}`,
    targetFeatureId: featureId, moduleAnalysis: {projectId, analysisId},
    reason: {kind: "manual", matched: `Module analysis ${analysisId}`, confidence: "medium"},
    status: stale ? "stale" : "open",
    requiredAction: "Read the linked module analysis and review consumer assumptions and recommended checks. Acknowledgement is not verification; no checks have been executed.",
    createdAt: now, updatedAt: now,
  };
}
