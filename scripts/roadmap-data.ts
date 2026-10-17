// Public Roadmap boundary shared by REST, MCP, and local commands.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRoadmapStore } from "./roadmap/store.ts";
export * from "./roadmap/model.ts";
export { createRoadmapStore, featureRevision, type RoadmapStore } from "./roadmap/store.ts";
export { summarizeFeature, projectIndex, renderRoadmapMarkdown } from "./roadmap/projection.ts";

export const ROADMAP_JSON = "docs/roadmap.json";
export const ROADMAP_MD = "docs/roadmap.md";
const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const roadmapStore = createRoadmapStore(join(REPO_ROOT, "docs"));
export const readRoadmap = roadmapStore.read;
export const readRoadmapMarkdown = roadmapStore.readMarkdown;
export function exportRoadmapMarkdown(): void { roadmapStore.reindex(); }
