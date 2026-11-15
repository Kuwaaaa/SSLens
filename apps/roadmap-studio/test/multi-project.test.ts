import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRoadmapHandler } from "../src/http.ts";
import { createRoadmapStore } from "../src/roadmap/store.ts";
import { createRoadmapProject, discoverRoadmapProjects, discoverRoadmapProjectsFromIndex } from "../src/projects.ts";

let root: string;
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("multi-project roadmap service", () => {
  test("discovers project folders and scopes overview requests", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-projects-"));
    const alphaRoot = join(root, "alpha");
    const betaRoot = join(root, "beta");
    const alphaStore = createRoadmapStore(join(alphaRoot, "docs"));
    const betaStore = createRoadmapStore(join(betaRoot, "docs"));
    alphaStore.create({ id: "alpha-feature", title: "Alpha feature", status: "now", summary: "Alpha overview", images: [{ src: "./roadmap/features/alpha-feature/assets/screenshot.png", alt: "Alpha screenshot", caption: "Review view" }] });
    mkdirSync(join(alphaRoot, "docs/roadmap/features/alpha-feature/assets"), { recursive: true });
    writeFileSync(join(alphaRoot, "docs/roadmap/features/alpha-feature/assets/screenshot.png"), Buffer.from([137, 80, 78, 71]));
    betaStore.create({ id: "beta-feature", title: "Beta feature", status: "next", summary: "Beta overview" });
    const projects = discoverRoadmapProjects(root);
    expect(projects.map(project => project.id)).toEqual(["alpha", "beta"]);
    const handler = createRoadmapHandler(projects[0].store, projects[0].docsRoot, projects);

    const list = await handler(new Request("http://127.0.0.1:4177/api/roadmap/projects"));
    expect(list.status).toBe(200);
    expect((await list.json()).map((project: { id: string }) => project.id)).toEqual(["alpha", "beta"]);

    const alpha = await handler(new Request("http://127.0.0.1:4177/roadmap/features/alpha-feature/assets/screenshot.png?project=alpha"));
    expect(alpha.status).toBe(200);
    expect(alpha.headers.get("content-type")).toContain("image/png");

    const beta = await handler(new Request("http://127.0.0.1:4177/api/roadmap?project=beta"));
    expect(beta.status).toBe(200);
    expect((await beta.json()).features.map((feature: { id: string }) => feature.id)).toEqual(["beta-feature"]);

    const missing = await handler(new Request("http://127.0.0.1:4177/api/roadmap?project=missing"));
    expect(missing.status).toBe(404);
  });


  test("discovers projects from an explicit index with paths outside the workspace", () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-index-"));
    const projectRoot = join(root, "external", "fishman");
    const store = createRoadmapStore(join(projectRoot, "docs"));
    store.create({ id: "fishman-feature", title: "Fishman feature", status: "now", summary: "External project" });
    const indexPath = join(root, "roadmap-projects.json");
    writeFileSync(indexPath, JSON.stringify({ version: 1, projects: [{ id: "fishman", name: "Fishman", header: { eyebrow: "FishMan / Roadmap", title: "Next FishMan cut.", lede: "External project header." }, projectRoot: "external/fishman" }] }));
    const projects = discoverRoadmapProjectsFromIndex(indexPath);
    expect(projects.map(project => project.id)).toEqual(["fishman"]);
    expect(projects[0].projectRoot).toBe(projectRoot);
    expect(projects[0].header.title).toBe("Next FishMan cut.");
    expect(projects[0].store.read().features[0].id).toBe("fishman-feature");
  });

  test("keeps the single-project default descriptor", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-single-"));
    const project = createRoadmapProject(root, "default");
    const handler = createRoadmapHandler(project.store, project.docsRoot);
    const response = await handler(new Request("http://127.0.0.1:4177/api/roadmap/projects"));
    expect(response.status).toBe(200);
    expect((await response.json())[0].id).toBe("default");
  });
});