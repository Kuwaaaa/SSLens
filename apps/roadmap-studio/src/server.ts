import { createRoadmapData } from "./data.ts";
import { defaultProjectsIndex, parseRoadmapArgs } from "./config.ts";
import { createRoadmapHandler } from "./http.ts";
import { createRoadmapProject, discoverRoadmapProjects, discoverRoadmapProjectsFromIndex } from "./projects.ts";
const { config } = parseRoadmapArgs(process.argv.slice(2));
const { store } = createRoadmapData(config);
const projects = config.projectsIndex ? discoverRoadmapProjectsFromIndex(config.projectsIndex) : config.projectsRoot ? discoverRoadmapProjects(config.projectsRoot) : (() => { const index = defaultProjectsIndex(config.docsRoot); return index ? discoverRoadmapProjectsFromIndex(index) : [createRoadmapProject(config.projectRoot, "default")]; })();
const registeredProjects = projects.length ? projects : [createRoadmapProject(config.projectRoot, "default")];
const server = Bun.serve({ hostname: process.env.ROADMAP_HOST ?? "127.0.0.1", port: Number(process.env.ROADMAP_PORT ?? 14177), fetch: createRoadmapHandler(store, config.docsRoot, registeredProjects) });
console.log(`Roadmap Studio listening on http://${server.hostname}:${server.port}`);
console.log(`Project root: ${config.projectRoot}`);
console.log(`Docs root: ${config.docsRoot}`);

