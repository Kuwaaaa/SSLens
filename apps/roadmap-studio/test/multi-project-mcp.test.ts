import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let root: string;
afterEach(() => rmSync(root, { recursive: true, force: true }));

function feature(id: string) {
  return { id, title: id, status: "now", summary: `${id} summary` };
}

describe("multi-project roadmap MCP", () => {
  test("requires projectId and writes each feature to its selected project", async () => {
    root = mkdtempSync(join(tmpdir(), "roadmap-mcp-projects-"));
    mkdirSync(join(root, "alpha", "docs", "roadmap"), { recursive: true });
    mkdirSync(join(root, "beta", "docs", "roadmap"), { recursive: true });
    const appMcp = join(import.meta.dir, "../src/mcp.ts");
    const messages = [
      { method: "initialize", params: {} },
      { method: "tools/call", params: { name: "list_projects", arguments: {} } },
      { method: "tools/call", params: { name: "create_feature", arguments: feature("missing-scope") } },
      { method: "tools/call", params: { name: "create_feature", arguments: { ...feature("alpha-feature"), projectId: "alpha" } } },
      { method: "tools/call", params: { name: "create_feature", arguments: { ...feature("beta-feature"), projectId: "beta" } } },
      { method: "tools/call", params: { name: "list_features", arguments: { projectId: "beta" } } },
      { method: "resources/read", params: { uri: "roadmap://projects/alpha/features/alpha-feature" } },
      { method: "tools/call", params: { name: "update_feature", arguments: { projectId: "alpha", featureId: "alpha-feature", patch: { priority: "urgent" } } } },
      { method: "tools/call", params: { name: "list_features", arguments: { projectId: "alpha" } } },
    ];
    const child = Bun.spawn([process.execPath, appMcp, "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    const body = messages.map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message })).join("\n") + "\n";
    child.stdin.write(body);
    child.stdin.end();
    const output = await new Response(child.stdout).text();
    const stderr = await new Response(child.stderr).text();
    expect(await child.exited).toBe(0);
    expect(stderr).toBe("");
    const results = output.trim().split("\n").map(value => JSON.parse(value));
    expect(results[1].result.content[0].text).toContain('"requiresProjectId": true');
    expect(results[2].result.isError).toBe(true);
    expect(results[2].result.content[0].text).toContain("projectId is required");
    expect(JSON.parse(results[5].result.content[0].text).features.map((item: { id: string }) => item.id)).toEqual(["beta-feature"]);
    expect(JSON.parse(results[6].result.contents[0].text).id).toBe("alpha-feature");
    const created = JSON.parse(results[3].result.content[0].text);
    const modified = JSON.parse(results[7].result.content[0].text);
    expect(created.modifiedAt).toMatch(/T.*\.\d{3}Z$/);
    expect(modified.modifiedAt > created.modifiedAt).toBe(true);
    expect(modified.updatedAt).toBe(created.updatedAt);
    const overview = JSON.parse(results[8].result.content[0].text).features[0];
    expect(overview.modifiedAt).toBe(modified.modifiedAt);
    expect(overview.priority).toBe("urgent");
  });
});

test("exposes review sessions and annotation lifecycle through MCP", async () => {
  root = mkdtempSync(join(tmpdir(), "roadmap-mcp-review-"));
  mkdirSync(join(root, "alpha", "docs", "roadmap"), { recursive: true });
  const appMcp = join(import.meta.dir, "../src/mcp.ts");
  const messages = [
    { method: "initialize", params: {} },
    { method: "tools/call", params: { name: "create_feature", arguments: { projectId: "alpha", id: "review-feature", title: "Review feature", status: "now", summary: "Review summary" } } },
    { method: "tools/call", params: { name: "create_review_session", arguments: { projectId: "alpha", featureId: "review-feature", title: "Human review" } } },
  ];
  const child = Bun.spawn([process.execPath, appMcp, "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(messages.map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message })).join("\n") + "\n");
  child.stdin.end();
  const output = await new Response(child.stdout).text();
  const stderr = await new Response(child.stderr).text();
  expect(await child.exited).toBe(0);
  expect(stderr).toBe("");
  const results = output.trim().split("\n").map(value => JSON.parse(value));
  const session = JSON.parse(results[2].result.content[0].text);
  expect(session.featureId).toBe("review-feature");

  const annotationRequest = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "create_review_annotation", arguments: { projectId: "alpha", sessionId: session.id, featureId: "review-feature", target: { type: "text-range", assetId: "note.md", exact: "review me", contentHash: "v1" }, type: "issue", body: "Clarify this text." } } };
  const followup = Bun.spawn([process.execPath, appMcp, "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  followup.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: {} }) + "\n" + JSON.stringify(annotationRequest) + "\n");
  followup.stdin.end();
  const followupOutput = await new Response(followup.stdout).text();
  expect(await followup.exited).toBe(0);
  const annotationResult = followupOutput.trim().split("\n").map(value => JSON.parse(value))[1];
  const annotation = JSON.parse(annotationResult.result.content[0].text);
  expect(annotation.status).toBe("open");
  const conflict = Bun.spawn([process.execPath, appMcp, "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  conflict.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: {} }) + "\n" + JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_review_annotation", arguments: { projectId: "alpha", sessionId: session.id, annotationId: annotation.id, revision: '"stale"', status: "resolved" } } }) + "\n");
  conflict.stdin.end();
  const conflictOutput = await new Response(conflict.stdout).text();
  expect(await conflict.exited).toBe(0);
  const conflictResult = conflictOutput.trim().split("\n").map(value => JSON.parse(value))[1];
  expect(conflictResult.result.isError).toBe(true);
  expect(conflictResult.result.content[0].text).toContain("revision");
});




test("exposes project-scoped Bus CRUD, startup summary, feed polling, and resource", async () => {
  root = mkdtempSync(join(tmpdir(), "roadmap-mcp-bus-"));
  mkdirSync(join(root, "alpha", "docs", "roadmap"), { recursive: true });
  const appMcp = join(import.meta.dir, "../src/mcp.ts");
  const messages = [
    { method: "initialize", params: {} },
    { method: "tools/call", params: { name: "create_feature", arguments: { projectId: "alpha", id: "source", title: "Source", status: "now", summary: "Source" } } },
    { method: "tools/call", params: { name: "create_feature", arguments: { projectId: "alpha", id: "target", title: "Target", status: "now", summary: "Target" } } },
    { method: "tools/call", params: { name: "create_bus_request", arguments: { projectId: "alpha", sourceFeatureId: "source", targetFeatureId: "target", title: "Coordinate", body: "Review this change", priority: "high", authorType: "agent" } } },
    { method: "tools/call", params: { name: "read_agent_bus_summary", arguments: { projectId: "alpha" } } },
    { method: "resources/read", params: { uri: "roadmap://projects/alpha/bus/agent-summary" } },
  ];
  const child = Bun.spawn([process.execPath, appMcp, "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(messages.map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message })).join("\n") + "\n");
  child.stdin.end();
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  expect(await new Response(child.stderr).text()).toBe("");
  const results = output.trim().split("\n").map(value => JSON.parse(value));
  const created = JSON.parse(results[3].result.content[0].text);
  expect(created.targetFeatureId).toBe("target");
  expect(JSON.parse(results[4].result.content[0].text).activeCount).toBe(1);
  expect(JSON.parse(results[5].result.contents[0].text).requests[0].id).toBe(created.id);
});
