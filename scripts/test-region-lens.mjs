// Isolated shared region acceptance; disposable browser, local storage and API only.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const extension=join(root,"apps/extension");
const fixture=mkdtempSync(join(extension,".tmp-region-qa-"));
const modulePath=process.env.LUMEN_PLAYWRIGHT_MODULE;
const {chromium}=await import(modulePath?pathToFileURL(resolve(modulePath)).href:"playwright-core");
const artifacts=mkdtempSync(join(tmpdir(),"lumen-region-qa-"));
console.log("Test artifacts:",artifacts);
let server,browser;
try {
 writeFileSync(join(fixture,"index.html"),`<!doctype html><html><body style="margin:60px;background:#fbfcfc"><h1>Region Lens fixture</h1><img id="scene" width="600" height="300" alt="Landscape" src="scene.svg"><p id="passage" style="width:600px;height:80px">Ordinary readable text remains selectable outside region mode.</p><div id="scroll" style="width:620px;height:150px;overflow:auto"><div style="height:400px"><canvas id="diagram" width="600" height="300"></canvas></div></div><script type="module" src="main.tsx"></script></body></html>`);
 writeFileSync(join(fixture,"scene.svg"),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><rect width="600" height="300" fill="#e6ece3"/><path d="M0 300 220 30 400 300" fill="#337d65"/></svg>');
 writeFileSync(join(fixture,"main.tsx"),`
import React,{useState,useMemo} from "react";
import {createRoot} from "react-dom/client";
import css from "../src/styles.css?inline";
import {RegionLensSurface} from "../src/features/region-lens/RegionLensSurface";
import {webpageRegionAdapter} from "../src/features/region-lens/webpage";
const w=window as any;
w.chrome={storage:{local:{get:async key=>({[key]:JSON.parse(localStorage.getItem(key)||"null")}),set:async values=>{for(const [key,value]of Object.entries(values))localStorage.setItem(key,JSON.stringify(value));},remove:async key=>localStorage.removeItem(key)}},runtime:{sendMessage:async()=>({ok:true,value:null})}};
const host=document.createElement("div");host.id="lumen-root";host.dataset.lumenTheme="linusbio";host.dataset.lumenMode="full";host.style.cssText="all:initial;position:fixed;width:0;height:0;left:0;top:0;z-index:2147483647";document.documentElement.append(host);const shadow=host.attachShadow({mode:"open"});const style=document.createElement("style");style.textContent=css;shadow.append(style);const mount=document.createElement("div");shadow.append(mount);
function App(){const [lenses,setLenses]=useState(()=>JSON.parse(localStorage.getItem("test-lenses")||"[]"));const [mode,setMode]=useState("full");const [disabled,setDisabled]=useState(false);w.setMode=setMode;w.setDisabled=setDisabled;const adapter=useMemo(webpageRegionAdapter,[]);return <RegionLensSurface adapter={adapter} lenses={lenses} roomId="test-room" token="fake" authorHandle="tester" readingMode={mode} disabled={disabled} draftScope="region-test" onAuthRejected={()=>{}} onBusyChange={busy=>w.busy=busy} onReact={()=>{}} onReport={()=>{}} publish={async(input,anchor)=>{const lens={...input,anchor,id:"region-"+(lenses.length+1),roomId:"test-room",url:location.href,refs:[],author:{id:"tester",handle:"tester"},createdAt:Date.now(),reactions:{},replyCount:0,saveCount:0};w.lastPost=lens;setLenses([...lenses,lens]);localStorage.setItem("test-lenses",JSON.stringify([...lenses,lens]));return lens;}}/>;}
createRoot(mount).render(<App/>);
`);
 server=await createServer({configFile:false,root:extension,plugins:[react()],resolve:{alias:{"@lumen/schema":join(root,"packages/schema/src/index.ts")}},server:{host:"127.0.0.1",port:0}});await server.listen();
 browser=await chromium.launch({headless:true,...(process.env.LUMEN_CHROMIUM_EXECUTABLE?{executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:950}});page.setDefaultTimeout(12000);const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`);
 async function drag(selector,start={x:.15,y:.2},end={x:.55,y:.6},{releaseShortcutDuringDrag=false}={}){const b=await page.locator(selector).boundingBox();assert(b);await page.keyboard.down("Alt");await page.mouse.move(b.x+b.width*start.x,b.y+b.height*start.y);await page.mouse.down();if(releaseShortcutDuringDrag) await page.keyboard.up("Alt");await page.mouse.move(b.x+b.width*end.x,b.y+b.height*end.y,{steps:6});await page.mouse.up();if(!releaseShortcutDuringDrag) await page.keyboard.up("Alt");}
 async function dragViewport(start,end,{releaseShortcutDuringDrag=false}={}){await page.keyboard.down("Alt");await page.mouse.move(start.x,start.y);await page.mouse.down();if(releaseShortcutDuringDrag) await page.keyboard.up("Alt");await page.mouse.move(end.x,end.y,{steps:6});await page.mouse.up();if(!releaseShortcutDuringDrag) await page.keyboard.up("Alt");}
 assert.equal(await page.getByRole("button",{name:"Select region",exact:true}).count(),0);
 const sceneBox=await page.locator("#scene").boundingBox();assert(sceneBox);
 await page.mouse.move(sceneBox.x+sceneBox.width*.15,sceneBox.y+sceneBox.height*.2);await page.mouse.down();await page.mouse.move(sceneBox.x+sceneBox.width*.55,sceneBox.y+sceneBox.height*.6,{steps:6});await page.mouse.up();
 await page.waitForTimeout(100);assert.equal(await page.locator("[contenteditable=true]").count(),0);assert.equal(await page.locator(".region-lens-capture").count(),0);
 await dragViewport({x:900,y:180},{x:700,y:420});await page.getByRole("switch",{name:"Posting as @tester",exact:true}).waitFor();
 await page.locator("[contenteditable=true]").fill("A region from page whitespace");await page.screenshot({path:join(artifacts,"composer.png")});await page.getByRole("button",{name:"Publish",exact:true}).click();
 await page.getByRole("button",{name:"Close region Lens",exact:true}).waitFor();assert((await page.locator(".card").innerText()).includes("A region from page whitespace"));
 await page.screenshot({path:join(artifacts,"published.png")});
 const anchor=await page.evaluate(()=>window.lastPost.anchor);assert.equal(anchor.kind,"region");assert.equal(anchor.region.coordinateSpace,"page-pixels");assert.deepEqual(anchor.region.target,{kind:"web-page"});assert.equal(anchor.region.rect.x,700);assert.equal(anchor.region.rect.y,180);assert.equal(anchor.region.rect.width,200);assert.equal(anchor.region.rect.height,240);assert.equal(anchor.pdf,undefined);assert.equal(anchor.image,undefined);
 await page.getByRole("button",{name:"Close region Lens",exact:true}).click();
 console.log("PASS ordinary drag remains untouched / Alt region gesture / shared Composer identity / publication / shared LensCard");
 await page.reload();const marker=page.locator(".region-lens-marker").first();await marker.waitFor();
 const before=await page.locator(".region-lens-outline").first().boundingBox();
 await page.locator("#scene").evaluate(el=>{el.style.width="420px";el.style.height="210px";});
 assert.deepEqual(await page.locator(".region-lens-outline").first().boundingBox(),before);
 await page.evaluate(()=>window.setDisabled(true));assert(await marker.isDisabled());await page.evaluate(()=>window.setDisabled(false));
 await page.locator("#scene").evaluate(el=>el.setAttribute("src","scene.svg?replacement"));await marker.waitFor();
 await page.evaluate(()=>document.body.style.minHeight="2000px");
 await page.evaluate(()=>window.scrollTo(0,100));
 await page.waitForFunction(()=>Math.abs(document.getElementById("lumen-root").shadowRoot.querySelector(".region-lens-outline").getBoundingClientRect().y-80)<2);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.waitForFunction(()=>Math.abs(document.getElementById("lumen-root").shadowRoot.querySelector(".region-lens-outline").getBoundingClientRect().y-180)<2);
 console.log("PASS persisted page anchor / media resize independence / interaction exclusion / document scrolling projection");
 // Reverse drag across the image, text and surrounding whitespace, without a text selection.
 await page.evaluate(()=>getSelection().removeAllRanges());
 await dragViewport({x:650,y:550},{x:100,y:160},{releaseShortcutDuringDrag:true});
 await page.locator("[contenteditable=true]").fill("A reverse cross-element region");await page.getByRole("button",{name:"Publish",exact:true}).click();await page.getByRole("button",{name:"Close region Lens",exact:true}).click();
 const reverse=await page.evaluate(()=>window.lastPost.anchor.region.rect);
 assert.deepEqual(reverse,{x:100,y:160,width:550,height:390});
 // Cover the remaining vertical/horizontal direction combinations.
 for(const [start,end] of [[{x:720,y:160},{x:920,y:340}],[{x:920,y:160},{x:720,y:340}],[{x:720,y:340},{x:920,y:160}]]){
   await dragViewport(start,end);await page.locator("[contenteditable=true]").fill("Directional region");await page.getByRole("button",{name:"Publish",exact:true}).click();await page.getByRole("button",{name:"Close region Lens",exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.lastPost.anchor.region.rect),{x:720,y:160,width:200,height:180});
 }
 await page.locator("#passage").evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(range);});assert((await page.evaluate(()=>getSelection().toString())).includes("Ordinary readable"));
 assert.deepEqual(errors,[]);console.log("PASS shortcut release keeps an active drag / all four drag directions / cross-element capture / normal text selection remains available / no browser errors");
} finally {await browser?.close();await server?.close();rmSync(fixture,{recursive:true,force:true});}
