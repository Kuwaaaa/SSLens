import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, featureRevision } from "./store.ts";
import { createRoadmapHandler } from "../roadmap-http.ts";

let root: string;
let store: ReturnType<typeof createRoadmapStore>;
let handler: ReturnType<typeof createRoadmapHandler>;
const input = (id = "sample-feature") => ({ id, title: "Sample feature", status: "now", summary: "An outcome for readers." });
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "lumen-roadmap-test-"));
  store = createRoadmapStore(root); handler = createRoadmapHandler(store, root);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const request = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => handler(new Request(`http://127.0.0.1:4177${path}`, {
  method, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
}));

describe("feature-owned storage", () => {
  test("registration, patch, archive, restore and compact projections", () => {
    const feature = store.create(input());
    expect(store.readNote(feature.id)).toContain("## Verification");
    expect(store.patch(feature.id, { why: "Participation", progress: 25 }).progress).toBe(25);
    const index = JSON.parse(readFileSync(join(root, "roadmap.json"), "utf8"));
    expect(index.features[0].featurePath).toContain("sample-feature/feature.json");
    expect(index.features[0].why).toBeUndefined();
    store.archive(feature.id); expect(store.list()).toHaveLength(0);
    expect(store.list({ includeArchived: true })).toHaveLength(1);
    expect(store.readMarkdown()).not.toContain("### Sample feature");
    expect(store.restore(feature.id).archivedAt).toBeUndefined();
    expect(store.list({ status: "active" })).toHaveLength(1);
    expect(store.readMarkdown()).toContain("Sample feature");
    expect(() => store.create(input())).toThrow("already exists");
  });
  test("canonical discovery and reindex do not trust a missing/corrupt index", () => {
    store.create(input());
    writeFileSync(join(root, "roadmap.json"), "broken");
    expect(store.get("sample-feature").title).toBe("Sample feature");
    store.reindex(); expect(JSON.parse(readFileSync(join(root, "roadmap.json"), "utf8")).features).toHaveLength(1);
    rmSync(join(root, "roadmap.json")); store.reindex(); expect(store.list()).toHaveLength(1);
  });
  test("optimistic revisions, cross-process lock, and preserved data", () => {
    const feature = store.create(input()); const revision = featureRevision(feature);
    store.patch(feature.id, { summary: "Revised" }, revision);
    expect(() => store.patch(feature.id, { summary: "Stale" }, revision)).toThrow("changed");
    mkdirSync(join(root, "roadmap", ".write-lock"));
    expect(() => store.patch(feature.id, { title: "Unsafe" })).toThrow("busy");
    expect(store.get(feature.id).summary).toBe("Revised");
    rmdirSync(join(root, "roadmap", ".write-lock"));
  });
  test("stage selection queues previous stage; historical logs do not regress dates", () => {
    store.create(input());
    store.setStage("sample-feature", "first", { title: "First", status: "now" });
    store.setStage("sample-feature", "second", { title: "Second", status: "now" });
    expect(store.get("sample-feature").stages?.map(s => s.status)).toEqual(["next", "now"]);
    store.appendUpdate("sample-feature", { date: "2026-01-01", text: "Historical note" });
    expect(store.get("sample-feature").lastWorkedAt).not.toBe("2026-01-01");
  });
  test("projection failure reports saved canonical content, then reindex repairs", () => {
    store.create(input()); rmSync(join(root, "roadmap.md")); mkdirSync(join(root, "roadmap.md"));
    expect(() => store.patch("sample-feature", { summary: "Saved anyway" })).toThrow("Feature saved");
    expect(store.get("sample-feature").summary).toBe("Saved anyway");
    rmdirSync(join(root, "roadmap.md")); store.reindex(); expect(store.readMarkdown()).toContain("Saved anyway");
  });
  test("corrupt persisted content is an explicit storage error", () => {
    store.create(input()); writeFileSync(join(root, "roadmap/features/sample-feature/feature.json"), "{}");
    expect(() => store.read()).toThrow("Invalid feature file");
  });
});


