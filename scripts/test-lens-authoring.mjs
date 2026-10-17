// Isolated React lifecycle acceptance: no user browser profile or real API.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "../apps/extension/node_modules/vite/dist/node/index.js";
import react from "../apps/extension/node_modules/@vitejs/plugin-react/dist/index.js";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "apps/extension");
const fixture = mkdtempSync(join(extension, ".tmp-authoring-"));
const modulePath = process.env.LUMEN_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(resolve(modulePath)).href : "playwright-core");
let server, browser;
try {
  writeFileSync(join(fixture, "index.html"), '<div id="root"></div><script type="module" src="main.tsx"></script>');
  writeFileSync(join(fixture, "main.tsx"), `
import React from "react";
import {createRoot} from "react-dom/client";
import {useComposerController} from "../src/features/lens-authoring/useComposerController";
import {composerDraftKey} from "../src/features/lens-authoring/model";
import {useLensReferenceLookup} from "../src/features/lens-authoring/useLensReferenceLookup";
import {Composer} from "../src/content/components/Composer";
import {logoutIfCurrent,KEY_TOKEN,KEY_USER} from "../src/shared/storage";
const w=window as any;
w.values={};w.failSet=false;w.failRemove=false;w.delayGet=false;w.calls=[];w.publishCount=0;w.published=0;w.publishMode="success";w.autoClose=true;
w.keyFor=(text="passage",scope="web?q=1#hash")=>composerDraftKey(scope,text);
w.chrome={storage:{local:{get:async(key)=>{const value=w.values[key];if(w.delayGet)await new Promise(resolve=>w.releaseGet=resolve);return {[key]:value};},set:async(values)=>{if(w.delaySet)await new Promise(resolve=>w.releaseSet=resolve);if(w.failSet)throw Error("storage full");Object.assign(w.values,values);},remove:async(key)=>{if(w.failRemove)throw Error("remove failed");for(const item of Array.isArray(key)?key:[key])delete w.values[item];}}},runtime:{sendMessage:async message=>{w.calls.push(message.lensId);if(w.delayLookup)await new Promise(resolve=>w.releaseLookup=resolve);return {ok:true,value:message.lensId==="missing"?null:{id:message.lensId,body:"external [[lens:nested]]"}};}}};
const root=createRoot(document.getElementById("root")!);

const register=(flush)=>w.flush=flush;
const candidates=[{id:"room",body:"do not scan [[lens:room-nested]]"}] as any;
function Harness({draftKey}) {
 const c=useComposerController({draftKey,registerDraftFlush:register,onCancel:()=>root.render(null),onPublished:()=>{w.published++;if(w.autoClose)root.render(null);},onSubmit:async input=>{w.publishCount++;w.lastInput=input;if(w.publishMode==="wait")await new Promise((resolve,reject)=>{w.resolvePublish=resolve;w.rejectPublish=reject;});if(w.publishMode==="fail")throw Error("network");}});
 const refs=useLensReferenceLookup({token:w.refToken??"token",roomId:w.refRoom??"room",knownLenses:candidates,referenceBodies:[c.body]});
 w.resolveRef=refs.resolveReference;
 return <><textarea aria-label="body" value={c.body} onChange={e=>c.setBody(e.target.value)}/><input aria-label="anonymous" type="checkbox" checked={c.anonymous} onChange={e=>c.setAnonymous(e.target.checked)}/><button onClick={()=>void c.cancel()} disabled={c.busy}>Cancel</button><button onClick={()=>void c.submit()} disabled={c.busy||c.published}>Publish</button><button onClick={()=>void c.discardDraft()} disabled={c.busy}>Discard</button><output id="error">{c.error}</output><output id="restored">{String(c.restored)}</output><output id="refs">{refs.knownLenses.map(lens=>lens.id).join(",")}</output><output id="missing">{[...refs.unavailableLensIds].join(",")}</output></>;
}
w.mountAuthor=(text="passage",scope="web?q=1#hash")=>root.render(<Harness key={w.keyFor(text,scope)} draftKey={w.keyFor(text,scope)}/>);
w.unmountAuthor=()=>root.render(null);
w.mountComposer=()=>root.render(<Composer draft={{text:"passage",rect:new DOMRect(0,0,100,20)}} draftScope="real-composer" referenceLenses={[]} overlapLenses={[]} onCancel={()=>root.render(null)} onSubmit={async input=>{w.lastInput=input;const token=w.values[KEY_TOKEN];await new Promise(resolve=>w.resolvePublish=resolve);if(w.authFailure){await logoutIfCurrent(token);throw Error("createLens 401");}}}/>);
w.rejectToken=logoutIfCurrent;

`);
  server = await createServer({configFile:false,root:extension,plugins:[react()],server:{host:"127.0.0.1",port:0}});
  await server.listen();
  browser = await chromium.launch({headless:true,...(process.env.LUMEN_CHROMIUM_EXECUTABLE?{executablePath:process.env.LUMEN_CHROMIUM_EXECUTABLE}:{})});
  const page = await browser.newPage();
  const errors=[]; page.on("pageerror",error=>errors.push(error.message));
  const url=`http://127.0.0.1:${server.httpServer.address().port}/${basename(fixture)}/index.html`;
  async function reset(seed) { await page.goto(url);await page.waitForFunction(()=>!!window.mountAuthor);if(seed)await page.evaluate(seed);await page.evaluate(()=>window.mountAuthor());await page.getByLabel("body").waitFor(); }
  const body=page.getByLabel("body");
  async function waitValue(value) {await page.waitForFunction(value=>document.querySelector("textarea")?.value===value,value);}
  await reset();await body.fill("last keystroke");await page.getByLabel("anonymous").check();await page.evaluate(()=>window.unmountAuthor());
  await page.waitForFunction(()=>window.values[window.keyFor()]?.body==="last keystroke");
  await page.evaluate(()=>window.mountAuthor());await waitValue("last keystroke");assert.equal(await page.getByLabel("anonymous").isChecked(),true);
  console.log("PASS debounce unmount / same-key reopen / anonymous restore");

  await reset();await body.fill("Cancel must retain me");await page.evaluate(()=>window.failSet=true);await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.waitForFunction(()=>document.getElementById("error").textContent.includes("Could not save"));assert.equal(await body.inputValue(),"Cancel must retain me");
  await page.evaluate(()=>window.failSet=false);await page.getByRole("button",{name:"Cancel",exact:true}).click();await body.waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>window.values[window.keyFor()].body),"Cancel must retain me");
  console.log("PASS Cancel waits for save / failure retains editor / retry closes");

  await reset(()=>window.failSet=true);await body.fill("save retry");
  await page.waitForFunction(()=>document.getElementById("error").textContent.includes("Could not save"));
  await page.evaluate(()=>window.failSet=false);await body.fill("save recovered");
  await page.waitForFunction(()=>window.values[window.keyFor()]?.body==="save recovered" && document.getElementById("error").textContent==="");
  console.log("PASS successful debounced retry clears the save error");

  await reset(()=>window.publishMode="fail");await body.fill("publish failure");await page.getByRole("button",{name:"Publish",exact:true}).click();
  await page.waitForFunction(()=>document.getElementById("error").textContent.includes("Could not reach"));
  await page.evaluate(()=>window.failSet=true);await body.fill("storage also failed");
  // A controlled flush proves the save failure without relying on a sleep.
  assert.equal(await page.evaluate(async()=>{try{await window.flush();return true;}catch{return false;}}),false);
  await page.evaluate(()=>window.failSet=false);await body.fill("saved after publish failure");
  await page.waitForFunction(()=>window.values[window.keyFor()]?.body==="saved after publish failure");
  assert((await page.locator("#error").innerText()).includes("Could not reach"));
  console.log("PASS successful draft save preserves an unrelated publish error");

  await reset(()=>{window.values[window.keyFor()]={body:"old restore",anonymous:true,at:Date.now()};window.delayGet=true;});
  await page.waitForFunction(()=>!!window.releaseGet);await body.fill("new input wins");await page.evaluate(()=>window.releaseGet());await waitValue("new input wins");assert.equal(await page.getByLabel("anonymous").isChecked(),false);
  await page.evaluate(()=>window.unmountAuthor());await page.waitForFunction(()=>window.values[window.keyFor()].body==="new input wins");
  console.log("PASS late restore cannot overwrite user input");

  await reset();await body.fill("selection A");await page.evaluate(()=>window.mountAuthor("other"));await waitValue("");await body.fill("selection B");await page.evaluate(()=>window.mountAuthor());await waitValue("selection A");
  assert.equal(await page.evaluate(()=>window.values[window.keyFor("other")].body),"selection B");
  console.log("PASS key switch saves under each original key");

  await reset(()=>window.publishMode="wait");await body.fill("pending success");await page.getByRole("button",{name:"Publish",exact:true}).click();await page.waitForFunction(()=>!!window.resolvePublish);
  await page.evaluate(()=>window.unmountAuthor());await page.waitForFunction(()=>window.values[window.keyFor()]?.body==="pending success");
  await page.evaluate(()=>window.resolvePublish());await page.waitForFunction(()=>!window.values[window.keyFor()]);await page.evaluate(()=>window.mountAuthor());await waitValue("");assert.equal(await page.evaluate(()=>window.publishCount),1);
  console.log("PASS publish in-flight unmount preserves / late success deletes");

  await reset(()=>window.publishMode="wait");await body.fill("pending failure");await page.getByRole("button",{name:"Publish",exact:true}).click();await page.waitForFunction(()=>!!window.rejectPublish);
  await page.evaluate(()=>window.unmountAuthor());await page.evaluate(()=>window.rejectPublish(Error("network")));await page.evaluate(()=>window.mountAuthor());await waitValue("pending failure");
  console.log("PASS publish failure after unmount restores draft");

  await reset(()=>{window.failRemove=true;window.autoClose=false;});await body.fill("publish once");await page.getByRole("button",{name:"Publish",exact:true}).click();
  await page.waitForFunction(()=>document.getElementById("error").textContent.includes("was published"));assert.equal(await page.getByRole("button",{name:"Publish",exact:true}).isDisabled(),true);assert.equal(await page.evaluate(()=>window.publishCount),1);
  await page.getByRole("button",{name:"Cancel",exact:true}).click();await body.waitFor({state:"detached"});await page.evaluate(()=>window.mountAuthor());await waitValue("");
  console.log("PASS successful publish / cleanup failure warning / no duplicate publish or restore");

  await reset(()=>window.values[window.keyFor()]={body:"discard old",anonymous:true,at:Date.now()});await waitValue("discard old");await body.fill("discard latest");await page.getByRole("button",{name:"Discard",exact:true}).click();await waitValue("");await page.evaluate(()=>window.unmountAuthor());
  assert.equal(await page.evaluate(()=>window.values[window.keyFor()]),undefined);
  console.log("PASS Discard orders deletion / terminal unmount cannot restore old draft");

  await reset();await body.fill("controlled close");await page.evaluate(()=>window.failSet=true);
  const result=await page.evaluate(async()=>{try{await window.flush();return "saved";}catch{return "failed";}});assert.equal(result,"failed");assert.equal(await body.inputValue(),"controlled close");
  console.log("PASS controlled document-replacement flush reports storage failure");

  await reset(()=>window.delayLookup=true);await body.fill("[[lens:external]]");await page.waitForFunction(()=>window.calls.includes("external"));
  await page.evaluate(()=>{void window.resolveRef("external");window.releaseLookup();});await page.waitForFunction(()=>document.getElementById("refs").textContent.includes("external"));
  assert.deepEqual(await page.evaluate(()=>window.calls),["external"]);
  await page.evaluate(()=>window.delayLookup=false);await body.fill("[[lens:missing]]");await page.waitForFunction(()=>document.getElementById("missing").textContent==="missing");
  assert.deepEqual(await page.evaluate(()=>window.calls),["external","missing"]);
  console.log("PASS explicit Composer scan / prefetch+manual dedup / no room or external recursive scans / unavailable");
  await reset(()=>window.delayLookup=true);
  await page.evaluate(()=>{window.staleResult="pending";void window.resolveRef("late").then(value=>window.staleResult=value);});
  await page.waitForFunction(()=>!!window.releaseLookup);
  await page.evaluate(()=>{window.refToken="new-token";window.refRoom="new-room";window.mountAuthor();});
  await page.evaluate(()=>window.releaseLookup());await page.waitForFunction(()=>window.staleResult!=="pending");
  assert.equal(await page.evaluate(()=>window.staleResult),null);assert.equal(await page.locator("#refs").innerText(),"room");
  console.log("PASS room/token replacement rejects late manual results as well as cached candidates");
  await reset();await page.evaluate(()=>{window.unmountAuthor();window.mountComposer();});
  const editor=page.getByRole("textbox",{name:"Lens body",exact:true});await editor.fill("locked payload");
  await page.getByRole("button",{name:"Publish",exact:true}).click();await page.waitForFunction(()=>!!window.resolvePublish);
  assert.equal(await editor.getAttribute("contenteditable"),"false");assert.equal(await editor.getAttribute("aria-readonly"),"true");
  assert.equal(await page.getByRole("switch").isDisabled(),true);assert.equal(await page.getByRole("button",{name:"Insert reference",exact:true}).isDisabled(),true);
  await editor.press("x");await editor.evaluate(element=>element.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:new DataTransfer()})));
  assert.equal(await editor.innerText(),"locked payload");assert.equal(await page.evaluate(()=>window.lastInput.body),"locked payload");
  await page.evaluate(()=>window.resolvePublish());await page.waitForFunction(()=>document.querySelector(".composer button.publish")?.disabled||document.querySelector(".composer-reference-editor")?.getAttribute("aria-readonly")==="true");
  console.log("PASS real Composer locks native editing, paste, identity and insertion during publishing");

  await page.goto(url);await page.waitForFunction(()=>!!window.mountComposer);await page.evaluate(()=>{window.delaySet=true;window.mountComposer();});
  await editor.fill("waiting for save");await page.getByRole("button",{name:"Cancel",exact:true}).click();await page.waitForFunction(()=>!!window.releaseSet);
  assert.equal(await editor.getAttribute("contenteditable"),"false");assert.equal(await page.getByRole("switch").isDisabled(),true);
  await editor.press("x");assert.equal(await editor.innerText(),"waiting for save");
  await page.evaluate(()=>{window.delaySet=false;window.releaseSet();});await editor.waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>window.values[window.keyFor("passage","real-composer")].body),"waiting for save");
  console.log("PASS real Composer locks edits while Cancel waits for storage and persists the visible body");

  await page.goto(url);await page.waitForFunction(()=>!!window.mountComposer);
  await page.evaluate(()=>{window.values["lumen.token"]="A";window.values["lumen.user"]={handle:"A"};window.authFailure=true;window.mountComposer();});
  await editor.fill("keep after expired request");await page.getByRole("button",{name:"Publish",exact:true}).click();await page.waitForFunction(()=>!!window.resolvePublish);
  await page.evaluate(()=>{window.values["lumen.token"]="B";window.values["lumen.user"]={handle:"B"};window.resolvePublish();});
  await page.getByText("Your session expired",{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.values["lumen.token"]),"B");assert.equal(await page.evaluate(()=>window.values["lumen.user"].handle),"B");assert.equal(await editor.innerText(),"keep after expired request");
  assert.equal(await page.evaluate(()=>window.rejectToken("B")),true);assert.equal(await page.evaluate(()=>window.values["lumen.token"]),undefined);
  console.log("PASS late token A rejection preserves login B; current token rejection clears identity");
  assert.deepEqual(errors,[]);
  console.log("PASS authoring React lifecycle acceptance (16 scenarios)");
} finally {
  await browser?.close();await server?.close();
  assert.equal(dirname(fixture),extension);assert.ok(basename(fixture).startsWith(".tmp-authoring-"));rmSync(fixture,{recursive:true,force:true});
}

