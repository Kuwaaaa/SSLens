import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, copyFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "lumen-roadmap-browser-"));
let browser, child;
try {
  copyFileSync(join(root, "docs/roadmap.html"), join(fixture, "roadmap.html"));
  const code = `
    import {createRoadmapStore} from ${JSON.stringify(join(root, "scripts/roadmap/store.ts"))};
    import {createRoadmapHandler} from ${JSON.stringify(join(root, "scripts/roadmap-http.ts"))};
    const store=createRoadmapStore(${JSON.stringify(fixture)});
    for(const [id,status] of [["first","now"],["second","now"],["third","planned"],["archived","now"]]) {
      store.create({id,title:"Same title",status,summary:id==="first"?"Short summary.":"Long overview. ".repeat(25),phase:"An unusually long phase name ".repeat(5),why:id,scope:["Included"],outOfScope:["Excluded"],resumePoint:"Resume here",links:[{label:"Design",href:"https://example.com/"}]});
    }
    store.archive("archived");
    const handler=createRoadmapHandler(store,${JSON.stringify(fixture)});
    const realHandler=createRoadmapHandler(createRoadmapStore(${JSON.stringify(join(root, "docs"))}),${JSON.stringify(join(root, "docs"))});
    const server=Bun.serve({hostname:"127.0.0.1",port:0,fetch:req=>new URL(req.url).pathname.startsWith("/real/") ? realHandler(new Request(req.url.replace("/real/","/"),req)) : new URL(req.url).pathname.startsWith("/static/") ? (new URL(req.url).pathname.startsWith("/static/api/") ? new Response("missing",{status:404}) : handler(new Request(req.url.replace("/static/","/"),req))) : handler(req)});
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
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  for (const mode of ["api", "static"]) {
    // Force overview fallback and static detail loading, not only static HTML serving.
    if (mode === "static") await page.route("**/api/roadmap", route => route.fulfill({ status: 404, body: "missing" }));
    await page.goto(`http://127.0.0.1:${port}/${mode === "static" ? "static/" : ""}roadmap.html`);
    await page.waitForSelector(".feature");
    assert.equal(await page.locator(".feature").count(), 3, "archives excluded");
    assert.equal(await page.locator("details[open]").count(), 0, "compact default");
    const boxes = await page.locator(".feature").evaluateAll(cards => cards.map(card => ({ width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height })));
    assert.ok(Math.max(...boxes.map(b => b.width)) - Math.min(...boxes.map(b => b.width)) < 1, "widths match across lanes");
    assert.ok(Math.max(...boxes.map(b => b.height)) - Math.min(...boxes.map(b => b.height)) < 1, "collapsed heights match");
    for (const id of ["first", "second"]) {
      const card = page.locator(`[data-feature-id="${id}"]`);
      await card.locator("summary").focus(); await page.keyboard.press("Enter");
      await card.locator('.details-body[data-loaded="true"]').waitFor();
      assert.ok((await card.innerText()).includes(id), "same-title details use identity");
      for (const section of ["Resume point", "Scope", "Out of scope", "Updates", "Links"]) assert.ok((await card.textContent()).includes(section));
      const box = await card.boundingBox(); const details = await card.locator(".details-body").boundingBox();
      assert.ok(details.width > box.width * 0.8, "details are full width");
      await card.locator("summary").click();
    }
    await page.setViewportSize({ width: 375, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "mobile has no horizontal overflow");
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  // Read-only integration against the actual migrated ledger, with no writes.
  await page.goto(`http://127.0.0.1:${port}/real/roadmap.html`);
  await page.waitForSelector(".feature");
  const expectedTracks = JSON.parse(readFileSync(join(root, "docs/roadmap.json"), "utf8")).features.filter(feature => !feature.archivedAt).length;
  assert.equal(await page.locator(".feature").count(), expectedTracks);
  const realBoxes = await page.locator(".feature").evaluateAll(cards => cards.map(card => ({ width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height })));
  assert.ok(Math.max(...realBoxes.map(b => b.width)) - Math.min(...realBoxes.map(b => b.width)) < 1);
  assert.ok(Math.max(...realBoxes.map(b => b.height)) - Math.min(...realBoxes.map(b => b.height)) < 1);
  const actualCard = page.locator('[data-feature-id="roadmap-page"]');
  await actualCard.locator("summary").click();
  await actualCard.locator('.details-body[data-loaded="true"]').waitFor();
  await actualCard.locator("summary").click();
  await page.setViewportSize({width:375,height:900});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.setViewportSize({width:1440,height:1000});
  await page.locator("h1").click();
  assert.deepEqual(errors, []);
  mkdirSync(join(root, "tmp-shots"), { recursive: true });
  await page.screenshot({ path: join(root, "tmp-shots/roadmap-verified.png"), fullPage: true });
  console.log("Roadmap browser checks passed: API/static, equal card sizes, ID detail lookup, keyboard, mobile, archives.");
} finally {
  if (browser) await browser.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, "exit"); }
  rmSync(fixture, { recursive: true, force: true });
}
