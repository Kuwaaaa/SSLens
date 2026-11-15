import { copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRoadmapStore } from "../apps/roadmap-studio/src/roadmap/store.ts";
import { createRoadmapHandler } from "../apps/roadmap-studio/src/http.ts";
import { createRoadmapProject } from "../apps/roadmap-studio/src/projects.ts";
import { scenario, consume, moduleRecord } from "../apps/roadmap-studio/test/fixtures/module-contracts.ts";

// Disposable manual-review data; never write into a registered project's declarations.
const root = mkdtempSync(join(tmpdir(), "roadmap-graph-mock-"));
for (const id of ["graph-mock", "empty-mock"]) {
  const docs = join(root, id, "docs");
  mkdirSync(join(docs, "roadmap"), { recursive: true });
  copyFileSync(resolve(import.meta.dirname, "../docs/roadmap.html"), join(docs, "roadmap.html"));
}
const store = createRoadmapStore(join(root, "graph-mock", "docs"));
store.create({ id: "mock-review", title: "MOCK: Dependency graph review", status: "now", summary: "Synthetic data for manual review only. Inspect editor to schema, cycle-a to cycle-b, missing-service and legacy-api. Compare the two advisory reports for current versus stale declarations." });
const { modules, input } = scenario();
for (const module of modules) module.projectId = "graph-mock";
input.projectId = "graph-mock";
modules[0].title = "Shared schema";
modules[0].responsibility = "MOCK: Own shared card shapes and persistence compatibility.";
modules[1].title = "Card editor";
modules[1].responsibility = "MOCK: Produce card payloads using the shared schema.";
modules[2].title = "Card renderer";
modules[2].responsibility = "MOCK: Read persisted cards and preserve rendering compatibility.";
consume(modules[1], "missing-service", "missing-reference");
const legacy = moduleRecord("legacy-api", "graph-mock");
legacy.lifecycle = "archived";
consume(modules[2], legacy.id, "archived-provider");
const cycleA = moduleRecord("cycle-a", "graph-mock"), cycleB = moduleRecord("cycle-b", "graph-mock");
consume(cycleA, cycleB.id); consume(cycleB, cycleA.id);
cycleA.dependencies[0].reviewState = "inferred";
cycleA.dependencies[0].evidence[0].revision = "old-mock-revision";
consume(modules[2], "schema", "missing-contract");
modules[2].dependencies.at(-1)!.contractId = "removed-contract";
const independent = moduleRecord("standalone", "graph-mock");
independent.responsibility = "MOCK: No declared dependencies. This does not establish independence.";
modules.push(legacy, cycleA, cycleB, independent);
for (const module of modules) store.modules.create("graph-mock", module);
store.modules.analyze("graph-mock", input);
const saved = store.modules.get("graph-mock", "schema");
store.modules.replace("graph-mock", "schema", { ...saved.module, responsibility: saved.module.responsibility + " Updated after the first report to demonstrate stale declarations." }, saved.revision);
store.modules.analyze("graph-mock", { ...input, revision: "r2-mock", currentRevision: "r2-mock" });
const projects = [
  createRoadmapProject(join(root, "graph-mock"), "graph-mock", undefined, "MOCK: Dependency graph", { eyebrow: "MOCK / Manual review", title: "Module dependency playground", lede: "Synthetic declarations only. Explore normal dependencies, cycles, missing and archived providers, inferred assumptions and historical report freshness." }),
  createRoadmapProject(join(root, "empty-mock"), "empty-mock", undefined, "MOCK: Empty project"),
];
const server = Bun.serve({ hostname: "127.0.0.1", port: Number(process.env.ROADMAP_MOCK_PORT ?? 4178), fetch: createRoadmapHandler(store, projects[0].docsRoot, projects) });
console.log(`MOCK Studio: http://127.0.0.1:${server.port}/roadmap.html?project=graph-mock#module-graph-title`);
console.log(`Temporary mock data: ${root}`);
