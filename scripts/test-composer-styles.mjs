// Isolated Composer CSS acceptance; no profile, network API, or dependency downloads.
// Optional --baseline <flattened.css> compares all computed styles and screenshots.
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "apps/extension");
const baselineIndex = process.argv.indexOf("--baseline");
if (baselineIndex >= 0 && !process.argv[baselineIndex + 1]) throw new Error("--baseline requires a CSS path");
const baseline = baselineIndex >= 0 ? readFileSync(resolve(process.argv[baselineIndex + 1]), "utf8") : null;
const fixture = mkdtempSync(join(extension, ".tmp-composer-css-"));
let server, browser;
try {
  writeFileSync(join(fixture, "index.html"), '<!doctype html><html><body><script type="module" src="main.tsx"></script></body></html>');
  writeFileSync(join(fixture, "main.tsx"), `
import React from "react";
import {createRoot} from "react-dom/client";
import css from "../src/styles.css?inline";
import {Composer} from "../src/content/components/Composer";
window.chrome={storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}}};
const host=document.createElement("div");host.id=new URLSearchParams(location.search).get("host")||"lumen-root";host.dataset.testHost="";host.dataset.lumenTheme="classic";host.dataset.lumenMode="full";
host.style.cssText="all:initial;position:fixed;width:0;height:0;left:0;top:0;z-index:2147483647";
document.documentElement.append(host);const shadow=host.attachShadow({mode:"open"});
const style=document.createElement("style");style.id="overlay-css";style.textContent=css;shadow.append(style);
const stable=document.createElement("style");stable.textContent="*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";shadow.append(stable);
const mount=document.createElement("div");shadow.append(mount);
const lens={id:"sample",type:"quick",roomId:"fixture",url:location.href,body:"A quiet reference on this page.",tags:[],refs:[],anchor:{quote:{exact:"Selected passage"}},author:{id:"reader",handle:"reader"},createdAt:0,reactions:{},replyCount:0,saveCount:0};
function Fixture(){const [authorHandle,setAuthorHandle]=React.useState<string|null>("fixture-reader");window.setFixtureAccount=setAuthorHandle;return <Composer authorHandle={authorHandle} draft={{text:"Selected passage",rect:new DOMRect(40,40,120,20)}} referenceLenses={[lens]} overlapLenses={[]} currentRoomId="fixture" onCancel={()=>{}} onContentStateChange={()=>{}} onSubmit={()=>{throw new Error("Publishing is not allowed in this fixture")}}/>;}createRoot(mount).render(<Fixture/>);
`);
  server = await createServer({configFile:false, root:extension, plugins:[react()], server:{host:"127.0.0.1",port:0}});
  await server.listen();
  browser = await chromium.launch({headless:true, ...(process.env.LUMEN_CHROMIUM_EXECUTABLE ? {executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE} : {})});
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`;
  let cases = 0;
  for (const theme of ["classic", "signal", "paper", "linusbio"]) {
    for (const width of [1440, 800, 600, 480]) {
      await page.setViewportSize({width, height:1000});
      await page.goto(url);
      await page.locator(".composer-reference-editor").waitFor();
      await page.evaluate(theme => document.querySelector("[data-test-host]").dataset.lumenTheme = theme, theme);
      await page.evaluate(() => document.fonts.ready);
      const candidate = await page.evaluate(() => document.querySelector("[data-test-host]").shadowRoot.getElementById("overlay-css").textContent);
      const editor = page.locator(".composer-reference-editor");
      await editor.fill("A draft with **formatting** and a reference: [[lens:sample]]");
      async function capture(css) {
        return await page.evaluate(async css => {
          const shadow = document.querySelector("[data-test-host]").shadowRoot;
          shadow.getElementById("overlay-css").textContent = css;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return [...shadow.querySelectorAll(".composer, .composer *")].map(element => ({
            tag:element.tagName, className:element.getAttribute("class"),
            styles:[null, "::before", "::after"].map(pseudo => {
              const styles = getComputedStyle(element, pseudo);
              return Object.fromEntries(Array.from(styles, name => [name, styles.getPropertyValue(name)]));
            }),
            rect:JSON.stringify(element.getBoundingClientRect().toJSON()),
          }));
        }, css);
      }
      async function check(state) {
        const label = `${theme}/${width}/${state}`;
        if (baseline !== null) {
          const before = await capture(baseline);
          const beforeImage = await page.screenshot();
          const after = await capture(candidate);
          const afterImage = await page.screenshot();
          assert.deepEqual(after, before, `${label}: computed styles or geometry changed`);
          assert.deepEqual(afterImage, beforeImage, `${label}: screenshot changed`);
        } else {
          await capture(candidate);
        }
        const contract = await editor.evaluate(element => {
          const styles = getComputedStyle(element);
          const composer = getComputedStyle(element.closest(".composer"));
          return {background:styles.backgroundColor, border:styles.borderTopWidth, radius:styles.borderRadius,
            tokens:["ink","muted","primary","rule"].map(name => composer.getPropertyValue("--lumen-composer-" + name).trim())};
        });
        assert.equal(contract.background, "rgba(0, 0, 0, 0)", label);
        assert.equal(contract.border, "0px", label);
        assert.equal(contract.radius, "0px", label);
        assert.ok(contract.tokens.every(Boolean), `${label}: missing Composer token`);
        cases++;
      }
      await page.mouse.click(width - 10, 900);
      await check("draft");
      await editor.focus();
      await check("editor-focus");
      const tools = page.locator(".composer .tool-toggle");
      assert.equal(await tools.count(), 3);
      await tools.nth(0).hover();
      await check("tool-hover");
      await tools.nth(0).click();
      await check("format-menu");
      await tools.nth(1).click();
      await check("reference-panel");
      await tools.nth(2).click();
      await page.locator(".composer-preview-pane").waitFor();
      await check("preview");
    }
  }
  // Change skins on a mounted editor: both surface hosts must consume the same
  // resolved reading tokens, without remounting or losing an in-progress draft.
  const signatures = [];
  for (const host of ["lumen-root", "lumen-pdf-overlay"]) {
    await page.goto(`${url}?host=${host}`);
    const editor = page.locator(".composer-reference-editor");
    await editor.waitFor();
    await editor.fill("Draft survives a live skin change");
    const skins = [];
    for (const theme of ["classic", "signal", "paper", "linusbio", "classic"]) {
      await page.evaluate(theme => document.querySelector("[data-test-host]").dataset.lumenTheme = theme, theme);
      await editor.focus();
      const result = await editor.evaluate(element => {
        const shadow = element.getRootNode();
        const composer = element.closest(".composer");
        const probe = document.createElement("div");
        probe.style.cssText = "background-color:var(--lumen-reading-surface);color:var(--lumen-reading-ink);border:1px solid var(--lumen-reading-rule-strong);font-family:var(--lumen-font-prose)";
        composer.append(probe);
        const expected = getComputedStyle(probe);
        const actual = getComputedStyle(composer);
        const input = getComputedStyle(element);
        const result = {
          actual: [actual.backgroundColor, input.color, input.borderBottomColor, input.fontFamily],
          expected: [expected.backgroundColor, expected.color, expected.borderBottomColor, expected.fontFamily],
          signature: [actual.backgroundColor, actual.borderColor, actual.boxShadow, input.fontFamily],
        };
        probe.remove();
        return result;
      });
      assert.deepEqual(result.actual, result.expected, `${host}/${theme}: Composer must follow shared skin tokens`);
      if (theme === "linusbio") {
        const backgrounds = await editor.evaluate(element => {
          const shadow = element.getRootNode();
          const companion = document.createElement("div");
          companion.className = "info-panel companion-panel companion-open";
          shadow.append(companion);
          const colors = [getComputedStyle(element.closest(".composer")).backgroundColor, getComputedStyle(companion).backgroundColor];
          companion.remove();
          return colors;
        });
        assert.equal(backgrounds[0], backgrounds[1], `${host}: LinusBio Composer background must match Companion`);
      }
      assert.equal(await editor.innerText(), "Draft survives a live skin change");
      skins.push(result.signature);
    }
    assert.equal(new Set(skins.slice(0, 4).map(JSON.stringify)).size, 4, `${host}: skins must remain distinct`);
    assert.deepEqual(skins[0], skins[4], `${host}: switching back must restore the original skin`);
    await page.getByRole("switch", {name:"Posting as @fixture-reader", exact:true}).waitFor();
    await page.evaluate(() => window.setFixtureAccount("other-reader"));
    await page.getByRole("switch", {name:"Posting as @other-reader", exact:true}).waitFor();
    await page.getByRole("button", {name:"Preview", exact:true}).click();
    await page.locator(".composer-preview-pane").getByText("@other-reader", {exact:false}).waitFor();
    await page.evaluate(() => window.setFixtureAccount(null));
    await page.getByRole("switch", {name:"Posting with your account", exact:true}).waitFor();
    assert.equal(await page.locator(".composer-preview-pane").getByText("@other-reader", {exact:false}).count(), 0);
    assert.equal(await editor.innerText(), "Draft survives a live skin change");
    signatures.push(skins);
  }
  assert.deepEqual(signatures[0], signatures[1], "PDF and webpage Composer skins must match");
  assert.deepEqual(errors, [], "Unexpected browser errors");
  console.log(`Composer CSS: ${cases} states passed across four themes and four viewport widths; live skin switching, draft preservation and PDF/webpage parity passed${baseline !== null ? "; baseline styles, geometry, and pixels unchanged" : ""}.`);
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
  assert.equal(resolve(dirname(fixture)), resolve(extension), "Fixture cleanup must stay inside the extension workspace");
  rmSync(fixture, {recursive:true, force:true});
}
