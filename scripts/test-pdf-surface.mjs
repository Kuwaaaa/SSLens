// Optional isolated MV3 browser acceptance. Never uses the user's profile or API.
// Requires Node and an externally installed Playwright with Chromium.
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const modulePath = process.env.LUMEN_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(resolve(modulePath)).href : "playwright-core");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = mkdtempSync(join(tmpdir(), "lumen-pdf-smoke-"));
console.log("Test artifacts:", scratch);
function pdfFixture(padding = 0, count = 8) {
  const objects = [null, '<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids = [];
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for(let i=0;i<count;i++) {
    const page = objects.length, content = page+1; kids.push(`${page} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ${i===2?'/CropBox [20 30 592 762] /Rotate 90':''} /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`);
    const stream = i===7 ? '0.5 0.5 0.5 rg 50 600 200 80 re f' : `BT /F1 18 Tf 50 710 Td (Page ${i+1}: hello PDF friends.) Tj 0 -32 Td (Second line with repeated hello PDF friends.) Tj 0 -32 Td (Third line with readable text.) Tj ET`;
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[2]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${count} >>`;
  if (padding) objects.push(`<< /Length ${padding} >>\nstream\n${' '.repeat(padding)}\nendstream`);
  let out='%PDF-1.7\n', offsets=[0];
  for(let i=1;i<objects.length;i++){ offsets.push(Buffer.byteLength(out)); out+=`${i} 0 obj\n${objects[i]}\nendobj\n`; }
  const xref=Buffer.byteLength(out); out+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for(let i=1;i<objects.length;i++)out+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  out+=`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(out);
}
const pdf=pdfFixture(), fixture=join(scratch,'fixture.pdf'); writeFileSync(fixture,pdf);
const largePdf = pdfFixture(52 * 1024 * 1024, 600);
const logs=[], lenses=[], calls=[];
let largeTransferred = 0;
let lookupGate = null, lookupStarted = null;
async function respond(req) {
  const u=new URL(req.url);
  calls.push({path:u.pathname,method:req.method});
  if(u.pathname==='/large.pdf') {
    const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.get('range') ?? '');
    assert(match, 'large PDF must be requested by byte range');
    const begin = Number(match[1]), end = Math.min(largePdf.length, Number(match[2]) + 1);
    const bytes = largePdf.subarray(begin, end); largeTransferred += bytes.length;
    return new Response(bytes, { status: 206, headers: { 'Content-Type':'application/pdf', 'Content-Range':`bytes ${begin}-${end - 1}/${largePdf.length}`, 'Access-Control-Allow-Origin':'*', 'Access-Control-Expose-Headers':'Content-Range, ETag', ETag:'"large-stable"' } });
  }
  if(u.pathname==='/fixture.pdf')return new Response(pdf,{headers:{'Content-Type':'application/pdf','Access-Control-Allow-Origin':'*'}});
  if(req.method==='POST'&&u.pathname==='/api/lenses') {
    const body=await req.json();
    assert.equal(body.url,undefined);assert.equal(body.pageTitle,'PDF document');assert.equal(body.target.sourceUrl,undefined);
    const lens={...body,id:'01PDFSMOKETEST'+String(lenses.length).padStart(13,'0'),author:{id:'tester',handle:'tester'},createdAt:Date.now(),reactions:{},myReactions:[],canEditAnchor:true,viewerIsAuthor:true};lenses.push(lens);return Response.json({lens},{status:201});
  }
  if(u.pathname.startsWith('/api/lenses/')) {
    const lens = structuredClone(lenses.find(l=>l.id===u.pathname.split('/').pop()));
    if (lookupGate) { const gate = lookupGate; lookupGate = null; lookupStarted?.(); await gate; }
    return lens ? Response.json({lens}) : Response.json({error:'not found'}, {status:404});
  }
  if(u.pathname==='/api/lenses')return Response.json({lenses:lenses.filter(l=>l.roomId===u.searchParams.get('room'))});
  return Response.json({error:'unexpected test path'},{status:404});
 }
const sockets = new Set();
const api = createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const request = new Request(apiBase + incoming.url, { method: incoming.method, headers: incoming.headers,
      ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) });
    const response = await respond(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) { outgoing.writeHead(500); outgoing.end(String(error)); }
});
// A transport stub only: backend room/event contracts have their own tests.
api.on("upgrade", (request, socket) => {
  calls.push({ path: new URL(request.url, apiBase).pathname, method: "UPGRADE" });
  sockets.add(socket); socket.on("close", () => sockets.delete(socket));
  socket.on("error", () => {});
  const accept = createHash("sha1").update(request.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\nSec-WebSocket-Protocol: lumen.v1\r\n\r\n");
  socket.on("data", bytes => { if ((bytes[0] & 15) === 8) socket.end(Buffer.from([0x88, 2, 3, 0xe8])); });
});
function broadcast(payload) {
  const data = Buffer.from(JSON.stringify(payload));
  const header = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]);
  for (const socket of sockets) socket.write(Buffer.concat([header, data]));
}
await new Promise((resolve, reject) => { api.once("error", reject); api.listen(0, "127.0.0.1", resolve); });
const apiBase = "http://127.0.0.1:" + api.address().port;
const build = spawnSync("bun", ["x", "vite", "build", "--mode", "development", "--outDir", join(scratch, "extension")], {
  cwd: join(root, "apps", "extension"), env: { ...process.env, VITE_LUMEN_API_BASE: apiBase }, encoding: "utf8",
});
if (build.error || build.status !== 0) { api.close(); throw build.error ?? new Error(build.stderr || build.stdout); }

