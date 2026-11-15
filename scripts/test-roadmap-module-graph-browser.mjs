import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "roadmap-graph-browser-"));
let browser, child;
try {
  for (const project of ["alpha", "beta", "large"]) {
    mkdirSync(join(fixture, project, "docs", "roadmap"), { recursive: true });
    copyFileSync(join(root, "docs/roadmap.html"), join(fixture, project, "docs/roadmap.html"));
  }
  const code =     'import { createRoadmapStore } from ' + JSON.stringify(join(root,"apps/roadmap-studio/src/roadmap/store.ts")) + ';' +
    'import { createRoadmapHandler } from ' + JSON.stringify(join(root,"apps/roadmap-studio/src/http.ts")) + ';' +
    'import { discoverRoadmapProjects } from ' + JSON.stringify(join(root,"apps/roadmap-studio/src/projects.ts")) + ';' +
    'import { scenario, consume, moduleRecord } from ' + JSON.stringify(join(root,"apps/roadmap-studio/test/fixtures/module-contracts.ts")) + ';' +
    'const store=createRoadmapStore(' + JSON.stringify(join(fixture,"alpha/docs")) + ');' +
    'store.create({id:"sample",title:"Sample",summary:"Graph fixture",status:"now"});' +
    'const {modules,input}=scenario();for(const m of modules)m.projectId="alpha";input.projectId="alpha";' +
    'consume(modules[0],"editor");consume(modules[1],"missing");' +
    'const archived=moduleRecord("archived","alpha");archived.lifecycle="archived";modules.push(archived);consume(modules[1],"archived");' +
    'consume(modules[1],"schema","schema-second");consume(modules[1],"schema","schema-third");consume(modules[2],"archived","skip-layer");consume(modules[0],"schema","self-loop");' +
    'for(const m of modules)store.modules.create("alpha",m);store.modules.analyze("alpha",input);' +
    'const saved=store.modules.get("alpha","schema");store.modules.replace("alpha","schema",{...saved.module,responsibility:"Updated schema responsibility"},saved.revision);' +
    'const large=createRoadmapStore(' + JSON.stringify(join(fixture,"large/docs")) + ');for(let i=0;i<45;i++){const m=moduleRecord("module-"+String(i).padStart(2,"0"),"large");if(i<30)consume(m,"module-"+String(i+1).padStart(2,"0"));if(i===0)for(let k=31;k<=40;k++)consume(m,"module-"+k);if(i===1)consume(m,"module-15","skip-layer");large.modules.create("large",m);}' +
    'const projects=discoverRoadmapProjects(' + JSON.stringify(fixture) + ');const handler=createRoadmapHandler(projects[0].store,projects[0].docsRoot,projects);console.log(Bun.serve({hostname:"127.0.0.1",port:0,fetch:handler}).port);';
  child = spawn("bun", ["-e", code], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  const port = await new Promise((resolvePort, reject) => {
    child.stdout.on("data", chunk => { output += chunk; if (output.includes("\n")) resolvePort(Number(output.trim())); });
    child.once("exit", status => reject(new Error("Fixture exited: " + status)));
    setTimeout(() => reject(new Error("Fixture startup timed out")), 15000).unref();
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [], requests = []; page.on("pageerror", error => errors.push(error.message)); page.on('request', request => requests.push(request.url()));
  const base = "http://127.0.0.1:" + port;
  await page.goto(base + "/roadmap.html?project=alpha");
  await page.locator('[data-graph-open]').waitFor();
  assert.ok((await page.locator('.module-graph').boundingBox()).height < 100, 'Collapsed entry stays compact');
  assert.equal(await page.locator('.graph-canvas').isVisible(), false);
  assert.equal(requests.some(url=>url.includes('/roadmap-assets/')),false,'Canvas bundle loads only when opened');
  await page.locator('[data-graph-open]').click();
  await page.locator('.graph-node[data-id="schema"]').waitFor();
  assert.equal(await page.locator('.graph-node').count(), 5);
  assert.ok((await page.locator('.module-graph').innerText()).includes('Declared-only'));
  assert.equal(await page.locator('.graph-detail').count(), 0, 'No empty detail column');
  const bundled=page.locator('.graph-link[data-graph-consumer="editor"][data-graph-provider="schema"]');
  assert.equal(await bundled.count(),1,'Multiple contracts use one visual connection');
  assert.equal(await bundled.getAttribute('data-graph-dependency-count'),'3');
  assert.equal(await bundled.locator('.graph-link-count').textContent(),'×3');
  assert.equal(await page.locator('.graph-edge[marker-end]').count(),0,'No stacked endpoint arrow markers');
  async function checkRouting() {
    await page.locator('.react-flow__edge').first().waitFor();
    const crossings=await page.evaluate(()=>{
      const nodes=[...document.querySelectorAll('.react-flow__node')].map(n=>n.getBoundingClientRect());
      const problems=[];
      for(const path of document.querySelectorAll('.graph-edge')){
        const length=path.getTotalLength(), matrix=path.getScreenCTM();
        for(let distance=2;distance<length-2;distance+=3){
          const p=path.getPointAtLength(distance).matrixTransform(matrix);
          if(nodes.some(n=>p.x>n.left+2&&p.x<n.right-2&&p.y>n.top+2&&p.y<n.bottom-2)){problems.push('wire crosses a node');break;}
        }
      }
      return problems;
    });
    assert.deepEqual(crossings,[],'ELK routes avoid node bodies');
  }
  await checkRouting();
  await page.keyboard.press('Tab'); await bundled.locator('xpath=..').focus();
  assert.equal(await bundled.locator('.graph-direction').evaluate(el=>getComputedStyle(el).opacity),'1','Focus reveals a small direction cue');
  const wirePoint=await bundled.locator('.graph-edge').evaluate(path=>{const point=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM());return {x:point.x,y:point.y};});
  await page.mouse.click(wirePoint.x,wirePoint.y);
  await page.locator('.graph-contract-list').waitFor();
  assert.equal(await page.locator('.graph-contract-list button').count(),3,'Bundle preserves access to every original dependency');
  await page.locator('.graph-contract-list [data-graph-edge="editor/schema-shape"]').click();
  assert.ok((await page.locator('.graph-detail').innerText()).includes('Check editor compatibility'));
  await page.locator('[data-graph-dismiss]').click();
  await page.locator('[data-graph-fit]').click();
  for (let i=0;i<16;i++) { const previous=await page.evaluate(()=>document.activeElement.outerHTML.slice(0,160)); await page.keyboard.press('Tab'); assert.ok(await page.locator('.graph-workspace').evaluate(el=>el.contains(document.activeElement)), 'Modal contains keyboard focus '+JSON.stringify({i,previous,after:await page.evaluate(()=>document.activeElement.outerHTML.slice(0,160))})); }
  if (process.env.ROADMAP_GRAPH_SCREENSHOT) await page.screenshot({path:process.env.ROADMAP_GRAPH_SCREENSHOT.replace('.png','-overview.png')});
  await page.locator('.graph-list summary').click();
  assert.ok((await page.locator('.graph-relations').innerText()).includes('cycle'));
  assert.ok((await page.locator('.graph-relations').innerText()).includes('missing-provider'));
  assert.ok((await page.locator('.graph-relations').innerText()).includes('archived-provider'));
  await page.locator('.graph-list summary').click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const camera = () => page.locator('.react-flow__viewport').getAttribute('style');
  const zoomLevel = () => page.locator('[data-graph-scale]').innerText().then(parseFloat);
  const fitted = await camera();
  const initialZoom = await zoomLevel();
  await page.locator('[data-graph-zoom-in]').click();
  assert.ok(await zoomLevel() > initialZoom);
  await page.locator('[data-graph-zoom-out]').click();
  assert.ok(Math.abs(await zoomLevel()-initialZoom) <= 1, `Zoom in/out: ${initialZoom} -> ${await zoomLevel()}`);
  for (let i=0;i<12;i++) await page.locator('[data-graph-zoom-in]').click();
  assert.equal(await zoomLevel(),200,'Manual zoom has an upper bound');
  for (let i=0;i<18;i++) await page.locator('[data-graph-zoom-out]').click();
  assert.equal(await zoomLevel(),20,'Manual zoom has a lower bound');
  await page.locator('[data-graph-fit]').click();
  const canvas = await page.locator('.graph-canvas').boundingBox();
  const pointer = {x:Math.round(canvas.x+canvas.width*.3), y:Math.round(canvas.y+canvas.height*.7)};
  await page.mouse.move(pointer.x,pointer.y);
  const beforeWheel = await page.evaluate(() => ({...graphSelection.camera}));
  await page.mouse.wheel(0,-240);
  await page.waitForFunction(scale => graphSelection.camera.scale > scale, beforeWheel.scale);
  const afterWheel = await page.evaluate(() => ({...graphSelection.camera}));
  assert.ok(Math.abs((pointer.x-canvas.x-1-beforeWheel.x)/beforeWheel.scale-(pointer.x-canvas.x-1-afterWheel.x)/afterWheel.scale)<.1, 'Wheel zoom stays anchored under pointer '+JSON.stringify({beforeWheel,afterWheel,pointer,canvas}));
  await page.mouse.move(canvas.x+40,canvas.y+canvas.height-40);
  const beforeDrag=await camera();
  await page.mouse.down(); await page.mouse.move(canvas.x+100,canvas.y+canvas.height-65,{steps:4}); await page.mouse.up();
  assert.notEqual(await camera(),beforeDrag,'Drag pans canvas');
  await page.locator('.graph-canvas').focus(); await page.keyboard.press('ArrowRight');
  await page.keyboard.press('0');
  await page.waitForFunction(value=>document.querySelector('.react-flow__viewport').getAttribute('style')===value,fitted);
  await page.locator('[data-graph-zoom-in]').click();
  const selectedView = await camera();
  const node = page.locator('.graph-node[data-id="schema"]');
  await node.focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(value=>document.querySelector('.react-flow__viewport')?.getAttribute('style')===value,selectedView);
  let backgroundRequests=0;
  const countBackground=()=>backgroundRequests++;
  page.on('request',countBackground);
  await page.evaluate(()=>refreshInBackground());
  page.off('request',countBackground);
  assert.equal(backgroundRequests,0,'Background refresh leaves open workspace intact');
  await page.waitForFunction(value=>document.querySelector('.react-flow__viewport')?.getAttribute('style')===value,selectedView);
  assert.ok((await page.locator('.graph-detail').innerText()).includes('Updated schema responsibility'));
  await page.locator('[data-graph-fit]').click();
  const fittedDrawer=await page.locator('.graph-detail').boundingBox();
  assert.ok((await page.locator('.graph-node').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right))).every(right=>right<fittedDrawer.x), 'Explicit fit keeps nodes clear of the detail drawer');
  const fittedSelection=await camera();
  await page.locator('.graph-node[data-id="schema"]').focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(value=>document.querySelector('.react-flow__viewport')?.getAttribute('style')===value,fittedSelection);
  if (process.env.ROADMAP_GRAPH_SCREENSHOT) await page.screenshot({path:process.env.ROADMAP_GRAPH_SCREENSHOT.replace('.png','-detail.png')});
  await page.locator('[data-graph-focus]').click();
  assert.ok(await page.locator('.graph-node[data-id="editor"]').count(), 'Focus includes consumers');
  assert.ok(await page.locator('.graph-node[data-id="schema"]').count(), 'Focus includes provider');
  await page.locator('[data-graph-expand]').click();
  assert.ok(await page.locator('.graph-node[data-id="missing"]').count(), 'Expand includes next hop');
  await page.locator('.graph-node[data-id="missing"]').focus();
  await page.keyboard.press('Enter');
  assert.ok((await page.locator('.graph-detail').innerText()).includes('Missing provider declaration'));
  await page.locator('[data-graph-overview]').click();
  await page.locator('.graph-list summary').click();
  await page.locator('.graph-relations [data-graph-edge="editor/schema-shape"]').click();
  assert.ok((await page.locator('.graph-detail').innerText()).includes('Check editor compatibility'));
  assert.ok((await page.locator('.graph-detail').innerText()).includes('schema public promise'));
  const select = page.locator('[data-graph-report]');
  const reportId = await select.locator('option').nth(1).getAttribute('value');
  const overlayView=await camera();
  await select.selectOption(reportId);
  await page.getByText(/STALE declarations/).waitFor();
  await page.waitForFunction(value=>document.querySelector('.react-flow__viewport')?.getAttribute('style')===value,overlayView);
  assert.ok(await page.locator('.module-flow-node.affected').count() > 0);
  await page.locator('.graph-edge.affected').first().waitFor();
  assert.ok((await page.locator('.graph-detail').innerText()).includes('consumer-review'));
  await page.locator('[data-graph-filter]').fill('editor');
  assert.equal(await page.locator('.graph-node').count(), 5, 'Search preserves full graph');
  assert.equal(await page.locator('.module-flow-node.match').count(), 1);
  await page.waitForFunction(()=>{
    const node=document.querySelector('.module-flow-node.match')?.getBoundingClientRect(),canvas=document.querySelector('.graph-canvas').getBoundingClientRect();
    return node&&Math.abs((node.x+node.width/2)-(canvas.x+canvas.width/2))<3;
  },null,{timeout:5000}).catch(async error=>{console.log(await page.evaluate(()=>({camera:graphSelection.camera,node:document.querySelector('.module-flow-node.match')?.getBoundingClientRect().toJSON(),canvas:document.querySelector('.graph-canvas').getBoundingClientRect().toJSON()})));throw error;});
  await page.locator('[data-graph-filter]').fill('no-such-module');
  assert.ok((await page.locator('[data-graph-counts]').innerText()).includes('0 search matches'));
  await page.locator('[data-graph-filter]').fill('');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, JSON.stringify(await page.locator("body *").evaluateAll(elements => elements.filter(el => el.getBoundingClientRect().right > innerWidth && !el.closest(".graph-canvas")).map(el => ({tag:el.tagName,cls:el.className,width:el.getBoundingClientRect().width})).slice(0,12))));
    await page.locator('.graph-relations [data-graph-edge="editor/schema-shape"]').focus();
    await page.keyboard.press('Enter');
    assert.ok((await page.locator('.graph-detail').innerText()).includes('schema public promise'));
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.graph-workspace').isVisible(),false);
  assert.equal(await page.locator('[data-graph-open]').evaluate(el=>el===document.activeElement),true,'Escape restores trigger focus');
  await page.locator('#project-nav [data-project-id="beta"]').click();
  await page.locator('[data-graph-open]').click();
  await page.getByText(/No module declarations yet/).waitFor();
  assert.equal(await page.locator('.graph-node').count(), 0);
  assert.ok((await page.locator('[data-graph-report-status]').innerText()).includes('No advisory overlay'));
  await page.locator('[data-graph-close]').click();
  await page.locator('#project-nav [data-project-id="alpha"]').click();
  await page.locator('[data-graph-open]').click();
  await page.locator('.graph-node').first().waitFor();
  assert.equal(await page.locator('[data-graph-filter]').inputValue(), '');
  await page.locator('[data-graph-close]').click();
  await page.locator('.project-nav-item[data-project-id="large"]').click();
  await page.locator('[data-graph-open]').click();
  await checkRouting();
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:1000});
    await page.locator('[data-graph-fit]').click();
    assert.equal(await page.locator('.graph-node').count(),45);
    const bounds=await page.locator('.graph-canvas').boundingBox();
    const rects=await page.locator('.graph-node').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));
    assert.ok(rects.every(r=>r.x>=bounds.x && r.y>=bounds.y && r.right<=bounds.x+bounds.width && r.bottom<=bounds.y+bounds.height),'Fit includes every large-graph node');
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('[data-graph-fit]').click();
  if (process.env.ROADMAP_GRAPH_SCREENSHOT) await page.screenshot({path:process.env.ROADMAP_GRAPH_SCREENSHOT});
  await page.locator('[data-graph-close]').click();
  await page.locator('.project-nav-item[data-project-id="alpha"]').click();
  await page.route('**/api/roadmap/modules/graph?*', route => route.fulfill({status:503,body:'Unavailable'}));
  await page.reload();
  await page.getByText('Graph unavailable. The module API could not be loaded.').waitFor();
  assert.equal(await page.locator('[data-feature-id="sample"]').count(), 1);
  await page.unroute('**/api/roadmap/modules/graph?*');
  await page.route('**/roadmap-assets/canvas.js*',route=>route.fulfill({status:503,body:'Unavailable'}));
  await page.reload();
  await page.locator('[data-graph-open]').click();
  await page.getByRole('alert').filter({hasText:'Graph canvas could not load'}).waitFor();
  await page.locator('.graph-list summary').click();
  assert.ok(await page.locator('.graph-relations button').count()>0,'Accessible declarations survive canvas load failure');
  await page.locator('[data-graph-close]').click();
  await page.unroute('**/roadmap-assets/canvas.js*');
  await page.locator('[data-graph-open]').click();
  await page.locator('.react-flow__edge').first().waitFor();
  assert.equal(requests.filter(url=>!url.startsWith(base)).length,0,'No CDN or cross-origin runtime assets');
  assert.deepEqual(errors, []);
  console.log('Graph browser checks passed: React Flow with ELK, bundled contracts, port/route geometry (skip layers/cycles/self-loops/high degree), contextual direction, compact entry, modal/focus, zoom/pan/fit, preserved view, neighborhoods, search, 45-node overview, stale overlays, mobile and project/error states.');
} finally {
  if (browser) await browser.close();
  if (child) child.kill();
  rmSync(fixture, { recursive: true, force: true });
}
