import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapRuntime } from "../src/data.ts";
import { createRoadmapHandler } from "../src/http.ts";

let projectRoot: string;

beforeEach(() => {
  projectRoot = mkdtempSync(join(tmpdir(), "roadmap-studio-external-"));
});

afterEach(() => rmSync(projectRoot, { recursive: true, force: true }));

describe("portable project runtime", () => {
  test("stores and serves a project outside the lumen repository", async () => {
    const runtime = createRoadmapRuntime({ projectRoot });
    const feature = runtime.store.create({
      id: "external-feature",
      title: "External feature",
      status: "planned",
      summary: "A feature owned by another project.",
    });

    expect(feature.id).toBe("external-feature");
    expect(readFileSync(join(projectRoot, "docs/roadmap/features/external-feature/feature.json"), "utf8")).toContain("External feature");
    expect(runtime.config.projectRoot).toBe(projectRoot);
    expect(runtime.config.docsRoot).toBe(join(projectRoot, "docs"));

    const handler = createRoadmapHandler(runtime.store, runtime.config.docsRoot);
    const response = await handler(new Request("http://127.0.0.1:4177/api/roadmap"));
    expect(response.status).toBe(200);
    const body = await response.json() as { features: Array<{ id: string }> };
    expect(body.features.map(item => item.id)).toEqual(["external-feature"]);
  });
});
