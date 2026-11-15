import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoadmapStore, featureRevision } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";
import { discoverRoadmapProjects } from "../src/projects.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "roadmap-categories-")); roots.push(root);
  return { root, store: createRoadmapStore(join(root, "docs")) };
}
const categories = [{ id: "ui", name: "UI" }, { id: "architecture", name: "Architecture" }];
function seed(store: ReturnType<typeof createRoadmapStore>) {
  store.replaceCategories({ items: categories }, store.listCategories().revision);
  for (const id of ["one", "two"]) store.create({ id, title: id, status: "planned", summary: id, categoryId: "ui" });
}

test("legacy records, stable names/order and generated projections survive restart", () => {
  const { root, store } = fixture();
  expect(store.listCategories().items).toEqual([]);
  store.create({ id: "legacy", title: "Legacy", status: "planned", summary: "No category" });
  expect(store.get("legacy").categoryId).toBeUndefined();
  seed(store);
  const before = readFileSync(join(root, "docs/roadmap/features/one/feature.json"), "utf8");
  store.replaceCategories({ items: [categories[1], { id: "ui", name: "Interface" }] }, store.listCategories().revision);
  expect(readFileSync(join(root, "docs/roadmap/features/one/feature.json"), "utf8")).toBe(before);
  expect(createRoadmapStore(join(root, "docs")).listCategories().items.map(item => item.name)).toEqual(["Architecture", "Interface"]);
  const index = JSON.parse(readFileSync(join(root, "docs/roadmap.json"), "utf8"));
  expect(index.categories[1]).toEqual({ id: "ui", name: "Interface" });
  expect(index.features.find((item: { id: string }) => item.id === "one").categoryId).toBe("ui");
  expect(store.readMarkdown()).toContain("Category: Interface (ui)");
});

