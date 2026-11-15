import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore } from "../src/roadmap/store.ts";

let root: string;
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); });

test("MCP organization tools and agent briefs stay scoped to their projects", async () => {
  root = mkdtempSync(join(tmpdir(), "roadmap-program-mcp-"));
  for (const project of ["alpha", "beta"]) {
    const store = createRoadmapStore(join(root, project, "docs"));
    store.create({ id: "direction", title: `${project} direction`, summary: `${project} constraints`, status: "now", kind: "program" });
    store.create({ id: "source", title: `${project} source`, summary: "Deliverable", status: "ongoing", programId: "direction" });
    store.createIteration("source", { id: "v2", title: "Second round", goal: "Improve", acceptanceCriteria: [], status: "ongoing", progress: 40 });
  }
  const tool = (name: string, args: object) => ({ method: "tools/call", params: { name, arguments: args } });
  const messages = [
    { method: "initialize", params: {} },
    { method: "tools/list", params: {} },
    tool("get_feature_relations", { projectId: "alpha", featureId: "source" }),
    tool("extract_iteration", { projectId: "alpha", featureId: "source", iterationId: "v2", id: "independent" }),
    tool("list_features", { projectId: "beta" }),
    { method: "resources/read", params: { uri: "roadmap://projects/alpha/features/source/agent-brief" } },
    tool("get_feature_relations", { projectId: "beta", featureId: "source" }),
    tool("extract_iteration", { projectId: "alpha", featureId: "source", iterationId: "v2", id: "duplicate" }),
    tool("create_feature", { projectId: "beta", id: "bad", title: "Bad", summary: "Foreign origin", status: "planned", origin: { featureId: "independent" } }),
  ];
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/mcp.ts"), "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(messages.map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message })).join("\n") + "\n"); child.stdin.end();
  const output = await new Response(child.stdout).text(); const stderr = await new Response(child.stderr).text();
  expect(await child.exited).toBe(0); expect(stderr).toBe("");
  const results = output.trim().split("\n").map(line => JSON.parse(line));
  expect(results[1].result.tools.map((item: { name: string }) => item.name)).toContain("extract_iteration");
  expect(JSON.parse(results[2].result.content[0].text).program.title).toBe("alpha direction");
  expect(JSON.parse(results[3].result.content[0].text).origin).toEqual({ featureId: "source", iterationId: "v2" });
  const brief = results[5].result.contents[0].text;
  expect(brief).toContain("alpha direction"); expect(brief).toContain("independent"); expect(brief).not.toContain("beta direction");
  expect(JSON.parse(results[6].result.content[0].text).extractedIterations).toEqual([]);
  expect(results[7].result.isError).toBe(true); expect(results[7].result.content[0].text).toContain("extracted");
  expect(results[8].result.isError).toBe(true); expect(results[8].result.content[0].text).toContain("origin");
});
