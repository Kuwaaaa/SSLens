import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { roadmapStore } from "./roadmap-data.ts";
import { createRoadmapHandler } from "./roadmap-http.ts";

const docsRoot = join(dirname(dirname(fileURLToPath(import.meta.url))), "docs");
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.ROADMAP_PORT ?? 4177),
  fetch: createRoadmapHandler(roadmapStore, docsRoot),
});
console.log(`Roadmap local server listening on http://127.0.0.1:${server.port}`);
