import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "lumen-roadmap-multi-browser-"));
let browser;
let child;
try {
  copyFileSync(join(root, "docs/roadmap.html"), join(fixture, "roadmap.html"));
  for (const project of ["alpha", "beta"]) {
    mkdirSync(join(fixture, project, "docs"), { recursive: true });
    copyFileSync(join(root, "docs/roadmap.html"), join(fixture, project, "docs", "roadmap.html"));
    if (project === "beta") writeFileSync(join(fixture, project, "docs", "roadmap.html"), "<!doctype html><title>Legacy roadmap</title><main>Legacy card page</main>");
  }
  const code = `
    import { createRoadmapStore } from ${JSON.stringify(join(root, "apps/roadmap-studio/src/roadmap/store.ts"))};
    import { createRoadmapHandler } from ${JSON.stringify(join(root, "apps/roadmap-studio/src/http.ts"))};
    import { discoverRoadmapProjects } from ${JSON.stringify(join(root, "apps/roadmap-studio/src/projects.ts"))};
    const alpha = createRoadmapStore(${JSON.stringify(join(fixture, "alpha", "docs"))});
    alpha.create({ id: "alpha-feature", title: "Alpha feature", status: "now", summary: "Alpha project overview" });
    alpha.createIteration("alpha-feature", { id: "alpha-v1", title: "Alpha iteration", status: "ongoing", progress: 35, goal: "Review alpha", acceptanceCriteria: ["Alpha summary is visible"] });
    const beta = createRoadmapStore(${JSON.stringify(join(fixture, "beta", "docs"))});
    beta.create({ id: "beta-feature", title: "Beta feature", status: "now", summary: "Beta project overview" });
    beta.createIteration("beta-feature", { id: "beta-v1", title: "Beta iteration", status: "ongoing", progress: 65, goal: "Review beta", acceptanceCriteria: ["Beta summary is visible"] });
    const projects = discoverRoadmapProjects(${JSON.stringify(fixture)});
    const handler = createRoadmapHandler(projects[0].store, projects[0].docsRoot, projects);
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler });
    console.log(server.port);
  `;
  child = spawn("bun", ["-e", code], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let buffer = "";
  const port = await new Promise((resolvePort, reject) => {
    child.stdout.on("data", chunk => { buffer += chunk; if (buffer.includes("\n")) resolvePort(Number(buffer.trim())); });
    child.once("exit", status => reject(new Error(`Fixture server exited: ${status}`)));
    setTimeout(() => reject(new Error("Fixture server startup timed out")), 15000).unref();
  });

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  await page.goto(`http://127.0.0.1:${port}/roadmap.html`);
  await page.waitForSelector(".feature");
  const context = page.locator("#project-context");
  const nav = page.locator("#project-nav");
  assert.equal(await context.isVisible(), true, "project context is visible for multiple projects");
  assert.equal(await nav.locator("[data-project-id]").count(), 2, "all projects are selectable");
  assert.equal(await nav.locator("[aria-current=page]").getAttribute("data-project-id"), "alpha", "first project is selected by default");
  assert.equal(await page.locator("[data-feature-id=alpha-feature]").count(), 1, "alpha content is visible");
  assert.ok((await page.locator("[data-feature-id=alpha-feature]").innerText()).match(/alpha-v1|Alpha iteration/), "alpha iteration summary is scoped to alpha");

  await page.locator("[data-feature-id=alpha-feature]").click();
  await page.waitForSelector("#feature-workspace:not([hidden])");
  await page.locator("#workspace-close").click();
  await page.waitForFunction(() => document.querySelector("#feature-workspace")?.hidden === true);
  await nav.locator("[data-project-id=beta]").click();
  await page.waitForFunction(() => new URL(location.href).searchParams.get("project") === "beta");
  await page.waitForSelector("[data-feature-id=beta-feature]");
  assert.equal(await page.locator("[data-feature-id=alpha-feature]").count(), 0, "alpha content is removed after switching");
  assert.equal(await page.locator("[data-feature-id=beta-feature]").count(), 1, "beta content is visible after switching");
  assert.ok((await page.locator("[data-feature-id=beta-feature]").innerText()).match(/beta-v1|Beta iteration/), "beta iteration summary is scoped to beta");
  assert.equal(await page.locator("[data-feature-id=alpha-feature]").count(), 0, "alpha iteration content is not leaked into beta");
  assert.equal(await page.locator("#feature-workspace:not([hidden])").count(), 0, "feature workspace closes on project switch");
  assert.equal(await page.locator("#project-context-name").textContent(), "beta", "project label updates");
  // A project may contain a stale copied roadmap.html. Reloading with its project
  // scope must still use the shared Roadmap Studio shell and modal details.
  await page.goto(`http://127.0.0.1:${port}/roadmap.html?project=beta`);
  await page.waitForSelector(".feature");
  assert.equal(await page.locator(".feature-workspace").count(), 1, "project reload keeps the shared workspace shell");
  assert.equal(await page.locator("[data-feature-id=beta-feature]").count(), 1, "project reload keeps the feature card");
  await page.locator("[data-feature-id=beta-feature]").click();
  await page.waitForSelector("#feature-workspace:not([hidden])");
  await page.locator("#workspace-close").click();
  await page.waitForFunction(() => document.querySelector("#feature-workspace")?.hidden === true);
  const layout = await page.evaluate(() => ({ project: new URL(location.href).searchParams.get("project"), scrollWidth: document.documentElement.scrollWidth, width: innerWidth }));
  assert.equal(layout.project, "beta");
  assert.ok(layout.scrollWidth <= layout.width, "project switch does not introduce horizontal overflow");
  console.log("Roadmap multi-project browser checks passed: horizontal navigation, isolation, URL state, workspace reset.");
} finally {
  if (browser) await browser.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, "exit"); }
  rmSync(fixture, { recursive: true, force: true });
}
