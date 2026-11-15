import { roadmapStore } from "./roadmap-data.ts";
const data = roadmapStore.reindex();
console.log(`Reindexed ${data.features.length} roadmap features.`);
