import { createRoadmapData } from "./data.ts";
import { parseRoadmapArgs } from "./config.ts";
import { createRoadmapProject, discoverRoadmapProjects, discoverRoadmapProjectsFromIndex } from "./projects.ts";
import { defaultProjectsIndex } from "./config.ts";
import { readFileSync } from "node:fs";
const usage = `Usage: bun apps/roadmap-studio/src/cli.ts [options] category list|replace|assign <projectId> ... | module list|get|create|replace <projectId> ... | module-analysis list|get|create|route <projectId> ... | reindex|thread create|thread update|changeset create|attention list|attention acknowledge|attention resolve|handoff create`;
function input(value: string | undefined, label: string): unknown { if (!value) throw new Error(`${label} is required\n\n${usage}`); const source = value.startsWith("@") ? readFileSync(value.slice(1), "utf8") : value; try { return JSON.parse(source); } catch { throw new Error(`${label} must be valid JSON or @path-to-json`); } }
function print(value: unknown) { console.log(JSON.stringify(value, null, 2)); }
try {
  const { config, rest } = parseRoadmapArgs(process.argv.slice(2));
  const { store } = createRoadmapData(config);
  const [resource, action, first, second] = rest;
  // Explicit project id is positional for module commands; discovery mirrors MCP.
  if (resource === "module" || resource === "module-analysis" || resource === "category") {
    if (!first) throw new Error(`${resource} commands require a project id`);
    const index = config.projectsIndex ?? (!config.projectsRoot ? defaultProjectsIndex(config.docsRoot) : undefined);
    const projects = index ? discoverRoadmapProjectsFromIndex(index) : config.projectsRoot ? discoverRoadmapProjects(config.projectsRoot) : [createRoadmapProject(config.projectRoot, "default", config.docsRoot)];
    const selected = projects.find(p => p.id === first);
    if (!selected) throw new Error(`Unknown roadmap project: ${first}`);
    if (resource === "category") {
      if (action === "list") print(selected.store.listCategories());
      else if (action === "replace") print(selected.store.replaceCategories(input(second, "categories"), rest[4]));
      else if (action === "assign") print(selected.store.assignCategories(input(second, "assignments")));
      else throw new Error("Expected category list|replace|assign <projectId> ...");
      process.exit(0);
    }
    const modules = selected.store.modules;
    if (resource === "module") {
      if (action === "list") { if (second && second !== "--include-archived") throw new Error("Expected --include-archived"); print(modules.list(first, second === "--include-archived")); }
      else if (action === "get") print(modules.get(first, second!));
      else if (action === "create") print(modules.create(first, input(second, "module")));
      else if (action === "replace") print(modules.replace(first, second!, input(rest[4], "module"), rest[5]!));
      else throw new Error("Expected module list|get|create|replace <projectId> ...");
    } else {
      if (action === "list") print(modules.listAnalyses(first));
      else if (action === "get") print(modules.getAnalysis(first, second!, rest[4]));
      else if (action === "route") print(selected.store.routeModuleAnalysis(first, second!));
      else if (action === "create") print(modules.analyze(first, input(second, "analysis input"), rest[4]));
      else throw new Error("Expected module-analysis list|get|create|route <projectId> ...");
    }
    process.exit(0);
  }
  if (resource === "reindex") { print(store.reindex()); process.exit(0); }
  if (resource === "thread" && action === "create") { print(store.createThread(input(first, "thread"))); process.exit(0); }
  if (resource === "thread" && action === "update") { print(store.updateThread(first!, input(second, "thread patch"), rest[4])); process.exit(0); }
  if (resource === "changeset" && action === "create") { print(store.createChangeset(input(first, "changeset"))); process.exit(0); }
  if (resource === "attention" && action === "list") { print(store.listAttentions({ featureId: first, status: second })); process.exit(0); }
  if (resource === "attention" && (action === "acknowledge" || action === "resolve")) { print(store.updateAttention(first!, action === "acknowledge" ? "acknowledged" : "resolved", second)); process.exit(0); }
  if (resource === "handoff" && action === "create") { print(store.createHandoff(input(first, "handoff"))); process.exit(0); }
  throw new Error(usage);
} catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
