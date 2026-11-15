import { existsSync } from "node:fs";
import { join } from "node:path";
import { isAbsolute, resolve } from "node:path";
export type RoadmapProjectConfig = { projectRoot: string; docsRoot: string; roadmapRoot: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string };
export function defaultProjectsIndex(docsRoot: string): string | undefined {
  const candidate = join(docsRoot, "roadmap-projects.json");
  return existsSync(candidate) ? candidate : undefined;
}
function pathValue(value: string | undefined): string | undefined { return value?.trim() ? resolve(value.trim()) : undefined; }
export function resolveRoadmapConfig(options: { projectRoot?: string; docsRoot?: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string } = {}): RoadmapProjectConfig {
  const projectRoot = pathValue(options.projectRoot ?? process.env.ROADMAP_PROJECT_ROOT) ?? resolve(process.cwd());
  const docsRoot = pathValue(options.docsRoot ?? process.env.ROADMAP_DOCS_ROOT) ?? join(projectRoot, "docs");
  const publicRoot = pathValue(options.publicRoot ?? process.env.ROADMAP_PUBLIC_ROOT);
  const projectsRoot = pathValue(options.projectsRoot ?? process.env.ROADMAP_PROJECTS_ROOT);
  const projectsIndex = pathValue(options.projectsIndex ?? process.env.ROADMAP_PROJECTS_INDEX);
  if (projectsRoot && projectsIndex) throw new Error("Use either --projects-root or --projects-index, not both");
  return { projectRoot, docsRoot, roadmapRoot: join(docsRoot, "roadmap"), ...(publicRoot ? { publicRoot } : {}), ...(projectsRoot ? { projectsRoot } : {}), ...(projectsIndex ? { projectsIndex } : {}) };
}
export function parseRoadmapPathArgs(args: string[]) {
  const options: { projectRoot?: string; docsRoot?: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string } = {}; const rest: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const match = args[i].match(/^--(project-root|docs-root|public-root|projects-root|projects-index)=(.+)$/);
    if (match) { options[match[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase()) as keyof typeof options] = match[2]; continue; }
    if (["--project-root", "--docs-root", "--public-root", "--projects-root", "--projects-index"].includes(args[i])) {
      const value = args[++i]; if (!value) throw new Error(`${args[i - 1]} requires a path`);
      options[args[i - 1].slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase()) as keyof typeof options] = value; continue;
    }
    rest.push(args[i]);
  }
  return { options, config: resolveRoadmapConfig(options), rest };
}
export function assertWithinProject(config: RoadmapProjectConfig, path: string): void {
  const absolute = resolve(path); const separator = process.platform === "win32" ? "\\" : "/";
  if (config.projectRoot !== absolute && !absolute.startsWith(`${config.projectRoot}${separator}`)) throw new Error(`Path is outside project root: ${absolute}`);
  if (!isAbsolute(absolute)) throw new Error("Path must be absolute after resolution");
}
export function createRoadmapProjectConfig(options: { projectRoot?: string; docsRoot?: string; publicRoot?: string; projectsRoot?: string; projectsIndex?: string } = {}): RoadmapProjectConfig { return resolveRoadmapConfig(options); }
export function parseRoadmapArgs(args: string[]) { return parseRoadmapPathArgs(args); }
