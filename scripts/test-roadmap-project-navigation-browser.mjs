import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, copyFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "roadmap-project-navigation-"));
const shots = join(root, "tmp-shots/project-navigation");
mkdirSync(shots, { recursive: true });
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
    for (const project of ['alpha','beta']) {
      const store=createRoadmapStore(${JSON.stringify(fixture)}+'/'+project+'/docs');
      for(let index=0;index<24;index++) store.create({id:project+'-feature-'+index,title:project+' feature '+index,status:'now',summary:'Project '+project+' reading and review context.'});
    }
    const projects=discoverRoadmapProjects(${JSON.stringify(fixture)});
    projects[1].name='Beta: a project with a deliberately long readable name';
    console.log(Bun.serve({hostname:'127.0.0.1',port:0,fetch:createRoadmapHandler(projects[0].store,projects[0].docsRoot,projects)}).port);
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
  const dock = page.locator('#project-dock'), surface = page.locator('#project-dock-surface');
  const side = id => page.locator(`#project-dock-nav [data-project-id="${id}"]`);
  const top = id => page.locator(`#project-nav [data-project-id="${id}"]`);
  const inactive = () => page.waitForFunction(() => document.querySelector('#project-dock-surface').inert);
  const active = () => page.waitForFunction(() => !document.querySelector('#project-dock-surface').inert);
  const scrollPast = async (offset = 32) => {
    await page.evaluate(offset => { const nav = document.querySelector('#project-nav'); window.scrollTo(0, nav.getBoundingClientRect().bottom + scrollY + offset); }, offset);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await page.goto(`${base}/roadmap.html`); await page.locator('article').first().waitFor();
  await inactive();
  assert.equal(await dock.isVisible(), true, 'quiet rail exists from initial layout');
  const assertFullHeightRail = async () => {
    const geometry = await page.evaluate(() => {
      const rail = document.querySelector('#project-dock').getBoundingClientRect();
      const rule = document.querySelector('.project-dock-marker');
      const bounds = rule.getBoundingClientRect();
      return { top:rail.top, bottom:rail.bottom, ruleTop:bounds.top, ruleBottom:bounds.bottom, opacity:getComputedStyle(rule).opacity, height:innerHeight };
    });
    assert.equal(geometry.top, 0, 'rail starts at the viewport top');
    assert.equal(geometry.bottom, geometry.height, 'rail reaches the viewport bottom');
    assert.equal(geometry.ruleTop, 0);
    assert.equal(geometry.ruleBottom, geometry.height, 'separator spans the full rail');
    assert.equal(geometry.opacity, '1', 'separator remains visible through the handoff');
  };
  await assertFullHeightRail();
  const before = await page.locator('main').boundingBox();
  assert.ok(before.x >= 216, 'desktop reserves the wider gutter before scrolling');
  assert.equal(await side('alpha').getAttribute('aria-current'), 'page');
  await page.screenshot({ path: join(shots, 'desktop-top.png') });
  await scrollPast(0); await inactive();
  await scrollPast(32); await active();
  assert.equal(await page.locator('.project-dock-label').innerText(), 'PROJECTS');
  const firstProject = await side('alpha').boundingBox();
  assert.ok(firstProject.y >= 48 && firstProject.y < 100, 'projects align near the top of the full-height rail');
  assert.equal((await dock.boundingBox()).width, 176, 'desktop rail gives project names more room');
  const after = await page.locator('main').boundingBox();
  assert.equal(after.x, before.x); assert.equal(after.width, before.width, 'handoff causes no horizontal reflow');
  const rects = await page.evaluate(() => ({ card: document.querySelector('article').getBoundingClientRect().left, rail: document.querySelector('#project-dock').getBoundingClientRect().right }));
  assert.ok(rects.rail < rects.card, 'rail does not overlap cards');
  for (const width of [1100, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height:1000 });
    await scrollPast(); await active();
    const gap = await page.evaluate(() => document.querySelector('main').getBoundingClientRect().left - document.querySelector('#project-dock').getBoundingClientRect().right);
    assert.ok(Math.abs(gap - 12) < 1, `rail stays 12px from content at ${width}px, got ${gap}`);
    await assertFullHeightRail();
  }
  await page.setViewportSize({ width:1440, height:1000 });
  await scrollPast(); await active();
  await page.screenshot({ path: join(shots, 'desktop-side.png') });
  await scrollPast(0); await active(); // Hysteresis retains the previous state.
  await scrollPast(-32); await inactive();
  await page.emulateMedia({ reducedMotion:'no-preference' });
  assert.match(await surface.evaluate(element => getComputedStyle(element).transitionDuration), /0\.2s/);
  await scrollPast(32); await active();
  const enter = await surface.evaluate(element => element.getAnimations().find(animation => animation.transitionProperty === 'opacity')?.effect.getKeyframes().map(frame => frame.opacity));
  assert.deepEqual(enter, ['0', '1'], 'normal motion fades the surface in');
  await surface.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  await page.emulateMedia({ reducedMotion:'reduce' });
  // Full name and directory are revealed for both pointer and keyboard users.
  await scrollPast(); await active();
  await side('beta').hover();
  await page.locator('#project-dock-tip').waitFor();
  assert.match(await page.locator('#project-dock-tip').innerText(), /deliberately long readable name/);
  assert.match(await page.locator('#project-dock-tip').innerText(), /beta/);
  await side('beta').focus(); await page.mouse.move(900, 100);
  // Scroll back while focused: the rail must not disappear under the user.
  await page.evaluate(() => window.scrollTo(0, 0)); await active();
  assert.equal(await side('beta').evaluate(button => button === document.activeElement), true);
  await page.locator('h1').click(); await inactive();
  assert.equal(await page.locator('#project-dock-tip').isVisible(), false);
  await scrollPast(); await active(); await side('alpha').hover();
  await page.evaluate(() => window.scrollTo(0, 0)); await active();
  await page.mouse.move(900, 100); await inactive();
  // One action from the side switches project, header, URL and selected state.
  await scrollPast(); await active(); await side('beta').click();
  await page.locator('[data-feature-id="beta-feature-0"]').waitFor({ state:'attached' });
  assert.equal(await page.locator('[data-feature-id^="alpha-feature"]').count(), 0);
  assert.equal(new URL(page.url()).searchParams.get('project'), 'beta');
  assert.equal(await top('beta').getAttribute('aria-current'), 'page');
  assert.equal(await side('beta').getAttribute('aria-current'), 'page');
  // Dialogs suppress the rail; closing restores availability at the current scroll.
  await page.locator('[data-feature-id="beta-feature-0"]').click();
  await page.locator('#feature-workspace:not([hidden])').waitFor(); await inactive();
  assert.equal(await dock.isVisible(), false);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#feature-workspace').hidden);
  await active();
  await page.locator('[data-open-bus-request]').first().click(); await inactive();
  await page.locator('.bus-request-close').click();
  await page.waitForFunction(() => document.querySelector('#bus-request-overlay').hidden);
  await page.locator('[data-graph-open]').click(); await inactive();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  // Delayed previous responses cannot replace the selected project's data.
  let releaseAlpha;
  const gate = new Promise(resolve => releaseAlpha = resolve);
  await page.route('**/api/roadmap?project=alpha', async route => { await gate; await route.continue(); });
  await scrollPast(); await active(); await side('alpha').click(); await side('beta').click();
  await page.locator('[data-feature-id="beta-feature-0"]').waitFor({ state:'attached' });
  releaseAlpha();
  await page.unrouteAll({ behavior:'wait' });
  assert.equal(new URL(page.url()).searchParams.get('project'), 'beta');
  assert.equal(await page.locator('[data-feature-id^="alpha-feature"]').count(), 0);
  // Narrow screens use an explicit disclosure, with Escape and focus restoration.
  await page.setViewportSize({ width:390, height:844 });
  await page.mouse.move(380, 200); await page.locator('h1').click();
  await page.evaluate(() => window.scrollTo(0, 0)); await inactive();
  await scrollPast(); await active();
  const toggle = page.locator('#project-dock-toggle');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.evaluate(button => button === document.activeElement), true);
  await toggle.click(); await side('alpha').click();
  await page.locator('[data-feature-id="alpha-feature-0"]').waitFor({ state:'attached' });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.evaluate(button => button === document.activeElement), true);
  await toggle.click(); await page.locator('.category-toolbar').click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'outside click closes the list');
  await scrollPast(); await active(); await toggle.click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: join(shots, 'mobile-side.png') });
  await page.setViewportSize({ width:1440, height:600 });
  await active();
  assert.equal(await surface.evaluate(element => getComputedStyle(element).transitionDuration), '0s', 'reduced motion has no transition');
  // Many projects remain scrollable, including the final button by keyboard.
  await page.route('**/api/roadmap/projects', async route => {
    const response = await route.fetch(), projects = await response.json();
    await route.fulfill({ response, json:[...projects, ...Array.from({ length:24 }, (_, index) => ({ ...projects[0], id:'extra-'+index, name:'Extra project '+index }))] });
  });
  await page.reload(); await page.locator('article').first().waitFor();
  await scrollPast(); await active();
  assert.equal(await page.locator('#project-dock-nav').evaluate(nav => nav.scrollHeight > nav.clientHeight), true);
  await page.locator('#project-dock-nav button').last().focus();
  const last = await page.locator('#project-dock-nav button').last().boundingBox();
  assert.ok(last.y >= 0 && last.y + last.height <= 600, 'last project can be reached without leaving the viewport');
  // A single project reserves no space; static fallback exposes no stale switcher.
  await page.unroute('**/api/roadmap/projects');
  await page.route('**/api/roadmap/projects', async route => { const response = await route.fetch(); await route.fulfill({ response, json:(await response.json()).slice(0,1) }); });
  await page.goto(`${base}/roadmap.html`); await page.locator('article').first().waitFor();
  assert.equal(await dock.isVisible(), false);
  assert.equal(await page.locator('body').evaluate(body => body.classList.contains('has-project-rail')), false);
  await page.route(/\/api\/roadmap(?:\?.*)?$/, route => route.fulfill({ status:404, body:'missing' }));
  await page.reload(); await page.locator('article').first().waitFor(); await scrollPast();
  assert.equal(await dock.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('Project navigation browser checks passed: reserved geometry, scroll handoff/hysteresis, full labels, focus retention, shared switching/races, dialogs, mobile disclosure, reduced motion, long lists, single-project and static fallback.');
} finally { await browser?.close(); child?.kill(); rmSync(fixture, { recursive:true, force:true }); }
