import { featureRelations, localEvidence, localIterations, programSummary } from "./relations.ts";
import { FEATURE_STATUSES, todayIsoDate, type RoadmapAttention, type RoadmapDocument, type RoadmapFeature, type RoadmapFeatureSummary, type RoadmapIndex } from "./model.ts";

export function summarizeFeature(feature: RoadmapFeature, features: RoadmapFeature[] = [feature]): RoadmapFeatureSummary {
  const { id, title, status, phase, priority, acceptancePolicy, progress, currentStage, summary, updatedAt, modifiedAt, order, archivedAt, notePath } = feature;
  const currentIteration = localIterations(feature, features).find((item) => ["ongoing", "active", "in_progress"].includes(item.status));
  return { ...(feature.moduleRefs ? {moduleRefs: feature.moduleRefs} : {}), id, title, status, phase, kind: feature.kind ?? "feature", programId: feature.programId, origin: feature.origin, ...(feature.kind === "program" ? { programSummary: programSummary(feature.id, features) } : {}), priority: priority ?? "normal", acceptancePolicy: acceptancePolicy ?? "optional", progress: progress ?? 0, currentStage: currentStage ?? "Not started",
    categoryId: feature.categoryId, summary: summary ?? "", updatedAt, modifiedAt, order, archivedAt,
    evidenceSummary: (() => { const evidence = localEvidence(feature, features); const counts = evidence.reduce((result, item) => { result[item.status] = (result[item.status] ?? 0) + 1; return result; }, {} as Record<string, number>); return { verified: counts.passed ?? 0, failed: counts.failed ?? 0, stale: counts.stale ?? 0, informational: counts.informational ?? 0, total: evidence.length }; })(),
    featurePath: `./roadmap/features/${id}/feature.json`, notePath,
    ...(currentIteration ? { currentIteration: { id: currentIteration.id, title: currentIteration.title, status: currentIteration.status, progress: currentIteration.progress } } : {}) };
}

export function projectIndex(data: RoadmapDocument): RoadmapIndex {
  return { ...data, version: 1, features: data.features.map(feature => summarizeFeature(feature, data.features)) };
}

export function projectAttentions(attentions: RoadmapAttention[]): RoadmapAttention[] {
  return attentions.filter((attention) => (["open", "acknowledged", "reviewing"].includes(attention.status) || (attention.status === "stale" && Boolean(attention.moduleAnalysis))));
}

function lines(items: string[] | undefined): string {
  if (!items || items.length === 0) return "- None listed.\n";
  return `${items.map((item) => `- ${item}`).join("\n")}\n`;
}

function renderStages(stages: RoadmapFeature["stages"]): string {
  if (!stages || stages.length === 0) return "- None listed.\n";
  return `${stages.map((stage) => `- ${stage.status}: ${stage.title}${stage.updatedAt ? ` (${stage.updatedAt})` : ""}`).join("\n")}\n`;
}

function renderUpdates(updates: RoadmapFeature["updates"]): string {
  if (!updates || updates.length === 0) return "- None listed.\n";
  return `${updates.slice(-5).reverse().map((update) => `- ${update.date} ${update.kind}: ${update.text}`).join("\n")}\n`;
}

function renderLinks(feature: RoadmapFeature): string {
  const links = [...(feature.links ?? [])];
  if (feature.notePath && !links.some((link) => link.href === feature.notePath)) links.unshift({ label: "Feature note", href: feature.notePath });
  if (links.length === 0) return "- None listed.\n";
  return `${links.map((link) => `- [${link.label}](${link.href})`).join("\n")}\n`;
}