test("the implicit single-project descriptor also accepts default as an explicit scope", async () => {
  const { root, store } = fixture();
  const handler = createRoadmapHandler(store, join(root, "docs"));
  const collection = store.listCategories();
  const response = await handler(new Request("http://localhost/api/roadmap/categories?project=default", { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": collection.revision }, body: JSON.stringify({ items: categories }) }));
  expect(response.status).toBe(200);
  expect(store.listCategories().items).toEqual(categories);
  expect((await handler(new Request("http://localhost/api/roadmap/categories?project=other"))).status).toBe(404);
});

test("invalid categories, unknown memberships, stale revisions and shared lock reject before mutation", () => {
  const { root, store } = fixture(); seed(store);
  const revision = store.listCategories().revision;
  for (const items of [[...categories, { id: "ui", name: "Other" }], [...categories, { id: "other", name: "ui" }], [{ id: "bad/path", name: "Bad" }], [{ id: "blank", name: " " }], [{ id: "extra", name: "Extra", color: "blue" }]]) {
    expect(() => store.replaceCategories({ items }, revision)).toThrow();
    expect(store.listCategories().revision).toBe(revision);
  }
  expect(() => store.replaceCategories({ items: [] })).toThrow(/revision/i);
  expect(() => store.replaceCategories({ items: [] }, "*")).toThrow(/changed/i);
  expect(() => store.patch("one", { categoryId: "missing" })).toThrow(/Unknown category/);
  expect(() => store.create({ id: "bad", title: "Bad", summary: "Bad", status: "now", categoryId: "missing" })).toThrow();
  expect(existsSync(join(root, "docs/roadmap/features/bad/note.md"))).toBe(false);
  mkdirSync(join(root, "docs/roadmap/.write-lock"));
  expect(() => store.replaceCategories({ items: [] }, revision)).toThrow(/busy/);
  rmSync(join(root, "docs/roadmap/.write-lock"), { recursive: true });
  store.replaceCategories({ items: categories.slice(0, 1) }, revision);
  expect(() => store.replaceCategories({ items: [] }, revision)).toThrow(/changed/);
});

test("batch validates every feature and exact revision before writes; category-only changes preserve acceptance", () => {
  const { root, store } = fixture(); seed(store);
  store.createEvidence("one", { id: "proof", kind: "test", status: "passed", summary: "Verified work" });
  const before = store.get("one"), second = store.get("two");
  const assignment = (featureId: string, revision: string, categoryId: string | null = "architecture") => ({ featureId, revision, categoryId });
  for (const tail of [assignment("two", "stale"), assignment("missing", featureRevision(second)), assignment("two", featureRevision(second), "missing"), assignment("one", featureRevision(before))]) {
    expect(() => store.assignCategories({ assignments: [assignment("one", featureRevision(before)), tail] })).toThrow();
    expect(store.get("one")).toEqual(before);
  }
  store.assignCategories({ assignments: [assignment("one", featureRevision(before)), assignment("two", featureRevision(second), null)] });
  expect(store.get("one").categoryId).toBe("architecture");
  expect(store.get("one").evidence).toEqual(before.evidence);
  expect(store.get("one").acceptanceCriteria).toEqual(before.acceptanceCriteria);
  expect(store.get("one").stages).toEqual(before.stages);
  expect(store.get("one").modifiedAt! > before.modifiedAt!).toBe(true);
  expect(store.get("two").categoryId).toBeNull();
  store.patch("one", { categoryId: "ui" });
  expect(store.get("one").evidence).toEqual(before.evidence);
  expect(existsSync(join(root, "docs/roadmap/features/one/note.md"))).toBe(true);
});

test("deletion clears active and archived memberships while retaining notes and evidence", () => {
  const { root, store } = fixture(); seed(store); store.archive("two");
  const note = readFileSync(join(root, "docs/roadmap/features/two/note.md"), "utf8");
  const before = store.get("two");
  store.replaceCategories({ items: [categories[1]] }, store.listCategories().revision);
  expect(store.get("one").categoryId).toBeNull(); expect(store.get("two").categoryId).toBeNull();
  expect(store.get("two").archivedAt).toBe(before.archivedAt);
  expect(readFileSync(join(root, "docs/roadmap/features/two/note.md"), "utf8")).toBe(note);
  store.restore("two"); expect(store.get("two").categoryId).toBeNull();
});

test("a projection failure reports saved canonical categories and reindex repairs the export", () => {
  const { root, store } = fixture(); seed(store);
  const index = join(root, "docs/roadmap.json"); rmSync(index); mkdirSync(index);
  expect(() => store.replaceCategories({ items: [categories[1]] }, store.listCategories().revision)).toThrow(/saved.*projection.*reindex/i);
  expect(store.listCategories().items).toEqual([categories[1]]);
  expect(store.get("one").categoryId).toBeNull();
  rmSync(index, { recursive: true }); store.reindex();
  expect(JSON.parse(readFileSync(index, "utf8")).categories).toEqual([categories[1]]);
});

test("REST uses exact revisions, rejects unsafe methods and keeps projects isolated", async () => {
  const { root } = fixture();
  for (const id of ["alpha", "beta"]) seed(createRoadmapStore(join(root, id, "docs")));
  const projects = discoverRoadmapProjects(root), store = projects[0].store;
  const handler = createRoadmapHandler(store, projects[0].docsRoot, projects);
  const request = (path: string, method = "GET", body?: object, revision?: string) => handler(new Request(`http://localhost/api/roadmap/${path}`, { method, headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  expect((await request("categories")).status).toBe(400);
  const response = await request("categories?project=alpha"), collection = await response.json();
  expect(response.headers.get("etag")).toBe(collection.revision);
  expect((await request("categories?project=alpha", "PUT", { items: [] })).status).toBe(428);
  expect((await request("categories?project=alpha", "PUT", { items: [] }, '"stale"')).status).toBe(412);
  expect((await request("categories?project=alpha", "DELETE")).status).toBe(405);
  expect((await request("categories?project=missing")).status).toBe(404);
  const overview = await (await handler(new Request("http://localhost/api/roadmap?project=alpha"))).json();
  const assignment = { featureId: "one", categoryId: "architecture", revision: overview.categoryFeatureRevisions.one };
  expect((await request("categories/assign?project=alpha", "POST", { assignments: [assignment] })).status).toBe(200);
  expect((await request("categories/assign?project=alpha", "POST", { assignments: [assignment] })).status).toBe(412);
  expect(projects.find(item => item.id === "beta")!.store.get("one").categoryId).toBe("ui");
  expect((await handler(new Request("http://localhost/api/roadmap/categories?project=alpha", { method: "PUT", headers: { Origin: "https://elsewhere.test", "Content-Type": "application/json", "If-Match": collection.revision }, body: JSON.stringify({ items: [] }) }))).status).toBe(403);
});

test("MCP and CLI operate on the same project registry and memberships", async () => {
  const { root } = fixture();
  const store = createRoadmapStore(join(root, "alpha/docs")); seed(store);
  seed(createRoadmapStore(join(root, "beta/docs")));
  const tool = (name: string, args: object) => ({ method: "tools/call", params: { name, arguments: args } });
  const messages = [
    { method: "initialize", params: {} }, { method: "tools/list", params: {} },
    tool("list_categories", { projectId: "alpha" }),
    tool("replace_categories", { projectId: "alpha", items: [{ id: "ui", name: "Interface" }, categories[1]], revision: store.listCategories().revision }),
    tool("assign_categories", { projectId: "alpha", assignments: [{ featureId: "one", categoryId: "architecture", revision: featureRevision(store.get("one")) }] }),
    tool("get_feature", { projectId: "alpha", featureId: "one" }),
    tool("list_categories", { projectId: "beta" }),
    tool("replace_categories", { projectId: "alpha", items: [], revision: 123 }),
  ];
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/mcp.ts"), "--", "--projects-root", root], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(messages.map((message, id) => JSON.stringify({ jsonrpc: "2.0", id, ...message })).join("\n") + "\n"); child.stdin.end();
  const output = await new Response(child.stdout).text(); expect(await child.exited).toBe(0);
  const results = output.trim().split("\n").map(line => JSON.parse(line));
  expect(results[1].result.tools.map((item: { name: string }) => item.name)).toContain("assign_categories");
  expect(JSON.parse(results[3].result.content[0].text).items[0].name).toBe("Interface");
  expect(JSON.parse(results[4].result.content[0].text)[0].categoryId).toBe("architecture");
  expect(JSON.parse(results[5].result.content[0].text).revision).toBe(featureRevision(store.get("one")));
  expect(JSON.parse(results[6].result.content[0].text).items[0].name).toBe("UI");
  expect(results[7].result.isError).toBe(true);
  const cli = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "--projects-root", root, "category", ...args], { stdout: "pipe", stderr: "pipe" });
    const output = await new Response(child.stdout).text(); expect(await child.exited).toBe(0); return JSON.parse(output);
  };
  expect((await cli("list", "alpha")).items[0].name).toBe("Interface");
  const inputPath = join(root, "assign.json"); writeFileSync(inputPath, JSON.stringify({ assignments: [{ featureId: "one", categoryId: null, revision: featureRevision(store.get("one")) }] }));
  await cli("assign", "alpha", `@${inputPath}`); expect(store.get("one").categoryId).toBeNull();
  await cli("replace", "alpha", JSON.stringify({ items: categories }), store.listCategories().revision);
  expect(store.listCategories().items).toEqual(categories);
});
