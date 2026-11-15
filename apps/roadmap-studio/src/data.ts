import { createRoadmapStore, type RoadmapStore } from "./roadmap/store.ts";
import { resolveRoadmapConfig, type RoadmapProjectConfig } from "./config.ts";

export * from "./roadmap/model.ts";
export * from "./roadmap/categories.ts";
export { createRoadmapProject, discoverRoadmapProjects, discoverRoadmapProjectsFromIndex, projectDescriptor, type RoadmapProject, type RoadmapProjectHeader, type RoadmapProjectIndex, type RoadmapProjectIndexEntry } from "./projects.ts";
export { createRoadmapStore, featureRevision, contextRevision, type RoadmapStore } from "./roadmap/store.ts";
export { summarizeFeature, projectIndex, projectAttentions, renderRoadmapMarkdown } from "./roadmap/projection.ts";
export { deriveAttentions } from "./roadmap/impact.ts";
export * from "./roadmap/module-model.ts";
export { validateModuleRecord, validateModuleChangeInput } from "./roadmap/module-validation.ts";
export { analyzeModuleImpact } from "./roadmap/module-impact.ts";
export { moduleAttentionTargets, moduleAttention } from "./roadmap/module-routing.ts";
export { createRoadmapProjectConfig, resolveRoadmapConfig, parseRoadmapArgs, type RoadmapProjectConfig } from "./config.ts";

export function createRoadmapRuntime(options: { projectRoot?: string; docsRoot?: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string } = {}) {
  const config: RoadmapProjectConfig = resolveRoadmapConfig(options);
  const store = createRoadmapStore(config.docsRoot);
  return { config, store };
}

export let roadmapStore: RoadmapStore = createRoadmapRuntime().store;
export function createRoadmapData(options: { projectRoot?: string; docsRoot?: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string } = {}) { return createRoadmapRuntime(options); }
export function configureRoadmapData(config: RoadmapProjectConfig): RoadmapStore {
  roadmapStore = createRoadmapData(config).store;
  return roadmapStore;
}
export function readRoadmap() { return roadmapStore.read(); }
export function readRoadmapMarkdown() { return roadmapStore.readMarkdown(); }
export function exportRoadmapMarkdown(): void { roadmapStore.reindex(); }



