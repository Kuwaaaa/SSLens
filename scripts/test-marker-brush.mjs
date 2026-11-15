import { createServer } from '../apps/extension/node_modules/vite/dist/node/index.js';
import react from '../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js';
import { chromium } from '../tools/art-director/node_modules/playwright/index.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('apps/extension'), fixture=mkdtempSync(join(root,'.tmp-brush-qa-'));
let server,browser;
try {
writeFileSync(join(fixture,'index.html'),'<html><body><div id="app"></div><script type="module" src="main.tsx"></script></body></html>');
writeFileSync(join(fixture,'main.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';
import {MarkerBrushControls} from '../src/MarkerBrushSettings';import {LocaleProvider} from '../src/shared/i18n';import '../src/popup.css';
import * as marker from '../src/marker';import {DEFAULT_MARKER_BRUSH_SETTINGS as defaults} from '../src/marker-brush';
const stored=JSON.parse(sessionStorage.getItem('fixture-storage')||'null')||{'lumen.locale':'en','lumen.marker.brush':{...defaults,variant:'fork'}};
window.chrome={storage:{local:{get:async()=>stored,set:async v=>{Object.assign(stored,v);sessionStorage.setItem('fixture-storage',JSON.stringify(stored));}},onChanged:{addListener(){},removeListener(){}}}};
window.stored=stored;window.marker=marker;window.defaults=defaults;
createRoot(document.getElementById('app')).render(<LocaleProvider><div className="popup"><MarkerBrushControls theme="linusbio"/></div></LocaleProvider>);
const p=document.createElement('p');p.id='sample';p.textContent='A little ink on the page with a second line to explore.';p.style.cssText='font:24px/1.6 Arial;width:280px;margin:20px;padding:10px;background:white;color:#161616';document.body.append(p);
const range=document.createRange();range.selectNodeContents(p);marker.injectMarkerStyles('linusbio');marker.applyHighlight('test',range);marker.setMarkerStyle('brush');marker.setMarkerBrushSettings({...defaults,variant:'fork'});
`);
server=await createServer({root:fixture,configFile:false,plugins:[react()],server:{host:'127.0.0.1',port:0}});await server.listen();
browser=await chromium.launch({headless:true,...(process.env.LUMEN_CHROMIUM_EXECUTABLE?{executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE}:{})});
const page=await browser.newPage({viewport:{width:360,height:600}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(server.resolvedUrls.local[0]);
await page.locator('fieldset:not([disabled])').waitFor();
const selects=page.locator('fieldset select');await selects.first().selectOption('fork');
assert((await selects.first().boundingBox()).height < 50);
assert.equal(await page.locator('details[open]').count(),0);assert.equal(await page.locator('fieldset > label input[type=range]').count(),3);
await page.locator('input[type=range]').first().fill('0.8');
await selects.first().selectOption('ink');await selects.nth(1).selectOption('reverse');await selects.nth(1).selectOption('dry');await selects.nth(1).selectOption('shadow');
await selects.first().selectOption('fork');assert.equal(await page.locator('input[type=range]').first().inputValue(),'0.8');
await page.locator('.popup-brush-reset').click();assert.equal(await page.locator('input[type=range]').first().inputValue(),'0.55');
assert.equal(await page.evaluate(()=>window.stored['lumen.marker.brush'].ink.style),'shadow');
await page.locator('details summary').click();assert.equal(await page.locator('details[open]').count(),1);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360));
for(const variant of ['fork','ink'])for(const style of variant==='ink'?['dry','shadow','reverse']:['dry']){
 const result=await page.evaluate(({variant,style})=>{window.marker.setMarkerBrushSettings({...window.defaults,variant,ink:{...window.defaults.ink,style}});const svg=document.querySelector('[data-lumen-marker-overlay]');return {paths:svg.querySelectorAll('path').length,text:svg.textContent,bad:/NaN|Infinity/.test(svg.outerHTML),pointer:svg.style.pointerEvents,glyphs:svg.querySelectorAll('text').length,blend:getComputedStyle(svg).mixBlendMode,original:document.querySelector('#sample').textContent};},{variant,style});
 assert(result.paths>0);assert(!result.bad);assert.equal(result.pointer,'none');if(variant==='ink'){assert(result.text.includes('little ink'));assert.equal(result.blend,'normal');}else{assert.equal(result.glyphs,0);assert.equal(result.blend,'multiply');assert(result.original.includes('little ink'));}
}
// The redraw preference persists independently of variant controls and restores host glyphs.
const redraw = page.getByRole('switch', {name:'Redraw page text'});
await selects.first().selectOption('fork');assert(await redraw.isDisabled());assert(!(await redraw.isChecked()));
await selects.first().selectOption('lettering');assert(await redraw.isEnabled());assert(await redraw.isChecked());
await redraw.uncheck();assert.equal(await page.evaluate(()=>window.stored['lumen.marker.brush'].redrawText),false);
await page.evaluate(()=>window.marker.setMarkerBrushSettings(window.stored['lumen.marker.brush']));
assert.equal(await page.locator('[data-lumen-marker-overlay] text').count(),0);
assert((await page.locator('#lumen-marker-style').textContent()).includes('color: inherit'));
await selects.first().selectOption('ink');assert(!(await redraw.isChecked()));
assert.equal(await page.locator('.popup-brush-preview text').textContent(),'A little ink on the page');
assert.equal(await page.locator('.popup-brush-preview defs').count(),0);
await page.reload();await page.locator('fieldset:not([disabled])').waitFor();assert(!(await redraw.isChecked()));
await redraw.check();assert.equal(await page.evaluate(()=>window.stored['lumen.marker.brush'].redrawText),true);
await page.evaluate(()=>window.marker.setMarkerBrushSettings(window.stored['lumen.marker.brush']));
assert((await page.locator('[data-lumen-marker-overlay] text').count())>0);
assert((await page.locator('#lumen-marker-style').textContent()).includes('color: transparent'));
await page.evaluate(()=>window.marker.setMarkerBrushSettings({...window.defaults,variant:'fork'}));
await page.screenshot({path:join(root,'../../.codex-logs/brush-popup-qa.png'),fullPage:true});
await page.locator('#sample').scrollIntoViewIfNeeded();
await page.evaluate(()=>window.marker.refreshMarkerDecorations());
await page.screenshot({path:join(root,'../../.codex-logs/brush-fork-page-qa.png')});
assert.deepEqual(errors,[]);console.log('PASS: 360px Popup, persisted variant and redraw preferences, reload, redraw on/off rendering, Fork and all Ink treatments; no browser errors.');
}finally{await browser?.close();await server?.close();rmSync(fixture,{recursive:true,force:true});}
