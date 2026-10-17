// Isolated Companion acceptance: no extension profile, WebSocket, or real messages.
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "apps/extension");
const fixture = mkdtempSync(join(extension, ".tmp-companion-qa-"));
const artifacts = mkdtempSync(join(tmpdir(), "lumen-companion-qa-"));
let server, browser;
try {
  writeFileSync(join(fixture, "index.html"), '<!doctype html><html><body style="margin:40px;background:#f8faf8;font-family:Arial"><h1>A page to read</h1><p>Companion stays at the edge of the page.</p><script type="module" src="main.tsx"></script></body></html>');
  writeFileSync(join(fixture, "main.tsx"), `
import React, { useState } from "react";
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
let music = {...EMPTY_LISTENING,queue:[]};
function App() {
  const [active, setActive] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [occupied, setOccupied] = useState<boolean | null>(true);
  window.__setOccupied = setOccupied;
  window.__setActive = setActive;
  const [connected, setConnected] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [messages, setMessages] = useState([{id:"first", userId:"other", handle:"reader", body:"A small hello", at:0}]);
  window.__setConnected = setConnected;
  const expressions = useCompanionExpressions(active);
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
    music={...music,revision:music.revision+1};
    expressions.handleEvent({type:"companion_listening_state",state:music,serverAt:Date.now()});
  };
  const onListening = command => window.__delayListening ? setTimeout(() => applyListening(command), 250) : applyListening(command);
  const audio = useCompanionAudio(expressions.listening,active,connected,expressions.serverOffset,onListening);
  window.__audio = audio;
  const onLocate = event => { const range=restoreAnchor(event.anchor); range?.startContainer.parentElement?.scrollIntoView(); expressions.replay(event); };
  const onSeen = id => expressions.handleEvent({type:"companion_point_seen",pointId:id,userId:"me",handle:"me"});
  const controls = {selection,policy:expressions.policy,setPolicy:expressions.setPolicy,muted:expressions.muted,toggleMute:expressions.toggleMute,history:expressions.history,seen:expressions.seen,
    onExpression:expression=>expressions.handleEvent({type:"companion_expression",event:{...expression,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()}}),
    onReplay:expressions.replay,onLocate,onSeen,
    onPreview:fx=>expressions.replay({kind:"fx",fx,id:crypto.randomUUID(),userId:"me",handle:"me",at:Date.now()}),
    listening:expressions.listening,listeningError:expressions.listeningError,onListening,audio};
  return <><Orb occupied={occupied} expanded={expanded} onToggle={() => setExpanded(value => !value)} />{expanded && <CompanionPanel controls={controls} active={active} connected={connected} count={2}
    emojiChoices={Array.from({length:6}, (_, i) => String.fromCodePoint(0x1f331+i))}
    chatOpen={chatOpen} messages={messages} currentUserId="me"
    onClose={() => {window.__closed = true;}} onJoin={() => setActive(true)} onLeave={() => setActive(false)}
    onToss={emoji => window.__tosses.push(emoji)} onToggleChat={() => setChatOpen(open => !open)}
    onSend={body => setMessages(items => [...items, {id:String(items.length), userId:"me", handle:"me", body, at:0}])} />}{active && <CompanionExpressionLayer live={expressions.live} onLocate={onLocate} onSeen={onSeen}/>}</>;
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
const event = () => ({ addListener(){}, removeListener(){} });
window.__updateSettings = changes => { const payload={}; for(const [key,value] of Object.entries(changes)) { payload[key]={newValue:value,oldValue:storage[key]}; storage[key]=value; } listeners.forEach(fn=>fn(payload,"local")); };
window.chrome = {
 storage: {local: {
   async get(){ await new Promise(resolve=>setTimeout(resolve,30)); return {...storage}; },
   async set(changes){window.__updateSettings(changes);}, async remove(keys){window.__updateSettings(Object.fromEntries(keys.map(key=>[key,undefined])));}
 }, onChanged:{addListener(fn){listeners.add(fn);},removeListener(fn){listeners.delete(fn);}}},
 runtime: {
   async sendMessage(message) {
     if(message.namespace==="lumen.api" && message.action==="fetchLensesForRoom") return {ok:true,value:[{id:"fixture-lens",roomId:message.roomId,url:location.href,authorId:"me",anonymous:false,type:"quick",tags:[],body:"A small note",refs:[],anchor:{quote:{exact:"Companion stays at the edge of the page."}},createdAt:Date.now(),reactions:{}}]};
     if(message.namespace==="lumen.shelf") return {ok:true,value:{version:1,items:[]}};
     return {ok:true,value:null};
   },
   connect(){const handlers=[];const port={onMessage:{addListener(fn){handlers.push(fn);}},onDisconnect:event(),disconnect(){},postMessage(message){ if(message.type==="connect") queueMicrotask(()=>handlers.forEach(fn=>fn({namespace:"lumen.ws",type:"open"}))); }};return port;}
 }
};
void bootContentRuntime(props=><Overlay {...props}/>);
`);
  server = await createServer({configFile:false, root:extension, plugins:[react()], server:{host:"127.0.0.1", port:0}});
  await server.listen();
  browser = await chromium.launch({headless:true, args:process.argv.includes("--audio-only") ? ["--autoplay-policy=user-gesture-required"] : []});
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
    await page.getByRole("button", {name:"find companion",exact:true}).click();
    const panel = page.getByRole("region",{name:"Companion",exact:true});
    const tools = panel.locator(".companion-quick-tools");
    assert.deepEqual(await tools.locator("button").evaluateAll(items=>items.map(x=>x.textContent.trim())), ["sticker","fx","point","add track", ""]);
    assert.equal(await panel.locator(".listening-card").count(), 0, "Listening details stay hidden until audio is opened");
    await page.waitForTimeout(450);
    const before = await panel.boundingBox();
    await page.getByRole("button",{name:"add track",exact:true}).click();
    await page.waitForTimeout(350);
    assert.ok(Math.abs((await panel.boundingBox()).height-before.height)<1,"Opening audio must not resize Companion");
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
    await page.getByRole("button",{name:"close",exact:true}).click();
    for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:480}]) {
      await page.setViewportSize(viewport);
      const indicator = tools.locator(".companion-listening-indicator");
      await indicator.scrollIntoViewIfNeeded();
      assert.equal(await indicator.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight),true,"Indicator content must fit");
      assert.equal(await indicator.locator(".companion-waveform i").count(),5);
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
    await page.getByRole("button",{name:"leave",exact:true}).click();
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
  const realOrb = overlayPage.getByRole("button", {name:/^lumen:/});
  await realOrb.waitFor();
  await overlayPage.waitForFunction(() => (CSS.highlights.get("lumen-marker")?.size ?? 0) > 0);
  await realOrb.click();
  await overlayPage.getByRole("button", {name:"find companion",exact:true}).waitFor();
  await overlayPage.getByRole("button", {name:"find companion",exact:true}).click();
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
  const page = await browser.newPage({viewport:{width:1440, height:900}});
  let audioRequests = 0;
  const wave = Buffer.alloc(44 + 8000 * 2 * 30);
  wave.write("RIFF"); wave.writeUInt32LE(wave.length-8,4); wave.write("WAVEfmt ",8); wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22); wave.writeUInt32LE(8000,24); wave.writeUInt32LE(16000,28); wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34); wave.write("data",36); wave.writeUInt32LE(wave.length-44,40);
  await page.route("https://audio.example.test/**", route => {audioRequests++; return route.fulfill({status:200,contentType:"audio/wav",body:wave});});
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`);
  const panel = page.getByRole("region", {name:"Companion", exact:true});
  await panel.waitFor();
  await page.screenshot({animations:"disabled", path:join(artifacts, "linusbio-unjoined.png")});
  assert.equal(await page.getByRole("button", {name:"find companion", exact:true}).count(), 1);
  const initial = await panel.boundingBox();
  const samples = await panel.evaluate(async el => {
    const samples = [];
    el.querySelector(".join-primary").click();
    const start = performance.now();
    while (performance.now() - start < 450) {
      await new Promise(requestAnimationFrame);
      const box = el.getBoundingClientRect();
      const resizing = el.getAnimations().some(animation =>
        animation.effect.getKeyframes().some(frame => "height" in frame));
      samples.push({height:box.height, bottom:box.bottom, resizing});
    }
    return samples;
  });
  const joined = await panel.boundingBox();
  assert.ok(joined.height >= 500, "Joined Companion should reserve a stable chat-first surface");
  assert.ok(Math.abs(joined.height - initial.height) < 2, "Joining must not resize the Companion shell");
  assert.ok(samples.every(sample => !sample.resizing), "Joining must not animate the shell height");
  assert.equal(await page.getByRole("button", {name:"find companion", exact:true}).count(), 0);
  await page.getByRole("button", {name:"Open stickers", exact:true}).click();
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).waitFor();
  assert.equal(await page.getByRole("tab", {name:"lumen", exact:true}).getAttribute("aria-selected"), "true");
  assert.ok(Math.abs((await panel.boundingBox()).height - joined.height) < 2, "Opening Toss must not resize the Companion shell");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", {name:"Toss stickers and emoji", exact:true}).waitFor({state:"hidden"});
  const orb = page.getByRole("button", {name:/^lumen:/});
  assert.equal(await orb.locator("svg rect").count(), 2);
  for (const occupied of [null, false, true]) {
    await page.evaluate(value => window.__setOccupied(value), occupied);
    await page.waitForFunction(value => {
      const orb = document.getElementById("fixture-host").shadowRoot.querySelector(".orb");
      return orb.classList.contains("connecting") === (value === null) && orb.classList.contains("occupied") === (value === true);
    }, occupied);
    const expectedLabel = occupied === null ? "Connecting" : occupied ? "Someone is here" : "No one here yet";
    assert.ok((await orb.getAttribute("aria-label")).includes(expectedLabel));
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
  await page.getByRole("button", {name:"Open emoji toss", exact:true}).click();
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
  await page.getByRole("button", {name:"Create effect", exact:true}).click();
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
  await page.waitForFunction(()=>window.__live.length===0);
  await page.evaluate(event=>window.__receive({type:"companion_expression",event:{...event,id:"filtered-point"}}),incomingPoint);
  assert.equal(await page.locator('.companion-point-contour').count(),0);
  await page.getByLabel("effects", {exact:true}).selectOption("stickers");
  await page.evaluate(()=>window.__receive({type:"companion_expression",event:{kind:"fx",fx:{primitive:"bloom",duration:1800,size:96,intensity:45,origin:"margin",caption:""},id:"filtered-fx",userId:"other",handle:"reader",at:Date.now()}}));
  assert.equal(await page.locator('.companion-page-fx').count(),0);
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
  await page.waitForFunction(()=>!window.__audio.enabled);
  await page.screenshot({animations:"disabled",path:join(artifacts,"linusbio-listening.png")});
  await panel.locator(".companion-chat.expanded").waitFor({state:"visible"});
  await page.getByLabel("Chat message", {exact:true}).fill("A chat message");
  await page.getByRole("button", {name:"Send message", exact:true}).click();
  await panel.locator(".companion-chat-message.mine").getByText("A chat message").waitFor();
  await page.getByRole("textbox", {name:"Chat message", exact:true}).fill("A panel message");
  await page.getByRole("button", {name:"Send message", exact:true}).click();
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
    await page.getByRole("button", {name:"Send message", exact:true}).click();
    await page.screenshot({animations:"disabled", path:join(artifacts, `linusbio-${viewport.width}.png`)});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await panel.locator(".companion-chat").evaluate(el => getComputedStyle(el).transitionDuration), "0s");
  await page.getByRole("button", {name:"leave", exact:true}).click();
  assert.equal(await page.getByRole("button", {name:"find companion", exact:true}).count(), 1);
  await page.getByRole("button", {name:"find companion", exact:true}).click();
  await page.waitForFunction(() => !!document.getElementById("fixture-host").shadowRoot.querySelector(".companion-joined"));
  assert.equal(await panel.evaluate(el => el.getAnimations({subtree:true}).length), 0);
  await page.evaluate(() => window.__setConnected(false));
  await page.waitForFunction(() => document.getElementById("fixture-host").shadowRoot.querySelector(".companion-chat-form button[type=submit]")?.disabled);
  assert.equal(await page.getByRole("button", {name:"Send message", exact:true}).isDisabled(), true);
  assert.equal(await panel.locator(".sticker-shelf").count(), 0);
  await page.getByRole("button", {name:"leave", exact:true}).click();
  assert.equal(await page.getByRole("button", {name:"find companion", exact:true}).last().isDisabled(), true);
  await orb.click();
  assert.equal(await orb.getAttribute("aria-expanded"), "false");
  await orb.click();
  assert.equal(await orb.getAttribute("aria-expanded"), "true");
  await page.getByRole("button", {name:"Receiver controls", exact:true}).click();
  await page.getByRole("button", {name:"close panel", exact:true}).click();
  assert.equal(await page.evaluate(() => window.__closed), true);
  assert.deepEqual(errors, []);
  console.log(`Companion surface acceptance passed. Screenshots: ${artifacts}`);
  }
} finally {
  await browser?.close();
  await server?.close();
  assert.equal(dirname(fixture), extension, "Fixture cleanup must stay inside the extension workspace");
  rmSync(fixture, {recursive:true, force:true});
}