let context;
try {
 context=await chromium.launchPersistentContext(join(scratch,'profile'),{headless:process.env.LUMEN_PDF_HEADED !== "1",channel:"chromium",ignoreDefaultArgs:["--disable-extensions"],...(process.env.LUMEN_CHROMIUM_EXECUTABLE ? { executablePath: process.env.LUMEN_CHROMIUM_EXECUTABLE } : {}),args:[`--disable-extensions-except=${join(scratch,'extension')}`,`--load-extension=${join(scratch,'extension')}`],viewport:{width:1200,height:900}});
 console.log('LAUNCHED'); context.setDefaultTimeout(15000); const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:15000}); console.log('WORKER',worker.url());
 const id=new URL(worker.url()).host;
 await worker.evaluate(() => chrome.storage.local.set({"lumen.locale":"en"}));
 // Exercise the popup entry and same-extension File handoff before reader regressions.
 async function dropFiles(popup, files) {
  await popup.locator('.popup-pdf-drop').evaluate((element, files) => {
   const transfer = new DataTransfer();
   for (const file of files) transfer.items.add(new File([new Uint8Array(file.bytes)], file.name, {type:file.type}));
   element.dispatchEvent(new DragEvent('dragenter', {bubbles:true, cancelable:true, dataTransfer:transfer}));
   element.dispatchEvent(new DragEvent('dragover', {bubbles:true, cancelable:true, dataTransfer:transfer}));
   element.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:transfer}));
  }, files);
 }
 const entry = await context.newPage();
 await entry.goto(`chrome-extension://${id}/popup.html`);
 await entry.getByRole('button', {name:'Choose PDF'}).waitFor();
 const originalTabs = context.pages().length;
 const chooserEvent = entry.waitForEvent('filechooser');
 await entry.getByRole('button', {name:'Choose PDF'}).click();
 const chooser = await chooserEvent;
 await chooser.setFiles([]);
 assert.equal(context.pages().length, originalTabs, 'cancel must not open a reader');
 await dropFiles(entry, [{name:'notes.txt',type:'text/plain',bytes:[65]}]);
 await entry.getByRole('alert').waitFor();
 assert.equal(context.pages().length, originalTabs);
 await dropFiles(entry, [1,2].map(i=>({name:`sample${i}.pdf`,type:'application/pdf',bytes:[65]})));
 assert.equal(context.pages().length, originalTabs, 'multiple PDFs must be rejected');
 await entry.screenshot({path:join(scratch,'popup-pdf-entry.png')});
 const selectedPageEvent = context.waitForEvent('page');
 const nextChooser = entry.waitForEvent('filechooser');
 await entry.getByRole('button', {name:'Choose PDF'}).click();
 await (await nextChooser).setFiles(fixture);
 const selectedReader = await selectedPageEvent;
 await selectedReader.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert.equal(new URL(selectedReader.url()).hash, '', 'handoff token must be consumed');
 await entry.close();
 assert((await selectedReader.locator('#pdf-page-0 .textLayer').innerText()).includes('hello PDF'));
 await selectedReader.close();
 const dropEntry = await context.newPage();
 await dropEntry.goto(`chrome-extension://${id}/popup.html`);
 const droppedPageEvent = context.waitForEvent('page');
 await dropFiles(dropEntry, [{name:'dropped.pdf',type:'',bytes:Array.from(pdf)}]);
 const droppedReader = await droppedPageEvent;
 await droppedReader.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await dropEntry.close();
 await droppedReader.close();
 console.log('PASS popup native chooser / cancel / invalid and multiple drops / File handoff / source closure');
 if (process.env.LUMEN_PDF_HEADED === "1") {
  // Chrome action popups are CDP page targets omitted from Playwright's pages().
  const host = context.pages()[0]; await host.bringToFront();
  await worker.evaluate(() => chrome.action.openPopup());
  const cdp = await context.newCDPSession(host);
  const {targetInfos} = await cdp.send('Target.getTargets');
  const target = targetInfos.find(target => target.url === `chrome-extension://${id}/popup.html`);
  assert(target, 'real action popup must exist');
  const {sessionId} = await cdp.send('Target.attachToTarget', {targetId:target.targetId});
  let commandId = 0;
  const pending = new Map();
  let chooserOpened;
  cdp.on('Target.receivedMessageFromTarget', event => {
   if (event.sessionId !== sessionId) return;
   const message = JSON.parse(event.message);
   if (message.method === 'Page.fileChooserOpened') chooserOpened?.(message.params);
   const callback = pending.get(message.id);
   if (callback) { pending.delete(message.id); message.error ? callback.reject(new Error(message.error.message)) : callback.resolve(message.result); }
  });
  function command(method, params = {}) {
   const id = ++commandId;
   return new Promise((resolve, reject) => {
    pending.set(id, {resolve, reject});
    cdp.send('Target.sendMessageToTarget', {sessionId, message:JSON.stringify({id, method, params})}).catch(reject);
   });
  }
  await command('Runtime.enable'); await command('Page.enable');
  await command('Runtime.evaluate', {expression:`new Promise(resolve => {
    const check = () => document.querySelector('.popup-pdf-drop') ? resolve() : setTimeout(check, 20); check();
  })`, awaitPromise:true});
  await command('Page.setInterceptFileChooserDialog', {enabled:true});
  const opened = new Promise((resolve, reject) => {
   const timer = setTimeout(() => reject(new Error('Real popup did not open its native chooser')), 5000);
   chooserOpened = params => { clearTimeout(timer); resolve(params); };
  });
  await command('Runtime.evaluate', {expression:"document.querySelector('.popup-pdf-drop').click()", userGesture:true});
  const chooser = await opened;
  const readerEvent = context.waitForEvent('page');
  await command('DOM.setFileInputFiles', {backendNodeId:chooser.backendNodeId, files:[fixture]});
  // A debugger attachment itself keeps Chrome action popups open.
  await cdp.send('Target.detachFromTarget', {sessionId});
  const reader = await readerEvent;
  await reader.locator('#pdf-page-0 .textLayer span').first().waitFor();
  const after = await cdp.send('Target.getTargets');
  assert(!after.targetInfos.some(item=>item.targetId===target.targetId), 'activation must dismiss the real popup after handoff');
  await reader.close(); await cdp.detach();
  console.log('PASS real toolbar popup / native chooser / automatic dismissal / surviving File handoff');
 }
 // A >50 MB local File still reaches the range reader without a full JS read.
 const largeFixture = join(scratch, 'large-local.pdf'); writeFileSync(largeFixture, largePdf);
 await context.addInitScript(() => {
  const read = Blob.prototype.arrayBuffer;
  window.pdfReadSizes = [];
  Blob.prototype.arrayBuffer = function() {
   window.pdfReadSizes.push(this.size);
   return read.call(this);
  };
 });
 const largeEntry = await context.newPage();
 await largeEntry.goto(`chrome-extension://${id}/popup.html`);
 await largeEntry.evaluate(()=>chrome.storage.local.set({'lumen.token':'isolated-test-token','lumen.user':{userId:'tester',handle:'tester'}}));
 // Reopen to exercise the authenticated entry as well.
 await largeEntry.reload();
 await largeEntry.getByRole('button', {name:'Log out',exact:true}).waitFor();
 const largeReaderEvent = context.waitForEvent('page');
 await largeEntry.locator('input[type=file]').setInputFiles(largeFixture);
 const largeReader = await largeReaderEvent;
 await largeReader.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await largeEntry.close();
 const reads = await largeReader.evaluate(()=>window.pdfReadSizes);
 assert(reads.length > 0 && Math.max(...reads) <= 1024 * 1024, 'popup handoff must preserve bounded local reads');
 await largeReader.close();
 console.log('PASS authenticated popup / >50 MB local File / bounded reads after handoff');
 calls.length = 0;

 const page=await context.newPage();page.on('pageerror',e=>logs.push('ERROR '+e.stack));page.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(m.type()+' '+m.text());});
 await page.goto(`chrome-extension://${id}/pdf.html`);
 async function assertCenteredLocalPicker(width, height) {
  await page.setViewportSize({width, height});
  const picker = page.locator('.pdf-empty .pdf-file-button');
  await picker.waitFor();
  assert.equal(await page.locator('input[type=file]').count(), 1);
  assert.equal(await page.locator('.pdf-app-header .pdf-file-button').count(), 0);
  const bounds = await picker.boundingBox();
  const surface = await page.locator('.pdf-empty').boundingBox();
  assert(Math.abs(bounds.x + bounds.width / 2 - width / 2) < 2, 'local picker must be horizontally centered');
  assert(Math.abs(bounds.y + bounds.height / 2 - (surface.y + surface.height / 2)) < 2, 'local picker must be vertically centered in the reading surface');
  assert(surface.y + surface.height >= height - 1, 'empty surface must fill the viewport below the header');
  await page.getByLabel('Open local PDF', {exact:true}).focus();
  assert(await picker.evaluate(element => element.matches(':focus-within')), 'file picker must support keyboard focus');
 }
 await assertCenteredLocalPicker(1200, 900);
 await assertCenteredLocalPicker(390, 844);
 await assertCenteredLocalPicker(700, 600);
 await page.setViewportSize({width:1200,height:900});
 await page.screenshot({path:join(scratch,'pdf-empty.png')});
 console.log('PASS centered local picker / desktop and mobile / keyboard focus');

 await page.evaluate(()=>chrome.storage.local.set({'lumen.token':'isolated-test-token','lumen.readingMode':'full','lumen.user':{userId:'tester',handle:'tester'}}));
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert.equal(await page.locator('.pdf-empty').count(), 0);
 assert.equal(await page.locator('.pdf-app-header .pdf-file-button').count(), 1);
 assert.equal(await page.locator('input[type=file]').count(), 1);

 await page.waitForFunction(()=>document.querySelector('#pdf-page-0 .textLayer')?.textContent?.includes('hello'));
 await page.waitForFunction(() => document.querySelector('.pdf-toolbar')?.textContent.includes('Lenses ('));
 await page.waitForFunction(() => !!document.querySelector('#pdf-page-0 .textLayer'));
 assert.equal(await page.getByRole('button',{name:'Enable public Lens',exact:true}).count(),0);
 assert.equal(await page.getByRole('checkbox').count(),0);
 await page.getByLabel('Public Lens notice').waitFor();
 console.log('PASS default public Lens / non-blocking disclosure / local render');
 async function selectSingle(){
  await page.evaluate(()=>{const node=document.querySelector('#pdf-page-0 .textLayer span').firstChild;const r=document.createRange();r.setStart(node,8);r.setEnd(node,25);const s=getSelection();s.removeAllRanges();s.addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 }
 // Verify multi-line capture and single-page enforcement before publishing.
 await page.evaluate(()=>{const spans=document.querySelectorAll('#pdf-page-0 .textLayer span');const r=document.createRange();r.setStart(spans[0].firstChild,8);r.setEnd(spans[1].firstChild,18);getSelection().removeAllRanges();getSelection().addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 await page.getByRole('button',{name:'Leave a Lens',exact:true}).waitFor();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.evaluate(()=>{const r=document.createRange();r.setStart(document.querySelector('#pdf-page-0 .textLayer span').firstChild,8);r.setEnd(document.querySelector('#pdf-page-1 .textLayer span').firstChild,18);getSelection().removeAllRanges();getSelection().addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 assert.equal(await page.getByRole('button',{name:'Leave a Lens',exact:true}).count(),0);
 assert((await page.locator('.pdf-message[role=status]').innerText()).includes('single page'));
 console.log('PASS multiline selection / cross-page rejection');
 await selectSingle();await page.getByRole('button',{name:'Leave a Lens',exact:true}).click();
 await page.locator('[contenteditable=true]').fill('Smoke test public comment');
 await page.getByRole('switch', {name:'Posting as @tester', exact:true}).waitFor();
 await page.evaluate(() => chrome.storage.local.set({'lumen.user':{userId:'tester',handle:'updated-tester'}}));
 await page.getByRole('switch', {name:'Posting as @updated-tester', exact:true}).waitFor();
 const popup = await context.newPage();
 await popup.goto(`chrome-extension://${id}/popup.html`);
 await popup.getByText('Logged in as updated-tester', {exact:true}).waitFor();
 await popup.close();

 await page.getByRole('button', {name:'Preview', exact:true}).click();
 await page.locator('.composer-preview-pane').getByText('@updated-tester', {exact:false}).waitFor();
 assert.equal(await page.locator('[contenteditable=true]').innerText(), 'Smoke test public comment');
 await page.getByRole('switch', {name:'Posting as @updated-tester', exact:true}).click();
 await page.getByRole('switch', {name:'Posting anonymously', exact:false}).waitFor();
 assert.equal(await page.locator('.composer-preview-pane').getByText('@updated-tester', {exact:false}).count(), 0);
 await page.getByRole('switch', {name:'Posting anonymously', exact:false}).click();
 await page.getByRole('button', {name:'Preview', exact:true}).click();
 await page.evaluate(() => chrome.storage.local.set({'lumen.user':{userId:'tester',handle:'tester'}}));
 await page.getByRole('switch', {name:'Posting as @tester', exact:true}).waitFor();
 console.log('PASS stored account identity / live handle update / preview author / anonymity');

 const skinSignatures = [];
 for (const theme of ['classic', 'signal', 'paper', 'linusbio', 'classic']) {
  await page.evaluate(theme => chrome.storage.local.set({'lumen.theme':theme}), theme);
  await page.waitForFunction(theme => document.getElementById('lumen-pdf-overlay').dataset.lumenTheme === theme, theme);
  const editor = page.locator('[contenteditable=true]');
  await editor.focus();
  skinSignatures.push(await editor.evaluate(element => {
   const composer = element.closest('.composer');
   const probe = document.createElement('div');
   probe.style.cssText = 'background-color:var(--lumen-reading-surface);font-family:var(--lumen-font-prose)';
   composer.append(probe);
   const actual = getComputedStyle(composer), input = getComputedStyle(element), expected = getComputedStyle(probe);
   if (actual.backgroundColor !== expected.backgroundColor || input.fontFamily !== expected.fontFamily) throw new Error('PDF Composer is not following shared skin tokens');
   const signature = [actual.backgroundColor, actual.borderColor, actual.boxShadow, input.fontFamily];
   probe.remove(); return signature;
  }));
  assert.equal(await editor.innerText(), 'Smoke test public comment', 'live skin changes must preserve the PDF draft');
 }
 assert.equal(new Set(skinSignatures.slice(0,4).map(JSON.stringify)).size, 4);
 assert.deepEqual(skinSignatures[0], skinSignatures[4]);
 console.log('PASS live storage skin switching / shared Composer tokens / draft preservation');
 const editingPage = await page.locator('#pdf-page-0').boundingBox();
 await page.getByRole('button',{name:'Zoom in',exact:true}).click();
 await page.waitForFunction(width => document.querySelector('#pdf-page-0')?.getBoundingClientRect().width > width, editingPage.width);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert.equal(await page.locator('[contenteditable=true]').innerText(), 'Smoke test public comment');
 await page.getByRole('button',{name:'Rotate',exact:true}).click();
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert.equal(await page.locator('[contenteditable=true]').innerText(), 'Smoke test public comment');
 // Restore the view so the existing marker/capture assertions retain their coordinates.
 for (let turn=0;turn<3;turn++) { await page.getByRole('button',{name:'Rotate',exact:true}).click(); await page.locator('#pdf-page-0 .textLayer span').first().waitFor(); }
 await page.getByRole('button',{name:'Zoom out',exact:true}).click();
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.locator('[contenteditable=true]').waitFor({state:'visible'});
 assert.equal(await page.locator('[contenteditable=true]').innerText(), 'Smoke test public comment');
 console.log('PASS open Composer survives zoom / all quarter rotations / geometry updates');
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#lumen-pdf-overlay')?.shadowRoot?.querySelector('.card'));
 assert.equal(lenses.length,1);assert.equal(lenses[0].anchor.kind,'pdf-document');
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 await page.screenshot({path:join(scratch,'published.png')});
 console.log('PASS select / compose / publish / marker / reused card');
 await page.keyboard.press('Escape');
 const before=await page.locator('#pdf-page-0').boundingBox();
 await page.getByRole('button',{name:'Zoom in',exact:true}).click();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 const after=await page.locator('#pdf-page-0').boundingBox();assert(after.width>before.width);
 await page.getByRole('button',{name:'Rotate',exact:true}).click();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 console.log('PASS zoom / rotation anchor restoration');
 await page.getByRole('spinbutton',{name:'Page number'}).fill('3'); await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');
 await page.locator('#pdf-page-2 .textLayer span').first().waitFor(); await page.locator('#pdf-page-2 .textLayer span').first().scrollIntoViewIfNeeded();
 await page.evaluate(()=>{const node=document.querySelector('#pdf-page-2 .textLayer span').firstChild;const r=document.createRange();r.setStart(node,8);r.setEnd(node,25);getSelection().removeAllRanges();getSelection().addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 await page.getByRole('button',{name:'Leave a Lens',exact:true}).click();
 await page.locator('[contenteditable=true]').fill('CropBox and intrinsic rotation comment');await page.getByRole('button',{name:'Publish',exact:true}).click();
 await page.locator('#pdf-page-2 .pdf-marker').first().waitFor();
 assert.equal(lenses.length,2);assert.equal(lenses[1].anchor.pdf.pageIndex,2);
 assert(lenses[1].anchor.pdf.rects.every(r=>Number.isFinite(r.x)&&r.width>0&&r.height>0));
 await page.keyboard.press('Escape');
 console.log('PASS CropBox / intrinsic plus user rotation capture');
 const snapshotsBefore = calls.filter(call => call.path === '/api/lenses' && call.method === 'GET').length;
 assert.equal(snapshotsBefore, 1, 'initial subscription uses one room snapshot and publish does not refetch it');
 const remote = { ...lenses[0], id:'01PDFREMOTE0000000000000000', body:'Remote comment', createdAt:Date.now() };
 lenses.push(remote); broadcast({ type:'lens_created', lens:{id:remote.id} });
 await page.getByRole('button',{name:'Lenses (3)',exact:true}).waitFor();
 let releaseLookup; lookupGate = new Promise(resolve => { releaseLookup = resolve; });
 const lookupBegan = new Promise(resolve => { lookupStarted = resolve; });
 remote.body = 'Repaired remote comment'; broadcast({ type:'lens_anchor_updated', lens:{id:remote.id} });
 await lookupBegan;
 assert(calls.filter(call => call.path === '/api/lenses/' + remote.id).length >= 2);
 lenses.pop(); broadcast({type:'lens_deleted',lensId:remote.id});
 await page.getByRole('button',{name:'Lenses (2)',exact:true}).waitFor();
 releaseLookup(); await page.waitForTimeout(200);
 assert(await page.getByRole('button',{name:'Lenses (2)',exact:true}).isVisible(), 'stale lookup must not resurrect a deleted Lens');
 assert.equal(calls.filter(call => call.path === '/api/lenses' && call.method === 'GET').length, snapshotsBefore, 'events must not refetch the complete room');
 console.log('PASS single snapshot / personalized item events / delete-vs-lookup race');
 await page.getByRole('button',{name:/Lenses \(/}).click();
 assert((await page.locator('.pdf-lens-list').innerText()).includes('Text anchor verified'));
 await page.getByRole('spinbutton',{name:'Page number'}).fill('8'); await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');
 await page.locator('#pdf-page-7 .pdf-page-note').waitFor();
 await page.waitForFunction(()=>!document.querySelector('#pdf-page-0 .textLayer'));
 assert((await page.locator('.pdf-lens-list').innerText()).includes('Page not loaded yet'));
 await page.locator('.pdf-lens-row > button').first().click();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 console.log('PASS offscreen pending / remount / scanned-page notice');
 const snapshotsBeforeReopen = calls.filter(call => call.path === '/api/lenses' && call.method === 'GET').length;
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 assert(calls.filter(call => call.path === '/api/lenses' && call.method === 'GET').length > snapshotsBeforeReopen, 'reopened document must automatically load its Lens room');
 assert.equal(await page.getByRole('button',{name:'Enable public Lens',exact:true}).count(),0);
 console.log('PASS same-byte reopen / automatic room load / restored Lens');
 await page.getByRole('textbox',{name:'Public PDF URL',exact:true}).fill(apiBase + '/fixture.pdf');
 await page.getByRole('button',{name:'Open URL',exact:true}).click();
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 console.log('PASS public URL loading / explicit no-range fallback');
 assert((await page.locator('body').innerText()).includes('does not support byte ranges'));
 await page.getByRole('textbox',{name:'Public PDF URL',exact:true}).fill(apiBase + '/large.pdf');
 await page.getByRole('button',{name:'Open URL',exact:true}).click();
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert.equal(await page.getByRole('spinbutton',{name:'Page number'}).getAttribute('max'), '600');
 assert(await page.locator('.pdf-page').count() < 10, 'long document must not mount all page components');
 await page.getByRole('spinbutton',{name:'Page number'}).fill('600'); await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');
 await page.locator('#pdf-page-599 .textLayer span').first().waitFor();
 assert(await page.locator('.pdf-page').count() < 10);
 assert(largeTransferred < 2 * 1024 * 1024, `range loading transferred ${largeTransferred} bytes of ${largePdf.length}`);
 console.log(`PASS >50 MiB / >500 pages / bounded DOM / direct last-page seek (${largeTransferred} bytes fetched of ${largePdf.length})`);
 // Region Lens uses the same Composer without a text layer.
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.getByRole('spinbutton',{name:'Page number'}).fill('8'); await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');
 await page.locator('#pdf-page-7 .pdf-page-note').waitFor();
 async function publishRegion(pageIndex, body, verifyDraft = false) {
  const b=await page.locator(`#pdf-page-${pageIndex}`).boundingBox();
  const x=Math.max(24,b.x+80),y=Math.max(260,b.y+90);
  await page.keyboard.down('Alt');await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+140,y+90,{steps:8});await page.mouse.up();await page.keyboard.up('Alt');
  await page.locator('[contenteditable=true]').fill(body);
  if(verifyDraft) {
   await page.evaluate(()=>{window.restoreRegionStorage=chrome.storage.local.set.bind(chrome.storage.local);chrome.storage.local.set=async values=>{if(Object.keys(values).some(key=>key.startsWith('lumen.composerDraft.')))throw Error('region storage full');return window.restoreRegionStorage(values);};});
   await page.locator('input[type=file]').setInputFiles(fixture);
   await page.getByText('Document replacement was cancelled;', {exact:false}).waitFor();
   assert.equal(await page.locator('[contenteditable=true]').innerText(),body);
   await page.evaluate(()=>{chrome.storage.local.set=window.restoreRegionStorage;});
  }
  await page.getByRole('button',{name:'Publish',exact:true}).click();
  await page.getByRole('button',{name:'Close region Lens',exact:true}).waitFor();
  const lens=lenses.at(-1);assert.equal(lens.anchor.kind,'region');assert.equal(lens.anchor.region.target.pageIndex,pageIndex);assert.equal(lens.anchor.pdf,undefined);
  await page.getByRole('button',{name:'Close region Lens',exact:true}).click();return lens;
 }
 const scanRegion=await publishRegion(7,'A Lens on a scanned score region',true);
 await page.getByRole('button',{name:'Zoom in',exact:true}).click();await page.locator('#pdf-page-7 .pdf-page-note').waitFor();
 await page.getByRole('spinbutton',{name:'Page number'}).fill('8');await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');
 await page.locator('.region-lens-marker').waitFor();
 const rectBefore=await page.locator('.region-lens-outline').first().boundingBox();
 await page.getByRole('button',{name:'Rotate',exact:true}).click();await page.locator('#pdf-page-7 .pdf-page-note').waitFor();await page.getByRole('spinbutton',{name:'Page number'}).fill('8');await page.getByRole('spinbutton',{name:'Page number'}).press('Enter');await page.locator('.region-lens-marker').waitFor();
 await page.waitForFunction(({width,height})=>{const r=document.getElementById('lumen-pdf-overlay').shadowRoot.querySelector('.region-lens-outline')?.getBoundingClientRect();return r&&Math.abs(r.width-height)<2&&Math.abs(r.height-width)<2;},rectBefore);
 await page.locator('input[type=file]').setInputFiles(fixture);await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.getByRole('button',{name:/^Lenses \(/}).click();
 await page.getByRole('button',{name:'Page 8: Region',exact:true}).click();
 await page.locator('#pdf-page-7 .pdf-page-note').waitFor();await page.locator('.region-lens-marker').waitFor();
 assert((await page.locator('.card').innerText()).includes(scanRegion.body));
 await page.getByRole('button',{name:'Close region Lens',exact:true}).click();
 await page.getByRole('button',{name:/^Lenses \(/}).click();
 console.log('PASS scan-only region publishing / zoom / rotation reprojection / persisted PDF list jump');
 await page.evaluate(() => chrome.storage.local.remove(['lumen.token','lumen.user']));
 await page.waitForFunction(() => document.querySelector('[aria-label="Public Lens notice"]')?.textContent.includes('Sign in from'));
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.waitForFunction(() => document.querySelector('.pdf-toolbar')?.textContent.includes('Lenses ('));
 await selectSingle(); await page.getByRole('button',{name:'Leave a Lens',exact:true}).click();
 await page.getByRole('switch',{name:'Posting with your account',exact:true}).waitFor();
 await page.locator('[contenteditable=true]').fill('Unsigned draft');
 const postsBefore = calls.filter(call => call.path === '/api/lenses' && call.method === 'POST').length;
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await page.getByText('Sign in from the extension popup to publish. Your draft is kept.',{exact:true}).waitFor();
 assert.equal(calls.filter(call => call.path === '/api/lenses' && call.method === 'POST').length, postsBefore);
 assert.equal(await page.locator('[contenteditable=true]').innerText(),'Unsigned draft');
 await page.evaluate(() => chrome.storage.local.set({'lumen.token':'isolated-test-token','lumen.user':{userId:'tester',handle:'tester'}}));
 await page.getByRole('switch',{name:'Posting as @tester',exact:true}).waitFor();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 assert.equal(await page.locator('[contenteditable=true]').innerText(),'Unsigned draft');
 await page.waitForFunction(async () => Object.values(await chrome.storage.local.get(null)).some(value => value?.body === 'Unsigned draft'));
 console.log('PASS unsigned reading / distinct sign-in copy / blocked publish / automatic sign-in room load / preserved draft');
 await page.evaluate(() => {
  window.restoreDraftStorage = chrome.storage.local.set.bind(chrome.storage.local);
  chrome.storage.local.set = async values => {
   if (Object.keys(values).some(key => key.startsWith('lumen.composerDraft.'))) throw Error('storage full');
   return window.restoreDraftStorage(values);
  };
 });
 await page.locator('[contenteditable=true]').fill('Unsaved replacement draft');
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.getByText('Document replacement was cancelled;', {exact:false}).waitFor();
 const replacementError = await page.locator('[role=alert]').innerText();
 assert(replacementError.includes('current document is kept') && replacementError.includes('storage full'));
 assert.equal(await page.locator('[contenteditable=true]').innerText(),'Unsaved replacement draft');
 assert.equal(await page.locator('#pdf-page-0').count(),1);
 await page.evaluate(() => { chrome.storage.local.set = window.restoreDraftStorage; });
 console.log('PASS replacement flush failure cancels replacement / retains current document and draft / explains reason');
 await page.locator('input[type=file]').setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a PDF')});
 await page.locator('[role=alert]').waitFor();
 assert((await page.locator('[role=alert]').innerText()).includes('PDF'));
 await assertCenteredLocalPicker(1200, 900);
 console.log('PASS invalid-document error / replaced document cleanup');
 if(process.env.LUMEN_PDF_SAMPLE) {
  await page.locator('input[type=file]').setInputFiles(process.env.LUMEN_PDF_SAMPLE);
  await page.locator('#pdf-page-0 .pdf-page-note').waitFor({timeout:30000});
  assert.equal(await page.locator('#pdf-page-0 .textLayer span').count(),0);
  await publishRegion(0,'Local scanned PDF region acceptance');
  assert(lenses.at(-1).target.pageCount>0);
  console.log(`PASS local ${lenses.at(-1).target.pageCount}-page scanned sample / region Lens with zero text / local-only bytes`);
 }
 assert.equal(logs.filter(l=>l.startsWith('ERROR')).length,0,JSON.stringify(logs));
 assert.equal(logs.filter(l=>l.includes('socket error')).length,0,JSON.stringify(logs));
 console.log('BROWSER LOGS',JSON.stringify(logs));console.log('ALL SMOKE ASSERTIONS PASSED');
} catch(e) {console.log('FAIL LOGS',logs);if(context){for(const p of context.pages()){console.log('PAGE',p.url(),await p.locator('body').innerText({timeout:1000}).catch(()=>''));await p.screenshot({path:join(scratch,'failure.png')}).catch(()=>{});}}throw e;} finally {await context?.close();for (const socket of sockets) socket.destroy(); api.closeAllConnections(); api.close();}





