import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, copyFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "roadmap-categories-browser-"));
let browser, child;
try {
  for (const project of ["alpha", "beta"]) {
    mkdirSync(join(fixture, project, "docs"), { recursive: true });
    copyFileSync(join(root, "docs/roadmap.html"), join(fixture, project, "docs/roadmap.html"));
  }
  const code = `
    import {createRoadmapStore} from ${JSON.stringify(join(root, "apps/roadmap-studio/src/roadmap/store.ts"))};
    import {createRoadmapHandler} from ${JSON.stringify(join(root, "apps/roadmap-studio/src/http.ts"))};
    import {discoverRoadmapProjects} from ${JSON.stringify(join(root, "apps/roadmap-studio/src/projects.ts"))};
    for (const project of ["alpha", "beta"]) {
      const store=createRoadmapStore(${JSON.stringify(fixture)}+'/'+project+'/docs');
      store.replaceCategories({items:[{id:'ui',name:project+' UI'},{id:'architecture',name:'Architecture'}]},store.listCategories().revision);
      for (const [id,status,categoryId] of [['ui-now','now','ui'],['ui-old','shipped','ui'],['architecture-work','ongoing','architecture'],['legacy','planned',null]]) store.create({id,title:id,status,categoryId,summary:project+' '+id});
    }
    const projects=discoverRoadmapProjects(${JSON.stringify(fixture)});
    const handler=createRoadmapHandler(projects[0].store,projects[0].docsRoot,projects);
    console.log(Bun.serve({hostname:'127.0.0.1',port:0,fetch:handler}).port);
  `;
  child = spawn("bun", ["-e", code], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  const port = await new Promise((resolvePort, reject) => {
    child.stdout.on("data", chunk => { output += chunk; if (output.includes("\n")) resolvePort(Number(output.trim())); });
    child.once("exit", status => reject(new Error(`Fixture exited: ${status}`)));
    setTimeout(() => reject(new Error("Fixture startup timed out")), 15000).unref();
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  const base = `http://127.0.0.1:${port}`;
  const feature = id => page.locator(`article[data-feature-id="${id}"]`);
  const lane = id => page.locator(`[data-category-lane="${id}"]`);
  const readFeature = async (id, project = "alpha") => (await page.request.get(`${base}/api/roadmap/features/${id}?project=${project}`)).json();
  await page.goto(`${base}/roadmap.html?project=alpha`);
  await feature("ui-now").waitFor();
  assert.deepEqual(await lane("ui").locator("article").evaluateAll(nodes => nodes.map(node => node.dataset.featureId)), ["ui-now", "ui-old"]);
  assert.equal(await lane("ui").locator(".status-pill").count(), 2);
  // Collapse through keyboard and retain it across reloads; status filter persists too.
  await lane("ui").locator("summary").focus(); await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector('[data-category-lane="ui"]').open);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('roadmap-categories:alpha') || '{}').collapsed?.includes('ui'));
  await page.reload(); await lane("ui").waitFor(); assert.equal(await lane("ui").getAttribute("open"), null);
  await lane("ui").locator("summary").click();
  await page.locator("[data-category-status]").selectOption("shipped");
  assert.equal(await page.locator("article").count(), 1);
  await page.reload(); await feature("ui-old").waitFor();
  assert.equal(await page.locator("[data-category-status]").inputValue(), "shipped");
  await page.locator("[data-category-status]").selectOption("");
  // Individual assignment keeps the detail open and moves the card.
  await feature("legacy").click();
  await page.locator("[data-feature-category] select").selectOption("ui");
  await page.locator("[data-feature-category] button").click();
  await page.waitForFunction(() => document.querySelector('[data-category-lane="ui"] [data-feature-id="legacy"]'));
  assert.equal((await readFeature("legacy")).categoryId, "ui");
  await page.keyboard.press("Escape");
  // Create, rename, reorder, batch assignment and deletion.
  await page.locator(".category-manager > summary").click();
  const create = page.locator("[data-category-create]");
  await create.locator('[name="id"]').fill("quality"); await create.locator('[name="name"]').fill("Quality");
  await create.locator("button").click();
  await page.locator('[data-category-edit="quality"]').waitFor();
  await page.locator('[data-category-edit="ui"] [name="name"]').fill("Interface");
  await page.locator('[data-category-edit="ui"] [type="submit"]').click();
  await lane("ui").locator("h2").filter({ hasText: /^Interface$/ }).waitFor();
  await page.locator('[data-category-edit="architecture"] [data-category-move="-1"]').click();
  await page.waitForFunction(() => document.querySelector('[data-category-edit]')?.dataset.categoryEdit === 'architecture');
  const batch = page.locator("[data-category-batch]");
  await batch.locator('[value="ui-now"]').check(); await batch.locator('[value="ui-old"]').check();
  await batch.locator("select").selectOption("quality"); await batch.locator("button").click();
  await lane("quality").waitFor(); assert.equal(await lane("quality").locator("article").count(), 2);
  // Background refresh leaves unfinished management forms intact.
  await page.locator('[data-category-create] [name="name"]').fill("Unfinished name");
  const current = await page.request.get(`${base}/api/roadmap/features/architecture-work?project=alpha`);
  await page.request.patch(`${base}/api/roadmap/features/architecture-work?project=alpha`, { data: { summary: "Changed elsewhere" }, headers: { "If-Match": current.headers().etag } });
  await page.evaluate(() => refreshInBackground());
  assert.equal(await page.locator('[data-category-create] [name="name"]').inputValue(), "Unfinished name");
  // Concurrent assignment rejects the entire batch and preserves the selection.
  const conflict = await page.request.get(`${base}/api/roadmap/features/ui-now?project=alpha`);
  await page.request.patch(`${base}/api/roadmap/features/ui-now?project=alpha`, { data: { summary: "New concurrent edit" }, headers: { "If-Match": conflict.headers().etag } });
  await batch.locator('[value="ui-now"]').check(); await batch.locator('[value="legacy"]').check();
  await batch.locator("select").selectOption("architecture"); await batch.locator("button").click();
  await page.locator("[data-category-feedback]").filter({ hasText: "changed" }).waitFor();
  assert.equal((await readFeature("legacy")).categoryId, "ui");
  assert.equal(await batch.locator('[value="legacy"]').isChecked(), true);
  await page.reload(); await lane("quality").waitFor();
  await page.locator(".category-manager > summary").click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('[data-category-edit="quality"] [data-category-delete]').click();
  await page.waitForFunction(() => !document.querySelector('[data-category-edit="quality"]'));
  assert.equal((await readFeature("ui-now")).categoryId, null);
  // Preferences and category data remain scoped when navigating projects.
  await page.locator("[data-category-group]").selectOption("status");
  await page.locator('#project-nav [data-project-id="beta"]').click();
  await lane("ui").waitFor(); assert.equal(await page.locator("[data-category-group]").inputValue(), "category");
  assert.equal(await lane("ui").locator("h2").innerText(), "beta UI");
  assert.equal((await readFeature("ui-now", "beta")).categoryId, "ui");
  await page.locator('#project-nav [data-project-id="alpha"]').click();
  await page.waitForFunction(() => document.querySelector('[data-category-group]')?.value === 'status');
  await page.locator("[data-category-group]").selectOption("category");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const sizes = await page.locator("article").evaluateAll(nodes => nodes.map(node => ({ height: node.getBoundingClientRect().height, overflow: node.scrollWidth > node.clientWidth + 1 })));
    assert.ok(sizes.every(size => size.height === sizes[0].height && !size.overflow));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  // A single registered project still supplies its ID to category writes.
  await page.route('**/api/roadmap/projects', async route => {
    const response = await route.fetch(); const projects = await response.json();
    await route.fulfill({ response, json: projects.filter(item => item.id === 'alpha') });
  });
  await page.goto(`${base}/roadmap.html`); await lane('ui').waitFor();
  assert.equal(await page.locator('#project-context').isVisible(), false);
  await page.locator('.category-manager > summary').click();
  await page.locator('[data-category-edit="ui"] [name="name"]').fill('Single project UI');
  await page.locator('[data-category-edit="ui"] [type="submit"]').click();
  await lane('ui').locator('h2').filter({ hasText: /^Single project UI$/ }).waitFor();
  // Static exports preserve categorized browsing and hide write controls.
  await page.route("**/api/roadmap?*", route => route.fulfill({ status: 404, body: "missing" }));
  await page.goto(`${base}/roadmap.html?project=alpha`); await lane("architecture").waitFor();
  assert.equal(await page.locator(".category-manager").count(), 0);
  assert.equal(await page.locator('[data-category-lane="ui"] h2').innerText(), "Single project UI");
  assert.deepEqual(errors, []);
  console.log("Category browser checks passed: grouping, keyboard/collapse, preferences, detail, CRUD/order, batch/conflicts, background drafts, project isolation, mobile and static export.");
} finally {
  await browser?.close(); child?.kill(); rmSync(fixture, { recursive: true, force: true });
}