function renderFeature(feature: RoadmapFeature, features: RoadmapFeature[], categories: RoadmapDocument["categories"]): string {
  return `### ${feature.title}\n\nKind: ${feature.kind ?? "feature"}\nOrganization (live state, separate from historical narrative):\n${JSON.stringify(featureRelations(feature, features))}\n\nFeature ID: \`${feature.id}\`\nStatus: \`${feature.status}\`\nCategory: ${categories?.find(item => item.id === feature.categoryId)?.name ?? "Uncategorized"} (${feature.categoryId ?? "none"})\nPhase: ${feature.phase ?? "Unphased"}\nProgress: ${feature.kind === "program" ? "See live member summary" : feature.progress ?? 0}\nCurrent stage: ${feature.currentStage ?? "Not started"}\nLast worked: ${feature.lastWorkedAt ?? "Unknown"}\nModified: ${feature.modifiedAt ?? "Unknown"}${feature.moduleRefs ? `\nModule associations (advisory): ${JSON.stringify(feature.moduleRefs)}` : ""}\n\nResume point:\n${feature.resumePoint ?? "None recorded."}\n\nSummary:\n${feature.summary ?? ""}\n\nWhy:\n${feature.why ?? ""}\n\nNext actions:\n${lines(feature.nextActions)}Scope:\n${lines(feature.scope)}Out of scope:\n${lines(feature.outOfScope)}Stages:\n${renderStages(feature.stages)}Recent updates:\n${renderUpdates(feature.updates)}Links:\n${renderLinks(feature)}\n`;
}

export function renderRoadmapMarkdown(data: RoadmapDocument, attentions: RoadmapAttention[] = []): string {
  const order = data.statusOrder ?? FEATURE_STATUSES;
  const features = Array.isArray(data.features) ? data.features.filter((feature) => !feature.archivedAt) : [];
  const attentionSection = attentions.filter((attention) => (["open", "acknowledged", "reviewing"].includes(attention.status) || (attention.status === "stale" && Boolean(attention.moduleAnalysis)))).length === 0 ? "" : `## Project attention

${attentions.filter((attention) => (["open", "acknowledged", "reviewing"].includes(attention.status) || (attention.status === "stale" && Boolean(attention.moduleAnalysis)))).map((attention) => `- [${attention.status}] ${attention.targetFeatureId}: ${attention.requiredAction ?? attention.reason.matched}${attention.moduleAnalysis ? ` [${attention.moduleAnalysis.projectId}/${attention.moduleAnalysis.analysisId}]` : ""} (${attention.reason.kind}, ${attention.reason.confidence})`).join("\n")}\n\n`;
  const sections = order.map((status) => {
    const group = features.filter((feature) => feature.status === status);
    return group.length === 0 ? "" : `## ${status}\n\n${group.map(feature => renderFeature(feature, data.features, data.categories)).join("\n")}`;
  }).filter(Boolean).join("\n");
  return `<!-- Generated by scripts/export-roadmap.ts. Do not edit by hand. -->\n\n# lumen Roadmap For Agents\n\nGenerated: ${todayIsoDate()}\nSource: docs/roadmap/features/*/feature.json (docs/roadmap.json is a generated index)\nRoadmap updated: ${data.updatedAt ?? "unknown"}\n\n## Agent Rules\n\n- Read AGENTS.md first.\n- Treat docs/project-status.md as implementation source of truth.\n- Use this file for feature-stage coordination and resume context.\n- Update roadmap only at feature-stage boundaries.\n- Do not build deferred features unless the user explicitly reopens them.\n- Prefer feature notes for deep context and this file for quick orientation.\n- On first use or resume, follow AGENTS.md and the installed Studio README agent operating guide.\n- Select the project; read Bus startup summary and relevant Feature attentions before work and again at scope changes or handoff.\n- Before code changes, inspect affected module responsibilities, provider contracts and consumer-owned dependencies; missing declarations mean unknown coverage.\n- Maintain declarations for durable modules and cross-module contract changes; associate existing modules/reports through moduleRefs when relevant.\n- At stage handoff, report dependencies as updated, inspected/no change needed, or unresolved; record actual checks separately from advisory recommendations.\n\n${attentionSection}${sections}`;
}

