// Feature organization is independent of persistence, transport and presentation.
import { RoadmapError, type RoadmapFeature, type RoadmapIteration, type RoadmapProgramSummary } from "./model.ts";

export function extractedFeature(features: RoadmapFeature[], featureId: string, iterationId: string) {
  return features.find(item => item.origin?.featureId === featureId && item.origin.iterationId === iterationId);
}
export function localIterations(feature: RoadmapFeature, features: RoadmapFeature[]): RoadmapIteration[] {
  return (feature.iterations ?? []).filter(item => !extractedFeature(features, feature.id, item.id));
}
export function localEvidence(feature: RoadmapFeature, features: RoadmapFeature[]) {
  return [...(feature.evidence ?? []).filter(item => !item.iterationId || !extractedFeature(features, feature.id, item.iterationId)), ...localIterations(feature, features).flatMap(item => item.evidence ?? [])];
}
export function programSummary(programId: string, features: RoadmapFeature[]): RoadmapProgramSummary {
  const all = features.filter(item => item.programId === programId);
  const members = all.filter(item => !item.archivedAt);
  return {
    total: members.length, active: members.filter(item => ["now", "ongoing"].includes(item.status)).length,
    shipped: members.filter(item => item.status === "shipped").length,
    deferred: members.filter(item => item.status === "deferred").length,
    archived: all.length - members.length,
    needsAttention: members.filter(item => {
      const evidence = localEvidence(item, features);
      return (item.stages ?? []).some(stage => stage.status === "blocked") || evidence.some(record => ["failed", "stale"].includes(record.status)) ||
        [...(item.acceptanceCriteria ?? []), ...localIterations(item, features).flatMap(iteration => iteration.acceptanceCriteria)].some(criterion => typeof criterion !== "string" && ["blocked", "failed", "stale"].includes(criterion.status ?? ""));
    }).length,
  };
}
export function validateRelations(feature: RoadmapFeature, features: RoadmapFeature[]) {
  if (feature.kind === "program" && features.some(item => item.origin?.featureId === feature.id)) throw new RoadmapError("A feature with derived features cannot become a program");
  if (feature.kind === "program" && (feature.programId || feature.origin || feature.iterations?.length)) throw new RoadmapError("A program cannot belong to a program, have an origin, or contain iterations");
  if (feature.kind !== "program" && features.some(item => item.programId === feature.id)) throw new RoadmapError("Detach the program's features before changing its kind");
  if (feature.programId) {
    const program = features.find(item => item.id === feature.programId);
    if (feature.programId === feature.id || !program || program.kind !== "program") throw new RoadmapError("programId must reference another program in this project");
    if (program.archivedAt && !features.some(item => item.id === feature.id && item.programId === feature.programId)) throw new RoadmapError("Cannot attach to an archived program");
  }
  if (feature.origin) {
    const source = features.find(item => item.id === feature.origin!.featureId);
    if (!source || source.id === feature.id || source.kind === "program") throw new RoadmapError("origin must reference another feature in this project");
    const visited = new Set([feature.id]); let cursor: RoadmapFeature | undefined = source;
    while (cursor) { if (visited.has(cursor.id)) throw new RoadmapError("Feature origin cycle"); visited.add(cursor.id); cursor = features.find(item => item.id === cursor!.origin?.featureId); }
    if (feature.origin.iterationId) {
      if (!(source.iterations ?? []).some(item => item.id === feature.origin!.iterationId)) throw new RoadmapError("origin iteration not found");
      if (features.some(item => item.id !== feature.id && item.origin?.featureId === source.id && item.origin.iterationId === feature.origin!.iterationId)) throw new RoadmapError("Iteration already extracted", 409, "iteration_extracted");
    }
  }
}
export function assertIterationWritable(features: RoadmapFeature[], featureId: string, iterationId: string) {
  const target = extractedFeature(features, featureId, iterationId);
  if (target) throw new RoadmapError(`Iteration extracted to ${target.id}; continue in that feature`, 409, "iteration_extracted");
}

export function featureRelations(feature: RoadmapFeature, features: RoadmapFeature[]) {
  const brief = (item: RoadmapFeature) => ({ id: item.id, title: item.title, kind: item.kind ?? "feature", status: item.status, summary: item.summary, currentStage: item.currentStage, archivedAt: item.archivedAt });
  const program = features.find(item => item.id === feature.programId);
  const source = features.find(item => item.id === feature.origin?.featureId);
  return {
    program: program ? { ...brief(program), scope: program.scope, resumePoint: program.resumePoint } : null,
    origin: source ? { ...brief(source), iterationId: feature.origin?.iterationId } : null,
    members: features.filter(item => item.programId === feature.id).map(brief),
    programSummary: feature.kind === "program" ? programSummary(feature.id, features) : null,
    extractedIterations: features.filter(item => item.origin?.featureId === feature.id && item.origin.iterationId).map(item => ({ iterationId: item.origin!.iterationId!, feature: brief(item) })),
  };
}
