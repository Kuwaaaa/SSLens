// lumen compatibility boundary. New projects should import apps/roadmap-studio directly.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createRoadmapRuntime,
  type RoadmapStore,
} from "../apps/roadmap-studio/src/data.ts";

export * from "../apps/roadmap-studio/src/data.ts";
export * from "../apps/roadmap-studio/src/roadmap/model.ts";
export { featureRevision, contextRevision, type RoadmapStore } from "../apps/roadmap-studio/src/roadmap/store.ts";
export { summarizeFeature, projectIndex, projectAttentions, renderRoadmapMarkdown } from "../apps/roadmap-studio/src/roadmap/projection.ts";

export const ROADMAP_JSON = "docs/roadmap.json";
export const ROADMAP_MD = "docs/roadmap.md";
export const ROADMAP_ATTENTIONS_JSON = "docs/roadmap-attentions.json";
const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const runtime = createRoadmapRuntime({ docsRoot: join(repoRoot, "docs") });
export const roadmapStore: RoadmapStore = runtime.store;
export const readRoadmap = roadmapStore.read;
export const readRoadmapMarkdown = roadmapStore.readMarkdown;
export function exportRoadmapMarkdown(): void { roadmapStore.reindex(); }