describe("thread context and project impact ledger", () => {
  test("creates a soft-boundary thread, changeset, and dependent feature attention", () => {
    store.create({ ...input("reader"), title: "Reader", watch: { contracts: ["lens-schema-v2"], paths: ["apps/extension/src/lens/**"] } });
    store.create({ ...input("companion"), title: "Companion", dependencies: ["lens-schema-v2"] });
    const thread = store.createThread({ id: "reader-review", primaryFocus: { featureId: "reader", iterationId: "iteration-03", objective: "Review reader" }, scope: { primaryPaths: ["apps/extension/src/lens/Reader.tsx"], observedPaths: ["packages/schema/src/lens.ts"], changedPaths: [] } });
    const result = store.createChangeset({ id: "reader-schema-change", threadId: thread.id, source: { featureId: "reader", iterationId: "iteration-03" }, repository: { baseCommit: "abc123", workingTree: "dirty-related" }, scope: { primaryPaths: ["apps/extension/src/lens/Reader.tsx"], observedPaths: ["packages/schema/src/lens.ts"], changedPaths: ["packages/schema/src/lens.ts"], changedContracts: ["lens-schema-v2"] }, summary: "Schema changed", status: "verified" });
    expect(result.attentions).toHaveLength(1);
    expect(result.attentions[0].targetFeatureId).toBe("companion");
    expect(result.attentions[0].reason.kind).toBe("dependency");
    expect(store.listAttentions({ featureId: "companion", status: "open" })).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(root, "roadmap-attentions.json"), "utf8"))).toHaveLength(1);
    expect(store.updateAttention(result.attentions[0].attentionId, "acknowledged").status).toBe("acknowledged");
    expect(JSON.parse(readFileSync(join(root, "roadmap-attentions.json"), "utf8"))[0].status).toBe("acknowledged");
    const handoff = store.createHandoff({ id: "reader-handoff", threadId: thread.id, primaryFocus: { featureId: "reader", iterationId: "iteration-03" }, repository: { baseCommit: "abc123", workingTree: "dirty-related" }, completedForPrimaryFocus: ["Reader review"], discoveredOutsidePrimaryFocus: ["Companion may need schema review"], projectAttention: [{ attentionId: result.attentions[0].attentionId, targetFeatureId: "companion", status: "acknowledged" }], continueFrom: ["Review Companion rendering"], decisionsToPreserve: ["Keep Markdown as source"], verification: [{ command: "bun test", status: "passed", exitCode: 0 }], blockers: [] });
    expect(store.readHandoffs()[0].id).toBe(handoff.id);
  });
});


describe("thread HTTP workspace contract", () => {
  test("serves thread detail, handoff creation, attention transitions, and missing threads", async () => {
    store.create({ ...input("reader"), watch: { contracts: ["lens-schema-v2"], paths: ["apps/extension/src/lens/**"] } });
    store.create({ ...input("companion"), dependencies: ["lens-schema-v2"] });
    const threadResponse = await request("/api/roadmap/threads", "POST", { id: "reader-thread", primaryFocus: { featureId: "reader", iterationId: "iteration-01", objective: "Review reader" }, scope: { primaryPaths: [], observedPaths: [], changedPaths: [] } });
    expect(threadResponse.status).toBe(201);
    const thread = await threadResponse.json();
    const threadDetail = await request(`/api/roadmap/threads/${thread.id}`);
    expect(threadDetail.status).toBe(200);
    expect((await threadDetail.json()).primaryFocus.featureId).toBe("reader");
    expect((await request("/api/roadmap/threads/no-such-thread")).status).toBe(404);
    const changesetResponse = await request("/api/roadmap/changesets", "POST", { id: "reader-change", threadId: "reader-thread", source: { featureId: "reader" }, repository: { workingTree: "clean" }, scope: { primaryPaths: [], observedPaths: [], changedPaths: ["apps/extension/src/lens/Reader.tsx"], changedContracts: ["lens-schema-v2"] }, summary: "Reader path changed" });
    expect(changesetResponse.status).toBe(201);
    const attentionList = await request("/api/roadmap/attentions?featureId=companion");
    expect(attentionList.status).toBe(200);
    const attentions = await attentionList.json();
    expect(attentions).toHaveLength(1);
    const attentionId = attentions[0].attentionId;
    const acknowledged = await request(`/api/roadmap/attentions/${attentionId}/acknowledge`, "POST");
    expect(acknowledged.status).toBe(200);
    expect((await acknowledged.json()).status).toBe("acknowledged");
    expect(acknowledged.headers.get("etag")).toBeTruthy();
    const handoff = await request("/api/roadmap/handoffs", "POST", { id: "reader-http-handoff", threadId: "reader-thread", changesetIds: ["reader-change"], repository: { workingTree: "clean" }, completedForPrimaryFocus: ["Reader review"], discoveredOutsidePrimaryFocus: ["Companion needs review"], projectAttention: [{ attentionId, targetFeatureId: "companion", status: "acknowledged" }], continueFrom: ["Review Companion rendering"], decisionsToPreserve: ["Keep Thread as a soft boundary"], verification: [{ command: "bun test scripts/roadmap/roadmap.test.ts", status: "passed", exitCode: 0 }], blockers: [] });
    expect(handoff.status).toBe(201);
    expect((await handoff.json()).threadId).toBe("reader-thread");
    expect((await request("/api/roadmap/handoffs")).status).toBe(200);
  });
});

describe("validation", () => {
  for (const [field, value] of Object.entries({ id: "../escape", title: "", status: "unknown", summary: 123, progress: 101, nextActions: "text", links: [{ label: "Unsafe", href: "javascript:alert(1)" }], lastWorkedAt: "2026-02-30", stages: [{ id: "one", title: "One", status: "bad" }] })) {
    test(`rejects invalid ${field}`, () => expect(() => store.create({ ...input(), [field]: value })).toThrow());
  }
  test("readonly and unknown fields, duplicate stages and multiple current stages", () => {
    store.create(input());
    for (const value of [{ id: "renamed" }, { notePath: "../file" }, { unexpected: true }, { title: null }, { progress: NaN }]) expect(() => store.patch("sample-feature", value)).toThrow();
    const stage = { id: "one", title: "One", status: "now" };
    expect(() => store.patch("sample-feature", { stages: [stage, stage] })).toThrow();
    expect(() => store.patch("sample-feature", { stages: [stage, { ...stage, id: "two" }] })).toThrow();
  });
});

