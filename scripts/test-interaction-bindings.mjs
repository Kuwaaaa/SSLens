// Isolated browser acceptance for real pointer transparency and marker interception.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
const { chromium } = await import(process.env.LUMEN_PLAYWRIGHT_MODULE ? pathToFileURL(resolve(process.env.LUMEN_PLAYWRIGHT_MODULE)).href : "../tools/art-director/node_modules/playwright/index.mjs");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "apps/extension");
const fixture = mkdtempSync(join(extension, ".tmp-interaction-qa-"));
let server, browser;
try {
  writeFileSync(join(fixture, "index.html"), `<!doctype html><html><body>
    <a id="marked" href="#destination" style="position:absolute;top:100px;left:100px;font:24px Arial">Marked link to browse</a>
    <button id="under" style="position:fixed;right:10px;bottom:10px;width:180px;height:70px">Underlying webpage</button>
    <div id="lumen-root"></div><script type="module" src="main.tsx"></script></body></html>`);
  writeFileSync(join(fixture, "main.tsx"), `
import React, {useEffect, useState} from "react";
import {createRoot} from "react-dom/client";
import {Orb} from "../src/content/components/Orb";
import {useMarkerClicks} from "../src/content/surface/useMarkerClicks";
import {applyHighlight} from "../src/marker";
import {setInteractionBindings} from "../src/shared/storage";
const w = window as any;
const listeners = new Set<any>();
let values: Record<string, unknown> = {};
w.chrome = {storage: {local: {get: async key => ({[key]: values[key]}), set: async next => {
  Object.assign(values, next);
  listeners.forEach(listener => listener(Object.fromEntries(Object.entries(next).map(([key, newValue]) => [key, {newValue}])), "local"));
}}, onChanged: {addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn)}}};
w.bind = modifiers => setInteractionBindings({pageInteraction: {modifiers}});
w.opens = 0; w.toggles = 0; w.under = 0; w.links = 0;
document.getElementById("under")!.addEventListener("click", () => w.under++);
document.getElementById("marked")!.addEventListener("click", event => { w.links++; event.preventDefault(); });
const range = document.createRange(); range.selectNodeContents(document.getElementById("marked")!); applyHighlight("lens", range);
function App() {
  const [expanded, setExpanded] = useState(false);
  useMarkerClicks({disabled: false, onMarkerLensIds: () => w.opens++, onEmptyClick: () => {}});
  return <Orb occupied={false} expanded={expanded} onToggle={() => { w.toggles++; setExpanded(value => !value); }} />;
}
const shadow = document.getElementById("lumen-root")!.attachShadow({mode: "open"});
const style = document.createElement("style"); style.textContent = ".orb {position:fixed;right:10px;bottom:10px;width:180px;height:70px} .orb svg{width:120px;height:12px} .orb-tooltip,.companion-sr-only{display:none}";
shadow.append(style); const mount = document.createElement("div"); shadow.append(mount); createRoot(mount).render(<App/>);
`);
  server = await createServer({root: extension, configFile: false, plugins: [react()], server: {host: "127.0.0.1", port: 0}});
  await server.listen();
  browser = await chromium.launch({headless: true, ...(process.env.LUMEN_CHROMIUM_EXECUTABLE ? {executablePath: process.env.LUMEN_CHROMIUM_EXECUTABLE} : {})});
  const context = await browser.newContext({viewport: {width: 1000, height: 700}});
  const errors = [];
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`);
  const orb = page.getByRole("button", {name: "Open companion"});
  await orb.waitFor();
  const pointer = () => orb.evaluate(element => getComputedStyle(element).pointerEvents);
  await page.waitForFunction(() => getComputedStyle(document.getElementById("lumen-root").shadowRoot.querySelector(".orb")).pointerEvents === "auto");
  await page.locator("#marked").click();
  assert.equal(await page.evaluate(() => window.opens), 1);
  assert.equal(await page.evaluate(() => window.links), 0);
  await orb.click(); await orb.click();
  assert.equal(await page.evaluate(() => window.toggles), 2);
  await page.evaluate(() => window.bind(["ctrl"]));
  await page.waitForFunction(() => getComputedStyle(document.getElementById("lumen-root").shadowRoot.querySelector(".orb")).pointerEvents === "none");
  const box = await orb.boundingBox();
  const clickOrbPosition = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await clickOrbPosition();
  assert.equal(await page.evaluate(() => window.under), 1);
  assert.equal(await page.evaluate(() => window.toggles), 2);
  await page.locator("#marked").click();
  assert.equal(await page.evaluate(() => window.links), 1);
  assert.equal(await page.evaluate(() => window.opens), 1);
  await page.keyboard.down("Control");
  assert.equal(await pointer(), "auto");
  await page.locator("#marked").click();
  assert.equal(await page.evaluate(() => window.opens), 2);
  assert.equal(await page.evaluate(() => window.links), 1);
  await page.keyboard.down("Shift");
  assert.equal(await pointer(), "none");
  await clickOrbPosition();
  assert.equal(await page.evaluate(() => window.under), 2);
  await page.keyboard.up("Shift");
  await clickOrbPosition();
  assert.equal(await page.evaluate(() => window.toggles), 3);
  await page.keyboard.up("Control");
  // An open panel still obeys the binding; regular clicks must remain transparent.
  await clickOrbPosition();
  assert.equal(await page.evaluate(() => window.toggles), 3);
  await page.keyboard.down("Control");
  await clickOrbPosition();
  assert.equal(await page.evaluate(() => window.toggles), 4);
  await page.keyboard.up("Control");
  // Keyboard access remains available even while mouse events pass through.
  await orb.focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Space");
  assert.equal(await page.evaluate(() => window.toggles), 6);
  await page.keyboard.down("Control");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  assert.equal(await pointer(), "none");
  await page.keyboard.up("Control");
  await page.evaluate(() => window.bind(["alt", "shift"]));
  await page.keyboard.down("Alt"); assert.equal(await pointer(), "none");
  await page.keyboard.down("Shift"); assert.equal(await pointer(), "auto");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await pointer(), "none");
  await page.keyboard.up("Shift"); await page.keyboard.up("Alt");
  assert.deepEqual(errors, []);
  console.log("PASS default clicks, live storage updates, click-through, exact modifiers, marker link interception, keyboard activation, blur/visibility reset");
} finally {
  await browser?.close(); await server?.close();
  assert.equal(dirname(fixture), extension);
  rmSync(fixture, {recursive: true, force: true});
}
