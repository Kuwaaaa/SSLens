import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { createRoadmapStore, type RoadmapStore } from "./roadmap/store.ts";

export type RoadmapProjectHeader = { eyebrow: string; title: string; lede: string };

export type RoadmapProject = {
  id: string;
  name: string;
  header: RoadmapProjectHeader;
  projectRoot: string;
  docsRoot: string;
  store: RoadmapStore;
};

export type RoadmapProjectIndexEntry = {
  id: string;
  name?: string;
  header?: RoadmapProjectHeader;
  projectRoot: string;
  docsRoot?: string;
};

export type RoadmapProjectIndex = {
  version: 1;
  projects: RoadmapProjectIndexEntry[];
};

function projectIdFromName(name: string): string {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return normalized || "project";
}

function isRoadmapProject(projectRoot: string): boolean {
  const docsRoot = join(projectRoot, "docs");
  return existsSync(join(docsRoot, "roadmap")) || existsSync(join(docsRoot, "roadmap.json"));
}

function normalizeHeader(header: RoadmapProjectHeader | undefined, name: string): RoadmapProjectHeader {
  const value = header ?? {} as RoadmapProjectHeader;
  return {
    eyebrow: typeof value.eyebrow === "string" && value.eyebrow.trim() ? value.eyebrow.trim().slice(0, 120) : `Roadmap / ${new Date().getFullYear()}`,
    title: typeof value.title === "string" && value.title.trim() ? value.title.trim().slice(0, 180) : `What is becoming next in ${name}.`,
    lede: typeof value.lede === "string" && value.lede.trim() ? value.lede.trim().slice(0, 600) : `A readable view of the work shaping ${name}.`,
  };
}

function resolveConfiguredPath(value: string, basePath: string): string {
  return resolve(isAbsolute(value) ? value : join(basePath, value));
}

export function createRoadmapProject(projectRoot: string, id = projectIdFromName(basename(resolve(projectRoot))), docsRoot?: string, name?: string, header?: RoadmapProjectHeader): RoadmapProject {
  const root = resolve(projectRoot);
  const resolvedDocsRoot = docsRoot ? resolve(docsRoot) : join(root, "docs");
  const resolvedName = name ?? basename(root);
  return { id, name: resolvedName, header: normalizeHeader(header, resolvedName), projectRoot: root, docsRoot: resolvedDocsRoot, store: createRoadmapStore(resolvedDocsRoot) };
}

export function discoverRoadmapProjects(projectsRoot: string): RoadmapProject[] {
  const root = resolve(projectsRoot);
  if (!existsSync(root)) return [];
  const used = new Set<string>();
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
    .map(entry => join(root, entry.name))
    .filter(isRoadmapProject)
    .map(projectRoot => {
      const baseId = projectIdFromName(basename(projectRoot));
      let id = baseId;
      let suffix = 2;
      while (used.has(id)) id = `${baseId}-${suffix++}`;
      used.add(id);
      return createRoadmapProject(projectRoot, id);
    });
}

export function discoverRoadmapProjectsFromIndex(indexPath: string): RoadmapProject[] {
  const absoluteIndexPath = resolve(indexPath);
  if (!existsSync(absoluteIndexPath)) return [];
  const parsed = JSON.parse(readFileSync(absoluteIndexPath, "utf8")) as Partial<RoadmapProjectIndex>;
  if (parsed.version !== 1 || !Array.isArray(parsed.projects)) throw new Error(`Invalid roadmap project index: ${absoluteIndexPath}`);
  const indexRoot = dirname(absoluteIndexPath);
  const used = new Set<string>();
  return parsed.projects.map((entry) => {
    if (!entry || typeof entry.id !== "string" || !entry.id.trim() || typeof entry.projectRoot !== "string" || !entry.projectRoot.trim()) {
      throw new Error(`Invalid project entry in roadmap project index: ${absoluteIndexPath}`);
    }
    const id = entry.id.trim();
    if (used.has(id)) throw new Error(`Duplicate project id in roadmap project index: ${id}`);
    used.add(id);
    const projectRoot = resolveConfiguredPath(entry.projectRoot, indexRoot);
    const docsRoot = entry.docsRoot ? resolveConfiguredPath(entry.docsRoot, projectRoot) : undefined;
    return createRoadmapProject(projectRoot, id, docsRoot, entry.name?.trim() || undefined, entry.header);
  });
}

export function projectDescriptor(project: RoadmapProject) {
  return { id: project.id, name: project.name, header: project.header, projectRoot: project.projectRoot, docsRoot: project.docsRoot };
}
