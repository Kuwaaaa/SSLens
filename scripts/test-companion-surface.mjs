// Isolated Companion acceptance: no extension profile, WebSocket, or real messages.
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
const { chromium } = await import(process.env.LUMEN_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.LUMEN_PLAYWRIGHT_MODULE).href : "../tools/art-director/node_modules/playwright/index.mjs");
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { createServer as createPortProbe } from "node:net";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "apps/extension");
const fixture = mkdtempSync(join(extension, ".tmp-companion-qa-"));
const captureBefore = process.argv.includes("--capture-before");
const artifacts = resolve(root, "tmp-shots/companion-layout");
const closeups = join(artifacts, "closeup");
mkdirSync(artifacts, { recursive: true });
mkdirSync(closeups, { recursive: true });
let server, browser;
try {
  writeFileSync(join(fixture, "index.html"), '<!doctype html><html><body style="margin:40px;background:#f8faf8;font-family:Arial"><h1>A page to read</h1><p>Companion stays at the edge of the page.</p><script type="module" src="main.tsx"></script></body></html>');
  writeFileSync(join(fixture, "main.tsx"), `
import React, { useEffect, useState } from "react";
import { useCompanionRoom } from "../src/content/companion/useCompanionRoom";
import { createRoot } from "react-dom/client";
import { CompanionPanel } from "../src/content/components/CompanionPanel";
import { Orb } from "../src/content/components/Orb";
import { useCompanionExpressions } from "../src/content/companion/useCompanionExpressions";
import { useCompanionAudio } from "../src/content/companion/useCompanionAudio";
import { CompanionExpressionLayer } from "../src/content/components/CompanionExpressionLayer";
import { createAnchor, restoreAnchor } from "@lumen/anchoring";
import { EMPTY_LISTENING, listeningPosition } from "@lumen/schema";
import css from "../src/styles.css?inline";
const host = document.createElement("div");
host.id = "fixture-host";
host.dataset.lumenTheme = "linusbio";
host.dataset.lumenMode = "full";
document.documentElement.append(host);
const shadow = host.attachShadow({mode:"open"});
const style = document.createElement("style"); style.textContent = css; shadow.append(style);
const mount = document.createElement("div"); shadow.append(mount);
window.__tosses = []; window.__closed = false;
const preferences = JSON.parse(localStorage.getItem("companion-test-preferences") || "{}");
const preferenceListeners = new Set();
window.chrome = {storage:{local:{async getKeys(){return Object.keys(preferences);},async get(keys){const names=typeof keys==="string"?[keys]:keys??Object.keys(preferences); const stored=Object.fromEntries(names.map(key=>[key,preferences[key]])); if(window.__delayPreferences) await new Promise(resolve=>window.__releasePreferences=resolve); return stored;},async set(values){
  Object.assign(preferences,values); localStorage.setItem("companion-test-preferences",JSON.stringify(preferences));
  const changes = Object.fromEntries(Object.entries(values).map(([key,newValue])=>[key,{newValue}]));
  preferenceListeners.forEach(listener=>listener(changes,"local"));
}},onChanged:{addListener(listener){preferenceListeners.add(listener);},removeListener(listener){preferenceListeners.delete(listener);}}}};
let music = {...EMPTY_LISTENING,queue:[]};
function App() {
  const [readingMode, setReadingMode] = useState("full"); window.__setReadingMode = setReadingMode;
  const room = useCompanionRoom("me", readingMode);
  const active = room.active;
  window.__sent ??= [];
  const send = payload => window.__sent.push(payload);
  const setActive = value => value ? room.join(send) : room.leave(send);
  const reveal = () => room.handleEvent({type:"companion_presence",users:["me","other"]});
  window.__reveal = reveal;
  window.__visibility = room.visibility;
  window.__active = room.active;
  window.__roomEvent = room.handleEvent;
  window.__roomClose = room.handleBridgeClose;
  window.__roomMessages = room.messages;
  window.__emojiBursts = room.emojiBursts;
  window.__toss = emoji => room.tossEmoji(() => {}, true, emoji);
  window.__throwToss = () => room.tossEmoji(() => {throw new Error("Port gone");}, true, "x");
  window.__throwExpression = () => room.expressions.sendExpression(() => {throw new Error("Port gone");}, true, {kind:"sticker",sticker:"hello",y:.5});
  const [expanded, setExpanded] = useState(true);
  window.__setExpanded = setExpanded;
  useEffect(() => { if (expanded && !active) room.join(send); }, [expanded]);
  const hide = () => { if (room.visibility === "lurk") room.leave(send); window.__closed = true; setExpanded(false); };
  const [occupied, setOccupied] = useState<boolean | null>(true);
  window.__setOccupied = setOccupied;
  window.__setActive = setActive;
  const [connected, setConnected] = useState(true);
  const messages = room.messages;
  const [reanchor, setReanchor] = useState(null); window.__reanchor = setReanchor;
  window.__setConnected = setConnected;
  const expressions = room.expressions;
  const [selection, setSelection] = useState(null);
  window.__selectText = () => { const range = document.createRange(); range.selectNodeContents(document.querySelector("p")); setSelection(createAnchor(range)); };
  window.__receive = expressions.handleEvent;
  window.__live = expressions.live;
  window.__music = expressions.listening;
  window.__seen = expressions.seen;
  const applyListening = command => {
    if (command.action === "add") {
      const track = {id:crypto.randomUUID(),url:command.url,title:command.title,handle:"me"};
      music = music.current ? {...music,queue:[...music.queue,track]} : {...music,current:track,updatedAt:Date.now()};
    } else {
      if (command.revision !== music.revision) return;
      const now = Date.now();
      if(command.action === "skip") { const [current,...queue]=music.queue; music={...music,current:current??null,queue,position:0,updatedAt:now,playing:!!current&&music.playing}; }
      else music={...music,position:listeningPosition(music,now),updatedAt:now,playing:command.action==="play"};
    }
    reveal();
    music={...music,revision:music.revision+1};
    expressions.handleEvent({type:"companion_listening_state",state:music,serverAt:Date.now()});
  };
  const onListening = command => window.__delayListening ? setTimeout(() => applyListening(command), 250) : applyListening(command);
  const audio = useCompanionAudio(expressions.listening,active,connected,expressions.serverOffset,onListening);
  window.__audio = audio;
  const onLocate = event => { const range=restoreAnchor(event.anchor); range?.startContainer.parentElement?.scrollIntoView(); expressions.replay(event); };
  const onSeen = id => { reveal(); expressions.handleEvent({type:"companion_point_seen",pointId:id,userId:"me",handle:"me"}); };
  const controls = {selection,policy:expressions.policy,setPolicy:expressions.setPolicy,muted:expressions.muted,toggleMute:expressions.toggleMute,history:expressions.history,seen:expressions.seen,
    onExpression:expression=>{reveal();expressions.handleEvent({type:"companion_expression",event:{...expression,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()}});},
    onReplay:expressions.replay,onLocate,onSeen,
    onPreview:fx=>expressions.replay({kind:"fx",fx,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()}),
    listening:expressions.listening,listeningError:expressions.listeningError,onListening,audio};
  return <><Orb occupied={occupied} expanded={expanded} onToggle={() => expanded ? hide() : setExpanded(true)} />{expanded && <CompanionPanel controls={controls} active={active} visibility={room.visibility} connected={connected} count={room.count} reanchorTargetId={reanchor} announcement={room.announcement}
    emojiChoices={Array.from({length:6}, (_, i) => String.fromCodePoint(0x1f331+i))}
    messages={messages} currentUserId="me"
    onClose={hide} onJoin={() => setActive(true)} onLeave={() => {setActive(false);setExpanded(false);}}
    onToss={emoji => {reveal();window.__tosses.push(emoji);}}
    onSend={body => room.sendChat(payload => {
      if(window.__holdEcho) { window.__pendingPayload=payload; return; }
      if (window.__failSend) room.handleEvent({type:"companion_chat_failed",clientId:payload.clientId});
      else queueMicrotask(() => {reveal();room.handleEvent({...payload,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()});});
    }, connected, body)}
    onRetry={message => room.sendChat(payload => queueMicrotask(() => room.handleEvent({...payload,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()})), connected, message.body, message.clientId)}
  ><div className="reanchor-hint" tabIndex={-1}>Select the new text anchor on the page.<button onClick={()=>setReanchor(null)}>Cancel re-anchor</button></div></CompanionPanel>}{active && <CompanionExpressionLayer live={expressions.live} onLocate={onLocate} onSeen={onSeen}/>}</>;
}
createRoot(mount).render(<App/>);
`);
  // Exercise the real Overlay, including asynchronous settings and hidden/auth transitions.
  writeFileSync(join(fixture, "overlay.html"), '<!doctype html><html><body><p>Companion stays at the edge of the page.</p><script type="module" src="overlay.tsx"></script></body></html>');
  writeFileSync(join(fixture, "overlay.tsx"), `
import React from "react";
import { bootContentRuntime } from "../src/content/bootstrap";
import { Overlay } from "../src/content/Overlay";
const storage = {"lumen.token":"test-token", "lumen.user":{userId:"me",handle:"reader"}, "lumen.readingMode":"full"};
const listeners = new Set();
window.__ports=[];
const event = () => ({ addListener(){}, removeListener(){} });
window.__updateSettings = changes => { const payload={}; for(const [key,value] of Object.entries(changes)) { payload[key]={newValue:value,oldValue:storage[key]}; storage[key]=value; } listeners.forEach(fn=>fn(payload,"local")); };
window.chrome = {
 storage: {local: {
   async getKeys(){return Object.keys(storage);},
   async get(){ await new Promise(resolve=>setTimeout(resolve,30)); return {...storage}; },
   async set(changes){window.__updateSettings(changes);}, async remove(keys){window.__updateSettings(Object.fromEntries(keys.map(key=>[key,undefined])));}
 }, onChanged:{addListener(fn){listeners.add(fn);},removeListener(fn){listeners.delete(fn);}}},
 runtime: {
   async sendMessage(message) {
     if(message.namespace==="lumen.api" && message.action==="fetchLensesForRoom") return {ok:true,value:[{id:"fixture-lens",roomId:message.roomId,url:location.href,authorId:"me",anonymous:false,type:"quick",tags:[],body:"A small note",refs:[],anchor:{quote:{exact:"Companion stays at the edge of the page."}},createdAt:Date.now(),reactions:{}}]};
     if(message.namespace==="lumen.shelf") return {ok:true,value:{version:1,items:[]}};
     return {ok:true,value:null};
   },
   connect(){const handlers=[],disconnects=[];const port={messages:[],open(){handlers.forEach(fn=>fn({namespace:"lumen.ws",type:"open"}));},drop(){disconnects.forEach(fn=>fn());},onMessage:{addListener(fn){handlers.push(fn);}},onDisconnect:{addListener(fn){disconnects.push(fn);}},disconnect(){},postMessage(message){this.messages.push(message); if(message.type==="connect" && !window.__holdBridge) queueMicrotask(()=>this.open()); }};window.__ports.push(port);return port;}
 }
};
void bootContentRuntime(props=><Overlay {...props}/>);
`);
  const baselineSource = {name:"companion-before",enforce:"pre",load(id) {
    const clean = id.split("?")[0].replaceAll(String.fromCharCode(92), "/");
    const prefix = extension.replaceAll(String.fromCharCode(92), "/") + "/src/";
    if (!captureBefore || !clean.startsWith(prefix)) return null;
    try { return execFileSync("git", ["-c", "safe.directory=" + root.replaceAll(String.fromCharCode(92), "/"), "show", "HEAD:apps/extension/src/" + clean.slice(prefix.length)], {cwd:root,encoding:"utf8",stdio:["ignore","pipe","ignore"]}); } catch { return null; }
  }};
  // Vite treats port 0 as its default 5173, which can be reserved on Windows.
  const probe = createPortProbe();
  await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(0, "127.0.0.1", resolve); });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  server = await createServer({configFile:false, root:extension, plugins:[baselineSource,react()], server:{host:"127.0.0.1", port, strictPort:true, watch:null}});
  await server.listen();
  browser = await chromium.launch({
    headless:true,
    executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE,
    args:process.argv.includes("--audio-only") ? ["--autoplay-policy=user-gesture-required"] : [],
  });
  if (process.argv.includes("--audio-only")) {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    let requests = 0;
    let failMedia = false;
    const wave = Buffer.alloc(44 + 8000 * 2 * 30);
    wave.write("RIFF"); wave.writeUInt32LE(wave.length-8,4); wave.write("WAVEfmt ",8); wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22); wave.writeUInt32LE(8000,24); wave.writeUInt32LE(16000,28); wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34); wave.write("data",36); wave.writeUInt32LE(wave.length-44,40);
    for (let i=0; i<8000*30; i++) wave.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*220*i/8000)),44+i*2);
    const fileIndex = process.argv.indexOf("--audio-file");
    const bytes = fileIndex >= 0 ? readFileSync(process.argv[fileIndex+1]) : wave;
    await page.route("https://audio.example.test/**", route => { requests++; if (failMedia) return route.abort("failed"); return route.fulfill({status:200,contentType:fileIndex >= 0 ? "audio/mpeg" : "audio/wav",body:bytes}); });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`);
    await page.getByLabel("Chat message",{exact:true}).waitFor();
    const panel = page.getByRole("region",{name:"companion",exact:true});
    const tools = panel.locator(".companion-quick-tools");
    assert.equal(await tools.locator("button").count(), 4, "FX is kept in receiver controls while chat tools stay focused");
    assert.equal(await panel.locator(".listening-card").count(), 0, "Listening details stay hidden until audio is opened");
    await page.waitForTimeout(450);
    const before = await panel.boundingBox();
    await page.getByRole("button",{name:"Add audio track",exact:true}).click();
    await page.waitForTimeout(350);
    assert.ok(Math.abs((await panel.boundingBox()).height-before.height)<1,"Opening audio must not resize Companion");
    const listeningSheet = page.getByRole("dialog", {name:"Listening", exact:true});
    await listeningSheet.getByRole("button", {name:"add", exact:true}).focus();
    await page.keyboard.press("Tab");
    assert.equal(await listeningSheet.getByRole("button", {name:"Close listening", exact:true}).evaluate(el=>el.getRootNode().activeElement===el), true, "Audio dialog contains keyboard focus");
    await page.keyboard.press("Escape");
    await listeningSheet.waitFor({state:"hidden"});
    assert.equal(await panel.isVisible(), true, "Escape closes the audio dialog before Companion");
    assert.equal(await page.getByRole("button", {name:"Add audio track", exact:true}).evaluate(el=>el.getRootNode().activeElement===el), true, "Closing audio restores its trigger focus");
    await page.getByRole("button",{name:"Add audio track",exact:true}).click();
    await page.getByLabel("Audio link",{exact:true}).fill("https://audio.example.test/test.mp3");
    await page.getByRole("button",{name:"add",exact:true}).click();
    assert.equal(requests,0,"Adding a track must not load media");
    await page.evaluate(()=>window.__delayListening=true);
    await page.getByRole("button",{name:"play for everyone",exact:true}).click();
    await page.waitForFunction(()=>window.__audio.playing && window.__audio.position>1);
    assert.ok(requests>0);
    const time = await page.evaluate(()=>window.__audio.position);
    await page.waitForTimeout(2500);
    assert.ok(await page.evaluate(t=>window.__audio.position>t+1,time),"Real media playback must continue across sync ticks");
    await page.getByRole("button",{name:"pause for everyone",exact:true}).click();
    await page.waitForFunction(()=>!window.__music.playing && !window.__audio.playing);
    await page.getByRole("button",{name:"stop listening",exact:true}).click();
    await page.waitForFunction(()=>!window.__audio.enabled);
    // Another user's shared playback cannot opt this reader in.
    const requestCount = requests;
    await page.evaluate(()=>window.__receive({type:"companion_listening_state",state:{...window.__music,playing:true,updatedAt:Date.now(),revision:window.__music.revision+1},serverAt:Date.now()}));
    await page.waitForTimeout(1100);
    assert.equal(requests,requestCount);
    assert.equal(await page.evaluate(()=>window.__audio.enabled),false);
    await page.getByRole("button",{name:"start listening",exact:true}).click();
    await page.waitForFunction(()=>window.__audio.playing);
    await page.getByRole("button",{name:"Close listening",exact:true}).click();
    for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:480}]) {
      await page.setViewportSize(viewport);
      const indicator = tools.locator(".companion-listening-indicator");
      await indicator.scrollIntoViewIfNeeded();
      assert.equal(await indicator.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight),true,"Indicator content must fit");
      assert.equal(await indicator.locator(".companion-waveform i").count(),5);
      assert.equal(await indicator.locator(".companion-waveform").isVisible(),true,"Listening indicator stays available while the sheet is closed");
      assert.equal(await indicator.evaluate(el=>{const b=el.getBoundingClientRect();return [...el.querySelectorAll("i")].every(i=>{const r=i.getBoundingClientRect();return r.left>=b.left && r.right<=b.right && r.top>=b.top && r.bottom<=b.bottom;});}),true,"Waveform bars must stay within the button");
    }
    await page.screenshot({animations:"disabled",path:join(artifacts,"audio-toolbar.png")});
    failMedia = true;
    await page.evaluate(()=>window.__receive({type:"companion_listening_state",state:{...window.__music,current:{...window.__music.current,id:"failed-track",url:"https://audio.example.test/failed.mp3"},position:0,updatedAt:Date.now(),revision:window.__music.revision+1},serverAt:Date.now()}));
    await page.waitForFunction(()=>window.__audio.error && !window.__audio.playing);
    const retry = page.getByRole("button",{name:"Listening playback failed. Click to retry.",exact:true});
    assert.equal(await retry.evaluate(el=>el.classList.contains("is-active")),false,"Failed playback must not animate as playing");
    failMedia = false;
    await retry.click();
    await page.waitForFunction(()=>window.__audio.playing && !window.__audio.error);
    await page.getByRole("button",{name:"leave room",exact:true}).click();
    await page.waitForFunction(()=>!window.__audio.enabled && !window.__audio.playing);
    assert.deepEqual(errors,[]);
    console.log(`Companion audio/browser acceptance passed (${fileIndex >= 0 ? "supplied MP3" : "non-silent WAV"}). Screenshots: ${artifacts}`);
  } else {
  const componentOnly = process.argv.includes("--component-only");
  if (!componentOnly) {
  const overlayPage = await browser.newPage({viewport:{width:1440,height:900}});
  const overlayErrors = [];
  overlayPage.on("pageerror", error => overlayErrors.push(error.message));
  await overlayPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/overlay.html`);
  const realOrb = overlayPage.getByRole("button", {name:"Open companion",exact:true});
  await realOrb.waitFor();
  await overlayPage.waitForFunction(() => (CSS.highlights.get("lumen-marker")?.size ?? 0) > 0);
  await overlayPage.evaluate(()=>{window.__holdBridge=true;window.__ports.at(-1).drop();});
  await realOrb.click();
  await overlayPage.locator(".panel-status .quiet").filter({hasText:"connecting"}).waitFor();
  assert.equal(await overlayPage.getByLabel("Chat message",{exact:true}).isDisabled(),true,"Null-port join remains connecting");
  await overlayPage.waitForFunction(()=>window.__ports.length>1 && window.__ports.at(-1).messages.some(message=>message.type==="connect" && message.companionActive && message.companionVisibility==="lurk"));
  await overlayPage.evaluate(()=>{window.__holdBridge=false;window.__ports.at(-1).open();});
  await overlayPage.getByLabel("Chat message",{exact:true}).waitFor();
  await overlayPage.evaluate(() => {window.__holdBridge=true;window.__updateSettings({"lumen.token":"new-token-scope"});});
  await overlayPage.waitForFunction(()=>window.__ports.some(port=>port.messages.some(message=>message.type==="connect" && message.token==="new-token-scope" && message.companionActive)));
  await overlayPage.locator(".panel-status .quiet").filter({hasText:"connecting"}).waitFor();
  assert.equal(await overlayPage.getByLabel("Chat message",{exact:true}).isDisabled(),true,"Token scope reconnect disables chat");
  await overlayPage.getByRole("button",{name:"hide panel",exact:true}).focus();
  await overlayPage.evaluate(()=>{window.__holdBridge=false;window.__ports.at(-1).open();});
  await overlayPage.waitForFunction(()=>{const root=document.querySelector("#lumen-root")?.shadowRoot;return !!root?.querySelector(".companion-chat-form input:not(:disabled)");});
  assert.equal(await overlayPage.getByLabel("Chat message",{exact:true}).evaluate(el=>el.getRootNode().activeElement===el),true,"Reconnect focuses enabled chat while focus remains in panel");
  await overlayPage.getByRole("button", {name:"Add audio track",exact:true}).click();
  await overlayPage.getByRole("region", {name:"Listening",exact:true}).waitFor();
  await overlayPage.evaluate(() => window.__updateSettings({"lumen.hiddenSites":{"127.0.0.1":true}}));
  await realOrb.waitFor({state:"hidden"});
  await overlayPage.evaluate(() => window.__updateSettings({"lumen.hiddenSites":{}}));
  await realOrb.waitFor();
  await overlayPage.evaluate(() => window.__updateSettings({"lumen.token":null}));
  await overlayPage.getByText("Click the extension icon to choose a handle, then reload this page.", {exact:true}).waitFor();
  await overlayPage.evaluate(() => window.__updateSettings({"lumen.token":"test-token"}));
  await realOrb.waitFor();
  await overlayPage.waitForFunction(() => (CSS.highlights.get("lumen-marker")?.size ?? 0) > 0);
  assert.deepEqual(overlayErrors, [], "Overlay must survive settings load, hide/show, logout/login without Hook errors");
  await overlayPage.close();
  }
  const page = await browser.newPage({viewport:{width:1440, height:900},deviceScaleFactor:3});
  let audioRequests = 0;
  const wave = Buffer.alloc(44 + 8000 * 2 * 30);
  wave.write("RIFF"); wave.writeUInt32LE(wave.length-8,4); wave.write("WAVEfmt ",8); wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22); wave.writeUInt32LE(8000,24); wave.writeUInt32LE(16000,28); wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34); wave.write("data",36); wave.writeUInt32LE(wave.length-44,40);
  await page.route("https://audio.example.test/**", route => {audioRequests++; return route.fulfill({status:200,contentType:"audio/wav",body:wave});});
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`);
  const panel = page.getByRole("region", {name:"companion", exact:true});
  await panel.waitFor().catch(error => { console.error("Companion fixture errors:", errors); throw error; });
  await page.waitForFunction(()=>window.__active);
  assert.equal(await page.getByRole("button",{name:"find companion",exact:true}).count(),0);
  assert.equal(await page.getByLabel("Chat message",{exact:true}).getAttribute("placeholder"),"you'll show as here");
  assert.equal(await panel.locator(".companion-leave").count(),0);
  assert.match(await panel.locator(".panel-status").textContent(),/reading/);
  const presenceSpacing = await panel.locator(".companion-presence-status").evaluate(el => {
    const glyph = el.querySelector(".companion-presence-glyph");
    const status = el.getBoundingClientRect();
    const dot = glyph.getBoundingClientRect();
    return {marginRight:getComputedStyle(glyph).marginRight, centerOffset:Math.abs((dot.top + dot.height / 2) - (status.top + status.height / 2))};
  });
  assert.equal(presenceSpacing.marginRight,"5px","Presence glyph has a readable gap");
  assert.ok(presenceSpacing.centerOffset<1,"Presence glyph is vertically centered");
  assert.deepEqual(await page.evaluate(()=>window.__sent.at(-1)),{type:"companion_join",visibility:"lurk"});
  await page.getByRole("button",{name:"hide panel",exact:true}).click();
  await page.waitForFunction(()=>!window.__active);
  assert.equal(await page.evaluate(()=>window.__sent.at(-1).type),"companion_leave");
  const entry = page.getByRole("button",{name:"Open companion",exact:true});
  await entry.focus(); await page.keyboard.press("Enter");
  await panel.waitFor();
  assert.equal(await entry.getAttribute("aria-expanded"),"true");
  await entry.focus(); await page.keyboard.press("Space");
  await panel.waitFor({state:"hidden"});
  assert.equal(await entry.getAttribute("aria-expanded"),"false");
  await page.mouse.move(1,1);
  await page.locator("body > p").evaluate(el=>{el.tabIndex=-1;el.focus();});
  const captureEntryCloseup = async name => {
    const box = await entry.boundingBox();
    assert.ok(box, "Entry must have a bounding box for close-up capture");
    await page.screenshot({
      path: join(closeups, name + ".png"),
      scale: "device",
      clip: {
        x: Math.max(0, box.x - 16),
        y: Math.max(0, box.y - 16),
        width: Math.min(192, page.viewportSize().width - Math.max(0, box.x - 16)),
        height: Math.min(80, page.viewportSize().height - Math.max(0, box.y - 16)),
      },
    });
  };
  const entrySize = await entry.evaluate(el => {
    const mark = el.querySelector(".orb-mark");
    const button = el.getBoundingClientRect();
    const svg = mark.getBoundingClientRect();
    return {buttonWidth:button.width,buttonHeight:button.height,svgWidth:svg.width,svgHeight:svg.height};
  });
  assert.deepEqual(entrySize,{buttonWidth:160,buttonHeight:48,svgWidth:120,svgHeight:12});
  assert.deepEqual(await entry.locator("linearGradient stop").evaluateAll(stops=>stops.map(stop=>({offset:stop.getAttribute("offset"),color:stop.getAttribute("stop-color")}))),[
    {offset:"0",color:"black"},{offset:"0.2",color:"white"},{offset:"0.8",color:"white"},{offset:"1",color:"black"},
  ],"Entry tapers over the outer fifths");
  const quietPath = await entry.locator(".orb-wave-base").getAttribute("d");
  assert.match(quietPath,/\bC\b|C\d/,"Quiet entry uses a curved path");
  assert.doesNotMatch(quietPath,/^M\s*0[ ,]6\s*L\s*120[ ,]6$/,"Quiet entry is not a straight line");
  for (const theme of ["classic","paper","linusbio"]) {
    for (const tone of ["light","dark"]) {
      await page.evaluate(({theme,tone})=>{
        document.getElementById("fixture-host").dataset.lumenTheme=theme;
        document.body.style.background=tone==="dark"?"#12191d":"#f8faf8";
        document.body.style.color=tone==="dark"?"#eef3f4":"#161616";
      },{theme,tone});
      await page.waitForFunction(dark=>document.getElementById("fixture-host").shadowRoot.querySelector(".orb").classList.contains("host-dark")===dark,tone==="dark");
      for (const [state,value] of [["quiet",false],["someone-here",true],["connecting",null]]) {
        await page.evaluate(value=>window.__setOccupied(value),value);
        await page.waitForTimeout(2150);
        assert.equal(await entry.locator("path").count(),2);
        assert.equal(await entry.locator(".orb-presence").count(),0);
        const description=await entry.evaluate(el=>el.getRootNode().getElementById(el.getAttribute("aria-describedby")).textContent);
        assert.equal(description,value===null?"connecting":value?"someone here":"quiet");
        const opacity=await entry.locator("svg").evaluate(el=>+getComputedStyle(el).opacity);
        assert.ok(Math.abs(opacity-(value===null?.2:value?.5:.35))<.01);
        if (state==="quiet") {
          assert.equal((await entry.locator(".orb-wave-base").evaluate(el=>el.getAnimations().length)),0,"Quiet entry has no running animation");
          const still=await entry.locator(".orb-wave-base").getAttribute("d");
          await page.waitForTimeout(120);
          assert.equal(await entry.locator(".orb-wave-base").getAttribute("d"),still,"Quiet path stays static");
        }
        await page.screenshot({path:join(artifacts,theme+"-"+tone+"-entry-"+state+".png")});
        if (state!=="connecting") await captureEntryCloseup(theme+"-"+tone+"-entry-"+state);
      }
      await entry.hover();
      await page.waitForTimeout(250);
      assert.equal(await entry.locator(".orb-wave-base").evaluate(el=>getComputedStyle(el).strokeWidth),"1.5px");
      assert.equal(await entry.locator(".orb-tooltip").textContent(),"companion");
      await page.screenshot({path:join(artifacts,theme+"-"+tone+"-entry-hover.png")});
      await captureEntryCloseup(theme+"-"+tone+"-entry-hover");
      await page.mouse.move(1,1);
      await entry.click();
      await panel.waitFor();
      await page.waitForFunction(()=>window.__active && window.__visibility==="lurk");
       await page.waitForFunction(()=>{const joined=document.getElementById("fixture-host").shadowRoot.querySelector(".companion-joined"); return joined && joined.getAnimations().every(animation=>animation.playState==="finished");});
      await page.screenshot({path:join(artifacts,theme+"-"+tone+"-panel-lurking.png")});
      await page.evaluate(()=>{
        const at=Date.now();
        const events=[
          {type:"companion_expression",event:{kind:"sticker",id:"hidden-sticker",userId:"other",handle:"other",at}},
          {type:"companion_chat",id:"group-0",userId:"other",handle:"other",body:"A small hello",at:at+1},
          {type:"companion_emoji",emoji:"x",edge:"left",y:.3,userId:"other",handle:"other"},
          {type:"companion_presence",users:["me","other"]},
          {type:"companion_chat",id:"group-1",userId:"other",handle:"other",body:"Still reading along",at:at+2},
          {type:"companion_listening_state",state:{...window.__music,playing:false,revision:window.__music.revision+1},serverAt:at+3},
          {type:"companion_chat",id:"group-2",userId:"third",handle:"third",body:"Me too",at:at+4},
          {type:"companion_presence",users:["me","other","third"]},
          {type:"companion_chat_history",messages:[{id:"history-0",userId:"third",handle:"third",body:"Backfilled thought",at:at+5},{id:"history-1",userId:"other",handle:"other",body:"Backfilled reply",at:at+6}]},
          {type:"companion_chat",id:"group-3",userId:"other",handle:"other",body:"One more thought",at:at+7},
          {type:"companion_presence",users:["me","other"]},
        ];
        for (const event of events) window.__roomEvent(event);
      });
      await page.waitForFunction(()=>document.getElementById("fixture-host").shadowRoot.querySelectorAll(".companion-chat-body").length===6);
      assert.equal(await panel.locator(".companion-chat-meta").count(),3);
      assert.equal(await panel.locator(".companion-chat-item.grouped").count(),3);
      assert.equal(await panel.locator(".companion-chat-item .companion-sr-only").count(),6,"Every incoming row retains its author for announcements");
      assert.equal(await panel.locator('[role="log"]').getAttribute("aria-live"),"polite");
      assert.deepEqual(await panel.locator('[role="log"] .companion-chat-item').evaluateAll(rows=>rows.map(row=>({author:row.querySelector(".companion-sr-only")?.textContent ?? "",handle:!!row.querySelector(".companion-chat-meta")}))),[{author:"@other: ",handle:true},{author:"@other: ",handle:false},{author:"@third: ",handle:true},{author:"@third: ",handle:false},{author:"@other: ",handle:true},{author:"@other: ",handle:false}],"Handles appear only on the first row of each visible-author run");
      await page.getByLabel("Chat message",{exact:true}).fill("Hello from here");
      await page.getByRole("button",{name:"send",exact:true}).click();
      await page.waitForFunction(()=>window.__visibility==="visible");
      await page.waitForFunction(()=>{const joined=document.getElementById("fixture-host").shadowRoot.querySelector(".companion-joined"); return joined && joined.getAnimations().every(animation=>animation.playState==="finished");});
      assert.equal(await page.getByLabel("Chat message",{exact:true}).getAttribute("placeholder"),"say something");
      assert.equal(await panel.locator(".panel-status").textContent(), "companion here");
      assert.equal(await panel.locator(".companion-chat-message.mine .companion-chat-meta").count(),0);
      assert.equal(await panel.locator(".companion-chat-time").count(),0);
      await page.screenshot({path:join(artifacts,theme+"-"+tone+"-panel-visible-grouped.png")});
      await page.getByRole("button",{name:"hide panel",exact:true}).click();
      assert.equal(await page.evaluate(()=>window.__active),true,"Visible participants stay joined when hidden");
      await entry.click();
      await page.getByRole("button",{name:"leave room",exact:true}).click();
      await page.mouse.move(1,1);
      await page.locator("body > p").focus();
    }
  }
  await page.evaluate(()=>{document.body.style.background="#f8faf8";document.body.style.color="#161616";window.__setOccupied(true);});
  await page.waitForTimeout(2150);
  assert.equal(await entry.locator(".orb-wave-base").evaluate(el=>el.getAnimations().some(animation=>animation.playState==="running")),true,"Occupied wave flows");
  assert.equal(await entry.locator(".orb-wave-base").evaluate(el=>getComputedStyle(el).animationDuration),"7s");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForTimeout(80);
  const reduced=await entry.locator(".orb-wave-base").getAttribute("d");
  await page.waitForTimeout(100);
  assert.equal(await entry.locator(".orb-wave-base").getAttribute("d"),reduced);
  assert.equal(reduced,quietPath,"Reduced motion keeps the static quiet shape");
  assert.equal(await entry.locator(".orb-wave-base").evaluate(el=>el.getAnimations().length),0,"Reduced motion disables flow");
  await page.evaluate(()=>document.dispatchEvent(new Event("scroll")));
  await page.waitForTimeout(250);
  assert.equal(await entry.locator("svg").evaluate(el=>getComputedStyle(el).opacity),"0.15");
  await page.waitForTimeout(700);
  assert.equal(await entry.locator("svg").evaluate(el=>getComputedStyle(el).opacity),"0.5");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await entry.click();
  await page.waitForFunction(()=>window.__active);
  await page.evaluate(()=>window.__reveal());
  const joined = await panel.boundingBox();
  assert.ok(joined.height>=500,"Companion reserves a stable chat-first surface");
  if (captureBefore) {
    console.log("Current entry screenshots: "+artifacts);
  } else {
  await page.getByRole("button", {name:"Open stickers and emoji", exact:true}).click();
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).waitFor();
  assert.equal(await page.getByRole("tab", {name:"lumen", exact:true}).getAttribute("aria-selected"), "true");
  await page.getByRole("tab", {name:"lumen", exact:true}).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("tab", {name:"emoji", exact:true}).getAttribute("aria-selected"), "true");
  await page.keyboard.press("End");
  assert.equal(await page.getByRole("tab", {name:"mine", exact:true}).getAttribute("tabindex"), "0");
  await page.keyboard.press("Home");
  assert.equal(await page.getByRole("tab", {name:"lumen", exact:true}).getAttribute("aria-selected"), "true");
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).evaluate(el => {
    const targets = [...el.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter(node => !node.disabled && node.tabIndex >= 0 && node.getClientRects().length);
    targets.at(-1).focus();
  });
  await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("tab", {name:"lumen", exact:true}).evaluate(el => el.getRootNode().activeElement === el), true, "Toss traps focus");
  assert.ok(Math.abs((await panel.boundingBox()).height - joined.height) < 2, "Opening Toss must not resize the Companion shell");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).waitFor({state:"hidden"});
  assert.equal(await page.getByRole("button", {name:"Open stickers and emoji", exact:true}).evaluate(el => el.getRootNode().activeElement === el), true, "Toss restores trigger focus");
  await page.evaluate(() => window.__reanchor("orphan"));
  const reanchorSheet = page.getByRole("dialog", {name:"Companion extras", exact:true});
  await reanchorSheet.waitFor();
  assert.equal(await reanchorSheet.locator(".reanchor-hint").evaluate(el => el.getRootNode().activeElement === el), true, "Reanchor opens details and focuses guidance");
  await page.locator("body > p").dispatchEvent("pointerdown");
  assert.equal(await reanchorSheet.locator(".reanchor-hint").isVisible(), true, "Host page pointerdown preserves reanchor guidance");
  assert.equal(await reanchorSheet.getByRole("button", {name:"Cancel re-anchor",exact:true}).isVisible(), true, "Host page pointerdown preserves Cancel");
  await page.locator("body > p").evaluate(el => { el.tabIndex = -1; el.focus(); });
  assert.equal(await page.locator("body > p").evaluate(el=>document.activeElement===el),true,"Reanchor permits host page focus during selection");
  await page.keyboard.press("Escape");
  await reanchorSheet.waitFor({state:"hidden"});
  await page.evaluate(() => window.__reanchor(null));
  await page.evaluate(() => window.__setConnected(false));
  await page.waitForFunction(() => document.querySelector("#fixture-host").shadowRoot.querySelector(".panel-status").textContent.includes("connecting"));
  assert.match(await panel.locator(".panel-status").textContent(), /connecting/, "Reconnect replaces the presence word");
  await page.waitForFunction(() => document.querySelector("#fixture-host").shadowRoot.querySelector(".panel-status").textContent.includes("offline"), null, {timeout:7000});
  await page.evaluate(() => window.__setConnected(true));
  const orb = page.getByRole("button", {name:"Open companion",exact:true});
  assert.equal(await orb.locator("svg path").count(), 2);
  for (const occupied of [null, false, true]) {
    await page.evaluate(value => window.__setOccupied(value), occupied);
    await page.waitForFunction(value => {
      const orb = document.getElementById("fixture-host").shadowRoot.querySelector(".orb");
      return orb.classList.contains("connecting") === (value === null) && orb.classList.contains("occupied") === (value === true);
    }, occupied);
    const expectedLabel = occupied === null ? "connecting" : occupied ? "someone here" : "quiet";
    assert.equal(await orb.evaluate(el=>el.getRootNode().getElementById(el.getAttribute("aria-describedby")).textContent),expectedLabel);
    assert.equal(await orb.getAttribute("aria-label"),"Open companion");
  }
  for (const theme of ["classic", "signal", "paper", "linusbio"]) {
    await page.evaluate(theme => document.getElementById("fixture-host").dataset.lumenTheme = theme, theme);
    const skin = await panel.evaluate(el => {
      const css = getComputedStyle(el);
      const probe = document.createElement("div");
      probe.style.backgroundColor = "color-mix(in srgb, var(--lumen-surface-solid) 98%, transparent)";
      probe.style.borderRadius = "var(--lumen-radius-panel)";
      el.getRootNode().append(probe);
      const expected = getComputedStyle(probe);
      const result = {blur:css.backdropFilter, background:css.backgroundColor, expectedBackground:expected.backgroundColor, radius:css.borderRadius, expectedRadius:expected.borderRadius, image:css.backgroundImage};
      probe.remove(); return result;
    });
    assert.equal(skin.background, skin.expectedBackground, theme);
    assert.equal(skin.radius, skin.expectedRadius, theme);
    assert.equal(skin.image, "none", theme);
    assert.ok(skin.blur.includes("blur(20px)"), theme);
    await page.mouse.move(1, 1);
    await page.locator("body > p").focus();
    const contrast = await panel.evaluate(el => {
      const canvas = document.createElement("canvas"); canvas.width=canvas.height=1;
      const ctx = canvas.getContext("2d");
      const rgba = color => {ctx.clearRect(0,0,1,1); ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);};
      const over = (front, back) => front.slice(0,3).map((v,i)=>v*front[3]+back[i]*(1-front[3]));
      const luma = rgb => rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      const surface = over(rgba(getComputedStyle(el).backgroundColor), rgba(getComputedStyle(document.body).backgroundColor));
      const ratio = node => {const a=luma(over(rgba(getComputedStyle(node).color),surface)),b=luma(surface);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
      return {leave:ratio(el.querySelector(".companion-leave")),hide:ratio(el.querySelector('[aria-label="hide panel"]'))};
    });
    assert.ok(contrast.leave >= 3, theme+" leave contrast "+contrast.leave);
    assert.ok(contrast.leave < contrast.hide, theme+" leave must rest below hide "+JSON.stringify(contrast));
    console.log("Companion contrast "+theme+": leave "+contrast.leave.toFixed(2)+":1, hide "+contrast.hide.toFixed(2)+":1");
    assert.equal(await orb.evaluate(el => getComputedStyle(el).color), await panel.evaluate(el => {
      const probe = document.createElement("div"); probe.style.color = "var(--lumen-color-primary)";
      el.getRootNode().append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color;
    }), theme);
    await page.screenshot({animations:"disabled", path:join(artifacts, `${theme}-joined.png`)});
  }
  assert.equal(await panel.locator(".deep-field").count(), 0);
  assert.equal(await panel.locator(".composer").count(), 0);
  const composer = panel.locator(".companion-chat-form");
  assert.equal(await composer.evaluate(el => getComputedStyle(el).position), "static");
  const inputRow = panel.locator(".companion-chat-input-row");
  assert.equal(await inputRow.evaluate(el => { const tools=el.parentElement?.querySelector(".companion-quick-tools"); return !!tools && !!el.compareDocumentPosition(tools) && (el.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; }), true, "Input row is the last control row");
  assert.equal(await panel.locator(".companion-chat-messages").evaluate(el => { const chat=el.parentElement; const tools=el.parentElement?.parentElement?.querySelector(".companion-quick-tools")?.getBoundingClientRect(); const style=getComputedStyle(el); const box=el.getBoundingClientRect(); return style.flexGrow === "1" && !!tools && box.height > 0 && box.top < tools.top; }), true, "Chat log fills the space between header and tools");
  await page.getByRole("button", {name:"Add audio track", exact:true}).click();
  await page.getByRole("dialog", {name:"Listening", exact:true}).waitFor();
  await page.screenshot({animations:"disabled", path:join(artifacts,"linusbio-listening-layer.png")});
  await page.getByRole("button", {name:"Close listening", exact:true}).click();
  const assertLayerMotion = async (locator, label) => {
    await locator.waitFor();
    const data = await locator.evaluate(el => { const style=getComputedStyle(el); return {background:style.backgroundColor, transition:style.transition, animation:style.animation}; });
    const panelBackground = await panel.evaluate(el => getComputedStyle(el.querySelector(".companion-panel-surface")).backgroundColor);
    assert.notEqual(data.background, panelBackground, label+" has a distinct surface");
    assert.ok(data.transition !== "none" || data.animation !== "none", label+" has opening motion");
    await page.emulateMedia({reducedMotion:"reduce"});
    const reduced = await locator.evaluate(el => { const style=getComputedStyle(el); return {transition:style.transition, animation:style.animation, transform:style.transform}; });
    assert.ok(reduced.transition === "none" || reduced.animation === "none" || reduced.transform === "none", label+" respects reduced motion");
    await page.emulateMedia({reducedMotion:"no-preference"});
  };
  await page.getByRole("button", {name:"Open stickers and emoji", exact:true}).click();
  await assertLayerMotion(page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}), "Toss and sticker layer");
  await page.getByRole("button", {name:"Close toss", exact:true}).click();
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByRole("button", {name:"create effect", exact:true}).click();
  const fxRegion = page.getByRole("region", {name:"Effect composer", exact:true});
  await assertLayerMotion(fxRegion, "FX layer");
  const fxButtons = fxRegion.locator(".companion-fx-primitive");
  assert.equal(await fxButtons.evaluateAll(items => items.every(item => item.getAttribute("aria-label") && item.getAttribute("aria-pressed") !== null)), true, "FX icon buttons expose names and pressed state");
  await page.getByRole("button", {name:"back", exact:true}).click();
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await assertLayerMotion(page.getByRole("dialog", {name:"Receiver controls", exact:true}), "Receiver menu");
  await page.getByRole("button", {name:"more details", exact:true}).click();
  await assertLayerMotion(page.getByRole("dialog", {name:"Companion extras", exact:true}), "Details layer");
  await page.getByRole("button", {name:"close", exact:true}).click();
  await page.getByRole("button", {name:"Open stickers and emoji", exact:true}).click();
   await page.getByRole("tab", {name:"emoji", exact:true}).click();
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).waitFor();
  assert.equal(await page.getByRole("tab", {name:"emoji", exact:true}).getAttribute("aria-selected"), "true");
  await page.locator(".companion-toss-popover .companion-emoji-button").first().click();
  assert.equal(await page.evaluate(() => window.__tosses.length), 1);
  await page.getByRole("tab", {name:"mine", exact:true}).click();
  await page.getByRole("button", {name:"Import WebP sticker", exact:true}).waitFor();
  await page.getByRole("tab", {name:"lumen", exact:true}).click();
  await page.getByRole("tab", {name:"lumen", exact:true}).click();
  await page.locator(".companion-toss-popover .companion-emoji-button").first().click();
  await page.locator(".companion-sticker-toss svg").waitFor();
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByRole("button", {name:"create effect", exact:true}).click();
  await page.getByRole("region", {name:"Effect composer", exact:true}).waitFor();
  await page.getByRole("button", {name:"ripple", exact:true}).click();
  await page.getByLabel("Effect duration", {exact:true}).fill("1000");
  await page.getByLabel("Effect caption", {exact:true}).fill("small hello");
  await page.getByRole("button", {name:"preview on page", exact:true}).click();
  await page.locator(".companion-page-fx.fx-ripple").waitFor();
  await page.screenshot({animations:"disabled", path:join(artifacts,"linusbio-fx.png")});
  await page.getByRole("button", {name:"send effect", exact:true}).click();
  await page.getByRole("button", {name:"Replay ripple", exact:true}).waitFor();
  await page.getByRole("button", {name:"Replay ripple", exact:true}).click();
  const oldFxKey = await page.evaluate(() => window.__live.find(x=>x.event.kind==="fx")?.replayId);
  await page.getByRole("button", {name:"Replay ripple", exact:true}).click();
  await page.waitForFunction(old=>window.__live.some(x=>x.event.kind==="fx" && x.replayId!==old), oldFxKey);
  await page.getByRole("button", {name:"remix", exact:true}).click();
  assert.equal(await page.getByLabel("Effect caption", {exact:true}).inputValue(),"small hello");
  await page.getByRole("button", {name:"back", exact:true}).click();
  assert.equal(await page.getByRole("button", {name:"Point at selection", exact:true}).isDisabled(),true);
  await page.evaluate(() => window.__selectText());
  await page.getByRole("button", {name:"Point at selection", exact:true}).click();
  await page.locator(".companion-point-contour").waitFor();
  const initialScroll = await page.evaluate(() => scrollY);
  const incomingPoint = {kind:"point",anchor:{quote:{exact:"Companion stays at the edge of the page."}},id:"incoming-point",userId:"other",handle:"reader",at:Date.now()};
  await page.evaluate(event=>window.__receive({type:"companion_expression",event}),incomingPoint);
  await page.getByRole("button",{name:"Acknowledge point from reader",exact:true}).click();
  await page.waitForFunction(()=>window.__seen['incoming-point']?.includes('me'));
  assert.equal(await page.evaluate(() => scrollY),initialScroll,"Receiving a point must not scroll the page");
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByLabel("effects", {exact:true}).selectOption("off");
  await page.waitForFunction(()=>window.__live.every(item=>item.event.userId==="me"));
  await page.evaluate(event=>window.__receive({type:"companion_expression",event:{...event,id:"filtered-point"}}),incomingPoint);
  assert.equal(await page.evaluate(()=>window.__live.some(item=>item.event.id==='filtered-point')),false);
  await page.getByLabel("effects", {exact:true}).selectOption("stickers");
  await page.evaluate(()=>window.__receive({type:"companion_expression",event:{kind:"fx",fx:{primitive:"bloom",duration:1800,size:96,intensity:45,origin:"margin",caption:""},id:"filtered-fx",userId:"other",handle:"reader",at:Date.now()}}));
  assert.equal(await page.evaluate(()=>window.__live.some(item=>item.event.id==='filtered-fx')),false);
  await page.getByLabel("effects", {exact:true}).selectOption("all");
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByRole("button", {name:"Add audio track", exact:true}).click();
  await page.getByLabel("Audio link", {exact:true}).fill("https://audio.example.test/a.wav");
  await page.getByRole("button", {name:"add", exact:true}).click();
  await page.evaluate(() => window.__receive({type:"companion_listening_state",state:{...window.__music,playing:true,updatedAt:Date.now(),revision:window.__music.revision+1},serverAt:Date.now()}));
  await page.waitForFunction(()=>window.__music.playing);
  assert.equal(audioRequests,0,"Shared playback must not load audio before local opt-in");
  await page.getByRole("button", {name:"start listening", exact:true}).click();
  await page.waitForFunction(()=>window.__audio.enabled);
  await page.waitForFunction(()=>window.__audio.position > 0);
  assert.ok(audioRequests>0,"Local opt-in must load the audio source");
  await page.getByRole("button", {name:"Close listening", exact:true}).click();
  const listeningIndicator = panel.locator(".companion-listening-indicator");
  assert.equal(await listeningIndicator.locator(".companion-waveform").count(),1,"Waveform remains visible while audio plays");
  const commandsBeforeMute = await page.evaluate(() => window.__sent.filter(item => item.type === "companion_listening").length);
  await listeningIndicator.click();
  await page.waitForFunction(()=>!window.__audio.enabled);
  assert.equal(await page.evaluate(() => window.__sent.filter(item => item.type === "companion_listening").length),commandsBeforeMute,"Local mute sends no listening command");
  await page.screenshot({animations:"disabled",path:join(artifacts,"linusbio-waveform-muted.png")});
  await listeningIndicator.click();
  await page.waitForFunction(()=>window.__audio.enabled);
  await page.getByRole("button", {name:"Add audio track", exact:true}).click();
  await page.getByRole("dialog", {name:"Listening", exact:true}).waitFor();
  await page.getByLabel("Listening volume", {exact:true}).fill("0.2");
  await page.waitForFunction(()=>window.__audio.volume===.2);
  await orb.click();
  assert.equal(await page.getByLabel("Audio link", {exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>window.__audio.enabled),true,"Closing Companion must not stop audio");
  await orb.click();
  await page.getByRole("button", {name:"Add audio track", exact:true}).click();
  await page.getByRole("button", {name:"pause for everyone", exact:true}).click();
  await page.evaluate(() => window.__receive({type:"companion_listening_state",state:{...window.__music,playing:false,updatedAt:Date.now(),revision:window.__music.revision+1},serverAt:Date.now()}));
  await page.waitForFunction(()=>!window.__music.playing);
  await page.getByRole("button", {name:"stop listening", exact:true}).click();
  await page.getByRole("button", {name:"Close listening", exact:true}).click();
  await page.waitForFunction(()=>!window.__audio.enabled);
  await page.screenshot({animations:"disabled",path:join(artifacts,"linusbio-listening.png")});
  await panel.locator(".companion-chat.expanded").waitFor({state:"visible"});
  await page.getByLabel("Chat message", {exact:true}).fill("A chat message");
  await page.getByRole("button", {name:"send", exact:true}).click();
  await panel.locator(".companion-chat-message.mine").getByText("A chat message").waitFor();
  await page.getByRole("textbox", {name:"Chat message", exact:true}).fill("A panel message");
  await page.getByRole("button", {name:"send", exact:true}).click();
  await panel.locator(".companion-chat-message.mine").getByText("A panel message").waitFor();
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByLabel("effects", {exact:true}).waitFor();
  assert.equal(await panel.locator(".receiver-menu").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(251, 252, 252)");
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByRole("button", {name:"Receiver controls", exact:true}).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.getByRole("button", {name:"Receiver controls", exact:true}).evaluate(el => getComputedStyle(el).outlineStyle), "solid");
  await page.screenshot({animations:"disabled", path:join(artifacts, "linusbio-chat.png")});
  for (const viewport of [{width:390,height:844}, {width:320,height:480}, {width:640,height:240}]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const box = await panel.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width);
    assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, JSON.stringify({viewport,box}));
    const scroll = panel.locator(".companion-panel-surface");
    await scroll.evaluate(el => el.scrollTop = el.scrollHeight);
    assert.equal(await composer.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await page.getByRole("textbox", {name:"Chat message", exact:true}).fill("Mobile message");
    await page.getByRole("button", {name:"send", exact:true}).click();
    await page.screenshot({animations:"disabled", path:join(artifacts, `linusbio-${viewport.width}.png`)});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await panel.locator(".companion-chat").evaluate(el => getComputedStyle(el).transitionDuration), "0s");
  await page.getByRole("button", {name:"leave room", exact:true}).click();
  await orb.click();
  await page.waitForFunction(() => window.__active);
  await page.evaluate(()=>window.__reveal());
  assert.equal(await panel.locator(".companion-gesture-history").count(),0,"Empty gestures render no history divider");
  assert.equal(await panel.locator('.companion-joined > .panel-section').first().evaluate(el=>getComputedStyle(el).borderTopColor),"rgba(0, 0, 0, 0)","Chat does not duplicate the header divider");
  assert.ok(!/^\s*[^a-zA-Z0-9]/.test(await panel.locator(".panel-status .quiet").textContent() ?? ""), "Standalone status has no leading separator");
  await page.evaluate(()=>window.__holdEcho=true);
  await page.getByLabel("Chat message",{exact:true}).fill("stable pending row");
  await page.getByRole("button",{name:"send",exact:true}).click();
  await panel.getByText("stable pending row",{exact:true}).evaluate(el=>window.__pendingNode=el.parentElement.parentElement);
  await page.evaluate(()=>{window.__roomEvent({...window.__pendingPayload,id:"stable-server",userId:"me",handle:"me",at:Date.now()});window.__holdEcho=false;});
  assert.equal(await panel.getByText("stable pending row",{exact:true}).evaluate(el=>el.parentElement.parentElement===window.__pendingNode),true,"Pending confirmation preserves the React row");
  await page.evaluate(()=>{const now=Date.now();window.__roomEvent({type:"companion_chat_history",messages:[{id:"middle-history",userId:"other",handle:"reader",body:"middle history",at:now+100}]});window.__roomEvent({type:"companion_chat",id:"later-live",userId:"other",handle:"reader",body:"later live",at:now+200});});
  await panel.getByText("later live",{exact:true}).waitFor();
  assert.deepEqual(await panel.locator(".companion-chat-body").allTextContents(),["stable pending row","middle history","later live"],"History and live rows share chronological order");
  assert.equal(await panel.getByRole("log",{name:"Chat messages",exact:true}).getAttribute("aria-live"),"polite","Backfill shares the chat log without a live history group");
  await page.evaluate(()=>{window.__throwToss();window.__throwExpression();});
  assert.equal(await page.evaluate(()=>window.__emojiBursts.length),0,"Throwing send leaves no optimistic burst");
  await page.evaluate(()=>{window.__toss("x");window.__roomClose();});
  await page.waitForFunction(()=>window.__emojiBursts.length===1);
  assert.equal(await page.evaluate(()=>window.__emojiBursts.length),1,"Bridge close lets own burst finish");
  for (const mode of ["quiet","thinking"]) {
    await page.evaluate(mode=>window.__setReadingMode(mode),mode);
    await page.evaluate(()=>window.__roomEvent({type:"companion_emoji",emoji:"x",edge:"left",y:.5,userId:"other",handle:"reader"}));
    assert.equal(await panel.locator('[role="status"]').textContent(),"",mode+" suppresses received toss announcements");
  }
  await page.evaluate(()=>window.__setReadingMode("full"));
  await page.evaluate(()=>window.__roomEvent({type:"companion_emoji",emoji:"x",edge:"left",y:.5,userId:"other",handle:"reader"}));
  await panel.getByText("@reader tossed x",{exact:true}).waitFor({state:"attached"});
  assert.match(await panel.locator('[role="status"]').textContent(),/reader tossed x/,"Full mode announces received tosses");
  assert.equal(await panel.evaluate(el => el.getAnimations({subtree:true}).length), 0);
  await page.evaluate(() => window.__setConnected(false));
  await page.waitForFunction(() => document.getElementById("fixture-host").shadowRoot.querySelector(".companion-chat-form button[type=submit]")?.disabled);
  assert.equal(await page.getByRole("button", {name:"send", exact:true}).isDisabled(), true);
  assert.equal(await panel.locator(".sticker-shelf").count(), 0);
  await page.getByRole("button", {name:"leave room", exact:true}).click();
  assert.equal(await orb.getAttribute("aria-expanded"), "false");
  await orb.click();
  assert.equal(await orb.getAttribute("aria-expanded"), "true");
  await page.getByRole("button", {name:"hide panel", exact:true}).click();
  assert.equal(await page.evaluate(() => window.__closed), true);
  assert.equal(await orb.evaluate(el=>el.getRootNode().activeElement===el),true,"Hide restores Orb focus");
  await page.evaluate(()=>{window.__setConnected(true);window.__setExpanded(true);});
  await panel.waitFor();
  await page.evaluate(()=>window.__setActive(true));
  await page.getByLabel("Chat message",{exact:true}).waitFor();
  await page.evaluate(()=>window.__setConnected(false));
  await page.waitForFunction(()=>document.getElementById("fixture-host").shadowRoot.querySelector('.companion-chat-form input')?.disabled);
  await page.locator("body > p").evaluate(el=>{el.tabIndex=-1;el.focus();});
  await page.evaluate(()=>window.__setConnected(true));
  await page.waitForFunction(()=>!document.getElementById("fixture-host").shadowRoot.querySelector('.companion-chat-form input')?.disabled);
  assert.equal(await page.locator("body > p").evaluate(el=>document.activeElement===el),true,"Reconnect does not steal host page focus");
  await page.locator("body > p").evaluate(el=>{el.tabIndex=-1;el.focus();});
  await page.evaluate(()=>window.__setExpanded(false));
  assert.equal(await page.locator("body > p").evaluate(el=>document.activeElement===el),true,"Programmatic close preserves host page focus");
  await page.evaluate(()=>window.__setExpanded(true));
  await page.getByRole("button",{name:"hide panel",exact:true}).focus();
  await page.evaluate(()=>window.__setExpanded(false));
  assert.equal(await orb.evaluate(el=>el.getRootNode().activeElement===el),true,"Programmatic close restores focus when it was inside the panel");
  await page.addInitScript(()=>window.__delayPreferences=true);
  await page.reload();
  await page.waitForFunction(()=>typeof window.__releasePreferences==="function");
  await page.getByRole("button",{name:"Receiver controls",exact:true}).click();
  await page.getByLabel("effects",{exact:true}).selectOption("off");
  await page.evaluate(()=>window.__releasePreferences());
  await page.waitForTimeout(50);
  assert.equal(await page.getByLabel("effects",{exact:true}).inputValue(),"off","Initial storage snapshot cannot overwrite an early toggle");
  await page.evaluate(()=>chrome.storage.local.set({"lumen.companion.effectsPolicy":"stickers"}));
  await page.waitForFunction(()=>document.getElementById("fixture-host").shadowRoot.querySelector("#companion-effects-policy")?.value==="stickers");
  assert.deepEqual(errors, []);
  console.log(`Companion surface acceptance passed. Screenshots: ${artifacts}`);
  }
  }
} finally {
  await browser?.close();
  await server?.close();
  assert.equal(dirname(fixture), extension, "Fixture cleanup must stay inside the extension workspace");
  rmSync(fixture, {recursive:true, force:true});
}



