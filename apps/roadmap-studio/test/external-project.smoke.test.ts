import { describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createRoadmapProjectConfig } from "../src/config.ts";
import { createRoadmapStore } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";

const fixture = resolve(import.meta.dir, "fixtures/external-project");

describe("external project fixture", () => {
  test("uses the configured external docs root for canonical data and HTTP projections", async () => {
    const projectRoot = mkdtempSync(join(tmpdir(), "roadmap-studio-external-"));
    try {
      cpSync(fixture, projectRoot, { recursive: true });
      const config = createRoadmapProjectConfig({ projectRoot });
      const store = createRoadmapStore(config.docsRoot);
      const handler = createRoadmapHandler(store, config.docsRoot);

      expect(config.docsRoot).toBe(join(projectRoot, "docs"));
      expect(store.list().map((feature) => feature.id)).toEqual(["example-feature"]);
      const created = store.create({ id: "external-only", title: "External only", status: "planned", summary: "Stored outside lumen." });
      expect(created.id).toBe("external-only");
      expect(readFileSync(join(projectRoot, "docs/roadmap/features/external-only/feature.json"), "utf8")).toContain("External only");

      const response = await handler(new Request("http://127.0.0.1:4177/api/roadmap"));
      expect(response.status).toBe(200);
      const index = await response.json() as { features: Array<{ id: string }> };
      expect(index.features.map((feature) => feature.id)).toEqual(["example-feature", "external-only"]);
      expect(readFileSync(join(projectRoot, "docs/roadmap.json"), "utf8")).toContain("external-only");
    } finally {
      rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
