import type { RoadmapAttention, RoadmapFeature, RoadmapProjectEvent } from "./model.ts";

function globToRegExp(pattern: string): RegExp {
  const escaped = [...pattern].map((character) => ".+^${}()|[]\\".includes(character) ? `\\${character}` : character).join("");
  return new RegExp(`^${escaped.replace(/\*\*/g, "__DOUBLE_STAR__").replace(/\*/g, "[^/]*").replace(/__DOUBLE_STAR__/g, ".*")}$`);
}
function matchesPath(paths: string[], patterns: string[] | undefined): string | undefined {
  for (const path of paths) for (const pattern of patterns ?? []) if (pattern === path || globToRegExp(pattern).test(path)) return pattern;
  return undefined;
}
export function deriveAttentions(event: RoadmapProjectEvent, features: RoadmapFeature[], now: string, existing: RoadmapAttention[] = []): RoadmapAttention[] {
  const created: RoadmapAttention[] = [];
  const sourceFeatureId = event.source.featureId;
  for (const feature of features) {
    if (feature.archivedAt || feature.id === sourceFeatureId) continue;
    const related = event.scope.relatedFeatureIds?.includes(feature.id);
    const path = matchesPath(event.scope.changedPaths, feature.watch?.paths);
    const contract = (event.scope.changedContracts ?? []).find((item) => feature.watch?.contracts?.includes(item));
    const dependency = (event.scope.changedContracts ?? []).find((item) => feature.dependencies?.includes(item));
    const matched = related ? { kind: "manual" as const, value: feature.id, confidence: "high" as const } : path ? { kind: "path" as const, value: path, confidence: "medium" as const } : contract ? { kind: "contract" as const, value: contract, confidence: "high" as const } : dependency ? { kind: "dependency" as const, value: dependency, confidence: "high" as const } : undefined;
    if (!matched) continue;
    if (existing.some((item) => item.eventId === event.eventId && item.targetFeatureId === feature.id)) continue;
    const attentionId = `${event.eventId}-${feature.id}`;
    created.push({ schemaVersion: 1, attentionId, eventId: event.eventId, targetFeatureId: feature.id,
      reason: { kind: matched.kind, matched: matched.value, confidence: matched.confidence }, status: "open",
      requiredAction: `?? ${matched.value} ??? Feature ???`, createdAt: now, updatedAt: now });
  }
  return created;
}
