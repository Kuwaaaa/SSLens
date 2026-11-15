// Isolated MV3 acceptance: real worker, offscreen WebRTC, hooks and server room routing.
// The fixture bypasses authentication only; it never connects to production.
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const forceRelay=process.argv.includes("--turn");
const expectTurnFailure=process.argv.includes("--expect-turn-failure");
if(expectTurnFailure&&!forceRelay) throw new Error("--expect-turn-failure requires --turn.");
if(forceRelay && (!process.env.LUMEN_TEST_TURN_URLS?.trim() || !process.env.LUMEN_TEST_TURN_SECRET)) {
  throw new Error("--turn requires LUMEN_TEST_TURN_URLS and LUMEN_TEST_TURN_SECRET for a dedicated test relay.");
}
const extension=join(root,"apps/extension");
const scratch=mkdtempSync(join(extension,".tmp-peer-qa-"));
const { chromium }=await import(process.env.LUMEN_PLAYWRIGHT_MODULE ? pathToFileURL(resolve(process.env.LUMEN_PLAYWRIGHT_MODULE)).href : "../tools/art-director/node_modules/playwright/index.mjs");
let server, context;
try {
  writeFileSync(join(scratch,"server.ts"),`
import {writeFileSync} from "node:fs";
const pair=await crypto.subtle.generateKey({name:"Ed25519"},true,["sign","verify"]);
const keys=${JSON.stringify(join(scratch,"keys.json"))};
writeFileSync(keys,JSON.stringify({privateJwk:await crypto.subtle.exportKey("jwk",pair.privateKey),publicJwk:await crypto.subtle.exportKey("jwk",pair.publicKey)}));
process.env.LUMEN_DB=":memory:";process.env.LUMEN_KEYS=keys;
const {websocket,setServerRef}=await import("../../server/src/ws.ts");
let signals=0,bytes=0,joins=0,blocked=false;const sockets=new Set();
const api=Bun.serve({port:Number(process.env.LUMEN_FIXTURE_PORT)||0,hostname:"127.0.0.1",fetch(req,server){
 if(new URL(req.url).pathname==="/stats")return Response.json({signals,bytes,joins});
 if(new URL(req.url).pathname==="/drop"){blocked=true;for(const ws of sockets)ws.close(1012,"fixture interruption");return new Response("blocked");}
 if(new URL(req.url).pathname==="/resume"){blocked=false;return new Response("resumed");}
 if(blocked)return new Response("fixture offline",{status:503});
 if(server.upgrade(req,{headers:{"Sec-WebSocket-Protocol":"lumen.v1"},data:{user:{sub:"test-"+(++joins),iat:1,exp:9999999999},roomId:null,companionRoomId:null}}))return;
 return new Response("fixture");
},websocket:{...websocket,open(ws){sockets.add(ws);websocket.open(ws);},close(ws,code,reason){sockets.delete(ws);websocket.close(ws,code,reason);},message(ws,msg){const parsed=JSON.parse(String(msg));if(parsed.type==="peer_signal"){signals++;if(parsed.signal.data)bytes++;}websocket.message(ws,msg);}}});
setServerRef(api);console.log("PORT:"+api.port);
`);
  server=spawn("bun",[join(scratch,"server.ts")],{cwd:root,env:{...process.env,LUMEN_STUN_URLS:"",LUMEN_TURN_URLS:forceRelay?process.env.LUMEN_TEST_TURN_URLS:"",LUMEN_TURN_SECRET:forceRelay?process.env.LUMEN_TEST_TURN_SECRET:""},stdio:["ignore","pipe","inherit"]});
  const apiBase=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("Fixture server did not start")),15000);
    createInterface({input:server.stdout}).on("line",line=>{if(line.startsWith("PORT:")){clearTimeout(timer);resolve("http://127.0.0.1:"+line.slice(5));}});
    server.on("exit",code=>{clearTimeout(timer);reject(new Error("Fixture server exited "+code));});
  });
  writeFileSync(join(scratch,"index.html"),'<!doctype html><html><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>');
  writeFileSync(join(scratch,"main.tsx"),`
import React,{useState,useRef,useCallback} from "react";
import {createRoot} from "react-dom/client";
import {EMPTY_LISTENING} from "@lumen/schema";
import {useWsBridge} from "../src/content/ws/useWsBridge";
import {usePeerAudio} from "../src/content/companion/usePeerAudio";
import {useCompanionAudio} from "../src/content/companion/useCompanionAudio";
import {CompanionListening} from "../src/content/components/CompanionListening";
import {LocaleProvider} from "../src/shared/i18n";
import css from "../src/styles.css?inline";
const host=document.getElementById("root");
host.dataset.lumenTheme="linusbio";host.dataset.lumenMode="full";
const shadow=host.attachShadow({mode:"open"});
const style=document.createElement("style");style.textContent=css;shadow.append(style);
const mount=document.createElement("div");shadow.append(mount);
function App(){
 const [state,setState]=useState(EMPTY_LISTENING),[active,setActive]=useState(true),[open,setOpen]=useState(true);
 const offset=useRef(0);
 const bridge=useWsBridge({token:"fixture",roomId:"a".repeat(64),disabled:!active,onOpen:send=>send({type:"companion_join",visibility:"lurk"}),onMessage:event=>{if(event.type==="companion_listening_state")setState(event.state);}});
 const publish=useCallback(command=>bridge.send({type:"companion_listening",command}),[bridge.send]);
 const peer=usePeerAudio(state,active,bridge.connected,bridge,publish);
 const audio=useCompanionAudio(state,active,bridge.connected,offset,publish,peer.source,peer.requestCurrent,peer.cancel,peer.retainSource);
 window.qa={state,peer,audio,bridge,leave(){bridge.send({type:"companion_leave"});setActive(false);}};
 return <section className="info-panel companion-panel companion-open"><div className="companion-panel-surface"><div className="companion-panel-view"><button onClick={()=>setOpen(!open)}>Toggle panel</button><button onClick={()=>window.qa.leave()}>Leave</button><output id="connected">{String(bridge.connected)}</output>{open&&<CompanionListening controls={{listening:state,listeningError:"",onListening:publish,audio,peerAudio:peer}} connected={bridge.connected}/>}</div></div></section>;
}
createRoot(mount).render(<LocaleProvider><App/></LocaleProvider>);
`);
  const lifecycleProbe="chrome.runtime.onMessage.addListener((message,sender,respond)=>{\n if(sender.id!==chrome.runtime.id||sender.tab||message?.namespace!==\"lumen.peer.lifecycle.qa\")return false;\n if(message.advance){globalThis.__qaLeaseNow=Date.now()+message.advance;host.prune();}\n respond({endpoints:[...host.entries.keys()]});return false;\n});";
  writeFileSync(join(scratch,"vite.config.ts"),`
import original from "../vite.config";
import {resolve} from "node:path";
export default async function(env){
 const config=await original(env);
 config.build.rollupOptions.input.qa=resolve(${JSON.stringify(scratch)},"index.html");
 config.plugins.push({name:"isolated-peer-probe",enforce:"pre",transform(code,id){
  const path=id.replaceAll(String.fromCharCode(92),"/");
  if(path.endsWith("/src/content/companion/audio-cache.ts"))
   return code.replace("private now = () => Date.now()", "private now = () => globalThis.__qaCacheNow ?? Date.now()");
  if(path.endsWith("/src/peer/runtime-host.ts"))
   return code.replace("private now = () => Date.now()", "private now = () => globalThis.__qaLeaseNow ?? Date.now()");
  if(path.endsWith("/src/peer/offscreen.ts"))
   return 'import { installPeerProbe } from '+JSON.stringify(${JSON.stringify(join(root,"scripts/peer-browser-probe.ts").replaceAll("\\","/"))})+'; installPeerProbe(${forceRelay});\\n'+code+${JSON.stringify(lifecycleProbe)};
 }});
 return config;
}
`);
  const dist=join(scratch,"dist");
  const build=spawnSync("bun",["x","vite","build","--mode","development","--config",join(scratch,"vite.config.ts"),"--outDir",dist],{cwd:extension,env:{...process.env,VITE_LUMEN_API_BASE:apiBase},encoding:"utf8"});
  if(build.status!==0)throw new Error(build.stderr||build.stdout);
  if(forceRelay) {
    for(const entry of readdirSync(dist,{recursive:true,withFileTypes:true})) {
      if(entry.isFile()) assert(!readFileSync(join(entry.parentPath,entry.name)).includes(Buffer.from(process.env.LUMEN_TEST_TURN_SECRET)),"TURN shared secret must not enter the extension build");
    }
  }
  console.log("Built isolated MV3 test extension");
  context=await chromium.launchPersistentContext(join(scratch,"profile"),{headless:true,channel:"chromium",ignoreDefaultArgs:["--disable-extensions"],...(process.env.LUMEN_CHROMIUM_EXECUTABLE?{executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE}:{}),args:[`--disable-extensions-except=${dist}`,`--load-extension=${dist}`,"--autoplay-policy=user-gesture-required"]});
  context.setDefaultTimeout(20000);
  let worker=context.serviceWorkers()[0]||await context.waitForEvent("serviceworker");
  const id=new URL(worker.url()).host;
  await worker.evaluate(()=>chrome.storage.local.set({"lumen.locale":"en"}));
  const url=`chrome-extension://${id}/${scratch.split(/[\\/]/).pop()}/index.html`;
  async function reader(){const page=await context.newPage();page.on("pageerror",err=>console.error("PAGE",err));await page.goto(url);await page.waitForFunction(()=>window.qa?.bridge.connected);await page.waitForFunction(async()=>{try{return !!(await window.qa.bridge.requestPeer({action:"session"})).id;}catch{return false;}});return page;}
  const sender=await reader(), listener=await reader();
  if(process.env.LUMEN_PEER_SCREENSHOT){
    const screenshot=resolve(process.env.LUMEN_PEER_SCREENSHOT);
    mkdirSync(dirname(screenshot),{recursive:true});
    await sender.screenshot({path:screenshot});
  }
  const formBounds=await sender.locator(".companion-peer-file").evaluate(form=>{
    const panel=form.closest(".companion-panel").getBoundingClientRect();
    return [...form.querySelectorAll("input,button")].every(el=>{const box=el.getBoundingClientRect();return box.width>0&&box.left>=panel.left&&box.right<=panel.right;});
  });
  assert(formBounds,"file form controls fit the themed Companion panel");
  // 60 seconds of a quiet sine tone, long enough to observe timeline continuation.
  const samples=8000*60, wav=Buffer.alloc(44+samples*2);
  wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i*2*Math.PI*220/8000)*500),44+i*2);
  await sender.locator('.companion-peer-file input[type="text"]').fill("An anonymous tape");
  await sender.locator('input[type="file"]').setInputFiles({name:"private-original-filename.wav",mimeType:"audio/wav",buffer:wav});
  await sender.locator('.companion-peer-file button[type="submit"]').click();
  await listener.waitForFunction(()=>window.qa.state.current?.peer);
  const track=await listener.evaluate(()=>window.qa.state.current);
  assert.equal(track.handle,"");assert.equal(track.url,"");assert.equal(track.title,"An anonymous tape");
  assert(!JSON.stringify(track).includes("private-original"));
  assert.equal((await (await fetch(apiBase+"/stats")).json()).signals,0,"quiet listener must not connect/download");
  await sender.getByRole("button",{name:"play for everyone",exact:true}).click();
  await sender.waitForFunction(()=>window.qa.audio.position>2);
  await listener.waitForFunction(()=>window.qa.state.playing);
  await listener.locator(".join-listening").click();
  try {
    await listener.waitForFunction(()=>!!window.qa.peer.source || !!window.qa.peer.error, null, {timeout:40000});
  } catch (error) {
    console.error("Transfer diagnostics", await listener.evaluate(()=>({state:window.qa.state,status:window.qa.peer.status,error:window.qa.peer.error,enabled:window.qa.audio.enabled,connected:window.qa.bridge.connected})), await (await fetch(apiBase+"/stats")).json());
    throw error;
  }
  const pairs=await worker.evaluate(()=>chrome.runtime.sendMessage({namespace:"lumen.peer.qa"}));
  if(expectTurnFailure) {
    assert(await listener.evaluate(()=>!!window.qa.peer.error&&!window.qa.peer.source&&!window.qa.audio.playing),"unusable TURN must fail without media or playback");
    assert(pairs?.length>0&&pairs.every(pair=>pair.policy==="relay"&&!pair.localType&&!pair.remoteType),"failed relay cannot silently fall back to direct candidates");
    await listener.getByText("Leave",{exact:true}).click();
    await sender.getByText("Leave",{exact:true}).click();
    await listener.waitForFunction(()=>!window.qa.audio.enabled&&!window.qa.peer.source);
    console.log(JSON.stringify({passed:true,transport:"forced-turn-failure",checks:["explicit transfer failure","no direct fallback","no media playback","leave cleanup"]}));
  } else {
  assert.equal(await listener.evaluate(()=>window.qa.peer.error),"");
  assert(pairs?.length>=2,"both transfer endpoints expose ICE evidence");
  const connectedPairs=pairs.filter(pair=>pair.localType&&pair.remoteType);
  assert(connectedPairs.length>=2,"both endpoints have a selected candidate pair");
  if(forceRelay) {
    assert(pairs.every(pair=>pair.policy==="relay"),"all test connections must force relay");
    assert(connectedPairs.every(pair=>pair.localType==="relay"&&pair.remoteType==="relay"),"TURN acceptance cannot pass on direct candidates");
    assert(connectedPairs.some(pair=>pair.bytesSent>=wav.length||pair.bytesReceived>=wav.length),"selected relay pair carries the complete audio payload");
  }
  console.log(JSON.stringify({transport:forceRelay?"forced-turn":"direct",pairs:connectedPairs}));
  const content=await listener.evaluate(async()=>Array.from(new Uint8Array(await (await fetch(window.qa.peer.source)).arrayBuffer())));
  assert.deepEqual(Buffer.from(content),wav,"received Blob matches the source bytes");
  await listener.waitForFunction(()=>window.qa.audio.playing);
  const senderPosition=await sender.evaluate(()=>window.qa.audio.position);
  const listenerPosition=await listener.evaluate(()=>window.qa.audio.position);
  assert(Math.abs(senderPosition-listenerPosition)<1.5,"late listener aligns with the current room timeline");
  await listener.getByLabel("Listening volume",{exact:true}).fill("0.2");
  await listener.waitForFunction(()=>window.qa.audio.volume===0.2);
  assert.equal(await sender.evaluate(()=>window.qa.audio.volume),0.5,"volume stays local");
  await sender.getByRole("button",{name:"pause for everyone",exact:true}).click();
  await listener.waitForFunction(()=>!window.qa.state.playing&&!window.qa.audio.playing);
  await sender.waitForFunction(()=>!window.qa.audio.playing);
  await sender.getByRole("button",{name:"play for everyone",exact:true}).click();
  await listener.waitForFunction(()=>window.qa.audio.playing);
  await listener.locator(".join-listening").click();
  await listener.waitForFunction(()=>!window.qa.audio.enabled&&!window.qa.audio.playing);
  assert.equal(await sender.evaluate(()=>window.qa.audio.playing&&window.qa.state.playing),true,"local stop preserves shared playback");
  const beforeCachedResume=(await (await fetch(apiBase+"/stats")).json()).signals;
  await listener.locator(".join-listening").click();
  await listener.waitForFunction(()=>window.qa.audio.playing);
  assert.equal((await (await fetch(apiBase+"/stats")).json()).signals,beforeCachedResume,"cached resume needs no new transfer");
  const retainedUrl=await listener.evaluate(()=>{
    const url=window.qa.peer.source;
    window.__qaCacheNow=Date.now()+30*60*1000+1;
    window.qa.peer.retainSource(window.qa.state.current.id);
    return url;
  });
  const beforeExpiryPosition=await listener.evaluate(()=>window.qa.audio.position);
  await listener.waitForFunction(position=>window.qa.audio.position>position+.5,beforeExpiryPosition);
  assert.equal(await listener.evaluate(()=>window.qa.peer.source),retainedUrl,"expiry preserves the opted-in playback URL");
  await sender.getByRole("button",{name:"pause for everyone",exact:true}).click();
  await listener.waitForFunction(()=>!window.qa.audio.playing&&!window.qa.state.playing);
  assert.equal(await listener.evaluate(()=>window.qa.peer.source),retainedUrl,"shared pause retains expired current audio");
  await sender.getByRole("button",{name:"play for everyone",exact:true}).click();
  await listener.waitForFunction(()=>window.qa.audio.playing);
  const stats=await (await fetch(apiBase+"/stats")).json();assert(stats.signals>0);assert.equal(stats.bytes,0);
  await listener.getByText("Toggle panel",{exact:true}).click();
  assert.equal(await listener.evaluate(()=>window.qa.audio.playing),true,"panel dismissal preserves opted-in audio");
  await sender.evaluate(()=>window.qa.bridge.requestPeer({action:"discard",digest:window.qa.state.current.peer.digest}));
  const expired=await reader();
  await expired.locator(".join-listening").click();
  await expired.waitForFunction(()=>!!window.qa.peer.error);
  assert.match(await expired.evaluate(()=>window.qa.peer.error),/expired/);
  await sender.locator('.companion-peer-file button[type="submit"]').click();
  await sender.waitForFunction(()=>!window.qa.peer.busy);
  await expired.locator(".join-listening").click();
  try {
    await expired.waitForFunction(()=>window.qa.audio.playing&&!window.qa.peer.error,null,{timeout:40000});
  } catch(error) {
    console.error("Retry diagnostics",await expired.evaluate(()=>({state:window.qa.state,status:window.qa.peer.status,error:window.qa.peer.error,audioError:window.qa.audio.error,source:!!window.qa.peer.source,enabled:window.qa.audio.enabled})));throw error;
  }
  await expired.getByText("Leave",{exact:true}).click();
  await sender.getByText("Leave",{exact:true}).click();
  await listener.waitForFunction(()=>window.qa.audio.position>1);
  assert.equal(await listener.evaluate(()=>window.qa.audio.playing),true,"received listener continues after source departure");
  const late=await reader();
  await late.locator(".join-listening").click();
  await late.waitForFunction(()=>!!window.qa.peer.error);
  assert.match(await late.evaluate(()=>window.qa.peer.error),/unavailable/);
  await listener.getByText("Toggle panel",{exact:true}).click();
  await listener.locator(".join-listening").click();
  await listener.waitForFunction(()=>!window.qa.audio.enabled&&!window.qa.peer.source&&!window.qa.audio.playing);
  assert(await listener.evaluate(async url=>{try{await fetch(url);return false;}catch{return true;}},retainedUrl),"local stop revokes the expired Blob URL");
  await listener.getByText("Leave",{exact:true}).click();
  await listener.waitForFunction(()=>!window.qa.peer.source&&!window.qa.audio.playing);
  await late.getByText("Leave",{exact:true}).click();
  const cleanupDeadline=Date.now()+10000;
  let remaining;
  do {
    remaining=await worker.evaluate(()=>chrome.runtime.sendMessage({namespace:"lumen.peer.lifecycle.qa"}));
    if(remaining.endpoints.length===0)break;
    await new Promise(resolve=>setTimeout(resolve,50));
  } while(Date.now()<cleanupDeadline);
  assert.deepEqual(remaining.endpoints,[],"normal cleanup is acknowledged before the lease expires");
  // A fresh runtime with no worker owner models an endpoint stranded by worker loss.
  await worker.evaluate(async()=>{
    for(const [action,extra] of [["configure",{config:{id:"orphan",iceServers:[],resources:[]}}],
      ["command",{command:{action:"import-start",digest:"a".repeat(64),size:1,mime:"audio/wav"}}]]) {
      const result=await chrome.runtime.sendMessage({namespace:"lumen.peer",target:"offscreen",endpoint:"qa-orphan",action,...extra});
      if(!result?.ok)throw new Error("Orphan setup failed");
    }
  });
  const swept=await worker.evaluate(()=>chrome.runtime.sendMessage({namespace:"lumen.peer.lifecycle.qa",advance:90001}));
  assert.deepEqual(swept.endpoints,[],"lease expiry reclaims the ownerless runtime and partial import");
  const recovery=await reader();
  await fetch(apiBase+"/drop");
  await recovery.waitForFunction(()=>!window.qa.bridge.connected);
  assert.equal(await recovery.evaluate(()=>window.qa.peer.source),undefined);
  await fetch(apiBase+"/resume");
  await recovery.waitForFunction(()=>window.qa.bridge.connected);
  await recovery.waitForFunction(async()=>!!(await window.qa.bridge.requestPeer({action:"session"})).id);
  // Stop and restart the isolated server on the same address; no production service is touched.
  const stopped=new Promise(resolve=>server.once("exit",resolve));server.kill();await stopped;
  await recovery.waitForFunction(()=>!window.qa.bridge.connected);
  server=spawn("bun",[join(scratch,"server.ts")],{cwd:root,env:{...process.env,LUMEN_FIXTURE_PORT:new URL(apiBase).port,LUMEN_STUN_URLS:"",LUMEN_TURN_URLS:"",LUMEN_TURN_SECRET:""},stdio:["ignore","pipe","inherit"]});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("Fixture restart timed out")),15000);createInterface({input:server.stdout}).on("line",line=>{if(line.startsWith("PORT:")){clearTimeout(timer);resolve();}});});
  await recovery.waitForFunction(()=>window.qa.bridge.connected);
  await recovery.waitForFunction(async()=>!!(await window.qa.bridge.requestPeer({action:"session"})).id);
  await recovery.evaluate(()=>window.qa.bridge.requestPeer({action:"import-start",digest:"b".repeat(64),size:1,mime:"audio/wav"}));
  const beforeRestart=await worker.evaluate(()=>chrome.runtime.sendMessage({namespace:"lumen.peer.lifecycle.qa"}));
  assert.equal(beforeRestart.endpoints.length,1,"worker restart begins with an owned partial import");
  const cdp=await context.browser().newBrowserCDPSession();
  const {targetInfos}=await cdp.send("Target.getTargets");
  const target=targetInfos.find(target=>target.type==="service_worker"&&target.url===worker.url());
  assert(target,"CDP locates the real extension worker");
  await worker.evaluate(()=>{globalThis.__qaWorkerMarker="before-stop";});
  await cdp.send("Target.closeTarget",{targetId:target.targetId});
  await recovery.waitForFunction(()=>!window.qa.bridge.connected);
  await recovery.evaluate(()=>chrome.runtime.sendMessage({namespace:"lumen.peer.restart.qa"}).catch(()=>{}));
  await recovery.waitForFunction(()=>window.qa.bridge.connected);
  await recovery.waitForFunction(async()=>{try{return !!(await window.qa.bridge.requestPeer({action:"session"})).id;}catch{return false;}});
  const restarted=(await cdp.send("Target.getTargets")).targetInfos.find(info=>info.type==="service_worker"&&info.url===target.url);
  assert(restarted,"the extension worker is available after restart");
  // Chromium may reuse the worker target across a fresh execution context.
  // Evaluate through the replacement target's CDP session instead.
  const {sessionId}=await cdp.send("Target.attachToTarget",{targetId:restarted.targetId,flatten:false});
  const resultMessage=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error("Replacement worker probe timed out")),10000);
    const receive=event=>{if(event.sessionId!==sessionId)return;const response=JSON.parse(event.message);if(response.id!==1)return;clearTimeout(timer);cdp.off("Target.receivedMessageFromTarget",receive);resolve(response);};
    cdp.on("Target.receivedMessageFromTarget",receive);
  });
  await cdp.send("Target.sendMessageToTarget",{sessionId,message:JSON.stringify({id:1,method:"Runtime.evaluate",params:{expression:'(async()=>({marker:globalThis.__qaWorkerMarker,result:await chrome.runtime.sendMessage({namespace:"lumen.peer.lifecycle.qa",advance:180002})}))()',awaitPromise:true,returnByValue:true}})});
  const response=await resultMessage;
  assert(!response.error&&!response.result.exceptionDetails,"replacement worker probe succeeds");
  assert.notEqual(response.result.result.value.marker,"before-stop","worker global state is replaced after termination");
  assert.deepEqual(response.result.result.value.result.endpoints,[],"worker restart leaves no renewed owner for the old partial import");
  await cdp.send("Target.detachFromTarget",{sessionId});
  await recovery.getByText("Leave",{exact:true}).click();
  await cdp.detach();
  console.log(JSON.stringify({passed:true,transport:forceRelay?"forced-turn":"direct",bytes:wav.length,signals:stats.signals,checks:["real MV3 offscreen transfer","selected ICE pair evidence","explicit listening with user gesture policy","anonymous metadata","byte integrity","late timeline alignment","local volume and stop","shared pause and resume","cached resume without transfer","TTL-safe playback and pause","expired Blob revoked on local stop","panel dismissal","cached playback after source leave","expired source rejection and retry","unavailable late join","acknowledged endpoint cleanup","ownerless runtime lease expiry","temporary network recovery","server restart recovery","real service worker restart recovery","leave cleanup"]}));
  }
} finally {
  await context?.close();server?.kill();
  // Only remove the unique test directory created above.
  if(scratch.startsWith(extension+"\\.tmp-peer-qa-")||scratch.startsWith(extension+"/.tmp-peer-qa-"))rmSync(scratch,{recursive:true,force:true});
}
