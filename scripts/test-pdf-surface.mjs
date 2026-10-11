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
 context=await chromium.launchPersistentContext(join(scratch,'profile'),{headless:true,channel:"chromium",ignoreDefaultArgs:["--disable-extensions"],...(process.env.LUMEN_CHROMIUM_EXECUTABLE ? { executablePath: process.env.LUMEN_CHROMIUM_EXECUTABLE } : {}),args:[`--disable-extensions-except=${join(scratch,'extension')}`,`--load-extension=${join(scratch,'extension')}`],viewport:{width:1200,height:900}});
 console.log('LAUNCHED'); context.setDefaultTimeout(15000); const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:15000}); console.log('WORKER',worker.url());
 const id=new URL(worker.url()).host;
 const page=await context.newPage();page.on('pageerror',e=>logs.push('ERROR '+e.stack));page.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(m.type()+' '+m.text());});
 await page.goto(`chrome-extension://${id}/pdf.html`);
 await page.evaluate(()=>chrome.storage.local.set({'lumen.token':'isolated-test-token','lumen.readingMode':'full','lumen.user':{userId:'tester',handle:'tester'}}));
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 await page.waitForFunction(()=>document.querySelector('#pdf-page-0 .textLayer')?.textContent?.includes('hello'));
 assert.equal(calls.filter(c=>c.path.startsWith('/api')||c.path==='/ws').length,0,'no Lens networking before consent');
 console.log('PASS local render / no backend requests before consent');
 await page.getByRole('button',{name:'Enable public Lens',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Join public Lens',exact:true}).isDisabled(),true);
 await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Join public Lens',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.pdf-toolbar')?.textContent.includes('Leave public Lens'));
 async function selectSingle(){
  await page.evaluate(()=>{const node=document.querySelector('#pdf-page-0 .textLayer span').firstChild;const r=document.createRange();r.setStart(node,8);r.setEnd(node,25);const s=getSelection();s.removeAllRanges();s.addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 }
 // Verify multi-line capture and single-page enforcement before publishing.
 await page.evaluate(()=>{const spans=document.querySelectorAll('#pdf-page-0 .textLayer span');const r=document.createRange();r.setStart(spans[0].firstChild,8);r.setEnd(spans[1].firstChild,18);getSelection().removeAllRanges();getSelection().addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 await page.getByRole('button',{name:'Leave a Lens',exact:true}).waitFor();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.evaluate(()=>{const r=document.createRange();r.setStart(document.querySelector('#pdf-page-0 .textLayer span').firstChild,8);r.setEnd(document.querySelector('#pdf-page-1 .textLayer span').firstChild,18);getSelection().removeAllRanges();getSelection().addRange(r);document.querySelector('.pdf-pages').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));});
 assert.equal(await page.getByRole('button',{name:'Leave a Lens',exact:true}).count(),0);
 assert((await page.locator('.pdf-message').innerText()).includes('single page'));
 console.log('PASS multiline selection / cross-page rejection');
 await selectSingle();await page.getByRole('button',{name:'Leave a Lens',exact:true}).click();
 await page.locator('[contenteditable=true]').fill('Smoke test public comment');await page.getByRole('button',{name:'Publish',exact:true}).click();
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
 const count=calls.length;
 await page.locator('input[type=file]').setInputFiles(fixture);
 await page.locator('#pdf-page-0 .textLayer span').first().waitFor();
 assert(await page.getByRole('button',{name:'Enable public Lens',exact:true}).isVisible());
 await page.waitForTimeout(200);assert.equal(calls.length,count,'opening identical document must reset consent');
 await page.getByRole('button',{name:'Enable public Lens',exact:true}).click();
 assert.equal(await page.getByRole('checkbox').isChecked(),false);
 await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Join public Lens',exact:true}).click();
 await page.locator('#pdf-page-0 .pdf-marker').first().waitFor();
 console.log('PASS same-byte reopen / reset consent / restored Lens');
 await page.getByRole('button',{name:'Leave public Lens',exact:true}).click();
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
 await page.locator('input[type=file]').setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a PDF')});
 await page.locator('[role=alert]').waitFor();
 assert((await page.locator('[role=alert]').innerText()).includes('PDF'));
 console.log('PASS invalid-document error / replaced document cleanup');
 assert.equal(logs.filter(l=>l.startsWith('ERROR')).length,0,JSON.stringify(logs));
 assert.equal(logs.filter(l=>l.includes('socket error')).length,0,JSON.stringify(logs));
 console.log('BROWSER LOGS',JSON.stringify(logs));console.log('ALL SMOKE ASSERTIONS PASSED');
} catch(e) {console.log('FAIL LOGS',logs);if(context){for(const p of context.pages()){console.log('PAGE',p.url(),await p.locator('body').innerText().catch(()=>''));await p.screenshot({path:join(scratch,'failure.png')}).catch(()=>{});}}throw e;} finally {await context?.close();for (const socket of sockets) socket.destroy(); api.closeAllConnections(); api.close();}