describe("HTTP contract", () => {
  test("CRUD, ETag conflict, DELETE archive, restore and detail note", async () => {
    const created = await request("/api/roadmap/features", "POST", input()); expect(created.status).toBe(201);
    const etag = created.headers.get("etag")!;
    expect((await request("/api/roadmap/features/sample-feature", "PATCH", { progress: 50 }, { "If-Match": etag })).status).toBe(200);
    expect((await request("/api/roadmap/features/sample-feature", "PATCH", { progress: 70 }, { "If-Match": etag })).status).toBe(412);
    expect((await request("/api/roadmap/features/sample-feature", "DELETE")).status).toBe(200);
    expect((await (await request("/api/roadmap")).json()).features).toHaveLength(0);
    expect((await request("/api/roadmap/features/sample-feature/restore", "POST")).status).toBe(200);
    expect(await (await request("/api/roadmap/features/sample-feature/note")).text()).toContain("Context");
    expect((await request("/api/roadmap/features?status=active")).status).toBe(200);
  });
  test("methods, malformed/oversize payloads, validation and absent features", async () => {
    expect((await request("/api/roadmap", "POST")).status).toBe(405);
    expect((await request("/api/roadmap/features/no-such-feature")).status).toBe(404);
    expect((await request("/api/roadmap/features?includeArchived=yes")).status).toBe(422);
    expect((await request("/api/roadmap/features", "POST", { ...input(), progress: -1 })).status).toBe(422);
    expect((await handler(new Request("http://localhost/api/roadmap/features", { method: "POST", body: "{}" }))).status).toBe(415);
    expect((await handler(new Request("http://localhost/api/roadmap/features", { method: "POST", headers: { "Content-Type": "application/json" }, body: "bad" }))).status).toBe(400);
    expect((await request("/api/roadmap/features", "POST", { ...input(), summary: "a".repeat(270000) })).status).toBe(413);
  });
  test("rejects foreign hosts/origins and hidden static paths", async () => {
    expect((await handler(new Request("http://evil.example/api/roadmap"))).status).toBe(403);
    expect((await request("/api/roadmap", "GET", undefined, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await request("/api/roadmap", "GET", undefined, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await request("/.secret.json")).status).toBe(403);
    expect((await request("/%invalid")).status).toBe(400);
    expect((await request("/api/roadmap/template")).status).toBe(200);
  });
});


describe("MCP transport with isolated fixture repository", () => {
  for (const framing of ["ndjson", "content-length"]) {
    test(`tools and mutations use the same canonical store (${framing})`, async () => {
      const appMcp = join(import.meta.dir, "../../apps/roadmap-studio/src/mcp.ts");
      const messages = [
        { method: "initialize", params: {} },
        { method: "tools/list" },
        { method: "tools/call", params: { name: "create_feature", arguments: input() } },
        { method: "tools/call", params: { name: "update_feature", arguments: { featureId: "sample-feature", patch: { summary: "MCP saved" } } } },
        { method: "tools/call", params: { name: "archive_feature", arguments: { featureId: "sample-feature" } } },
        { method: "tools/call", params: { name: "restore_feature", arguments: { featureId: "sample-feature" } } },
        { method: "resources/read", params: { uri: "roadmap://features/sample-feature" } },
        { method: "tools/call", params: { name: "update_feature", arguments: { featureId: "sample-feature", patch: { id: "bad" } } } },
      ].map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message }));
      const child = Bun.spawn([process.execPath, appMcp, "--", "--docs-root", join(root, "docs")], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
      child.stdin.write(messages.map(body => framing === "ndjson" ? `${body}\n` : `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`).join(""));
      child.stdin.end();
      const output = await new Response(child.stdout).text();
      const stderr = await new Response(child.stderr).text();
      expect(await child.exited).toBe(0); expect(stderr).toBe("");
      const results = framing === "ndjson" ? output.trim().split("\n").map(value => JSON.parse(value)) : output.split(/Content-Length: \d+\r\n\r\n/).filter(Boolean).map(value => JSON.parse(value));
      expect(results).toHaveLength(messages.length);
      expect(results[1].result.tools.map((tool: {name: string}) => tool.name)).toContain("restore_feature");
      expect(JSON.parse(results[6].result.contents[0].text).summary).toBe("MCP saved");
      expect(results[7].result.isError).toBe(true);
      const isolated = createRoadmapStore(join(root, "docs"));
      expect(isolated.get("sample-feature").archivedAt).toBeUndefined();
    });
  }
});
