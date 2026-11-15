import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createRoadmapStore } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";
import { createRoadmapProject } from "../src/projects.ts";
import { scenario, moduleRecord } from "./fixtures/module-contracts.ts";
const roots: string[] = [];
function setup() { const root = mkdtempSync(join(tmpdir(), "roadmap-module-store-")); roots.push(root); return {root, store: createRoadmapStore(join(root, "docs"))}; }
afterEach(() => { for (const root of roots.splice(0)) { const target = resolve(root); if (!target.startsWith(resolve(tmpdir()) + sep) || !target.includes("roadmap-module-store-")) throw new Error("Invalid test cleanup path"); rmSync(target, {recursive: true, force: true}); } });

test("module storage survives restart, supports archive/restore and requires exact revisions", () => {
 const {root, store} = setup(); const m = moduleRecord("schema");
 const created = store.modules.create("fixture", m);
 expect(() => store.modules.create("fixture", m)).toThrow("already exists");
 expect(createRoadmapStore(join(root,"docs")).modules.get("fixture", m.id)).toEqual(created);
 const archived = store.modules.replace("fixture", m.id, {...m, lifecycle:"archived"}, created.revision);
 expect(store.modules.list("fixture").items).toEqual([]);
 expect(store.modules.list("fixture", true).items[0].lifecycle).toBe("archived");
 expect(() => store.modules.replace("fixture", m.id, m, created.revision)).toThrow("changed");
 expect(() => store.modules.replace("fixture", m.id, m, "*")).toThrow("changed");
 expect(store.modules.replace("fixture", m.id, m, archived.revision).module.lifecycle).toBe("active");
});
test("shared writer lock protects module mutations and report creation", () => {
 const {root, store} = setup(); const {modules,input} = scenario();
 store.modules.create("fixture", modules[0]);
 mkdirSync(join(root,"docs/roadmap/.write-lock"));
 expect(() => store.modules.create("fixture", modules[1])).toThrow("busy");
 expect(() => store.modules.analyze("fixture", input)).toThrow("busy");
});
test("module identities, project isolation and paths cannot be redirected", () => {
 const {store} = setup(); const m = moduleRecord("schema");
 expect(() => store.modules.create("other", m)).toThrow("project");
 expect(() => store.modules.get("fixture", "../escape")).toThrow();
 expect(() => store.modules.list("../escape")).toThrow();
 store.modules.create("fixture", m);
 expect(store.modules.list("other").items).toEqual([]);
 expect(() => store.modules.analyze("other", scenario().input)).toThrow("project");
 expect(() => store.modules.replace("fixture", m.id, {...m,id:"other"}, "r1")).toThrow("id cannot");
});
test("reports are durable, idempotent and independent of Features", () => {
 const {root,store} = setup(); const {modules,input} = scenario();
 for (const m of modules) store.modules.create("fixture",m);
 const a = store.modules.analyze("fixture",input,store.modules.list("fixture").revision);
 const b = store.modules.analyze("fixture",input);
 expect(b).toEqual(a);
 expect(a.brief.mode).toBe("advisory");
 expect(a.brief.findings.some(f => f.kind === "consumer-review" && f.moduleId === "editor")).toBe(true);
 expect(store.modules.listAnalyses("fixture").map(r=>r.id)).toEqual([a.id]);
 expect(createRoadmapStore(join(root,"docs")).modules.getAnalysis("fixture",a.id)).toEqual(a);
 expect(store.modules.listAnalyses("other")).toEqual([]);
});
test("historical reports retain declarations and expose both kinds of staleness", () => {
 const {store} = setup(); const {modules,input} = scenario();
 for (const m of modules) store.modules.create("fixture",m);
 const revision=store.modules.list("fixture").revision;
 const a=store.modules.analyze("fixture",input);
 const original=store.modules.get("fixture","schema");
 store.modules.replace("fixture","schema",{...original.module,responsibility:"New ownership"},original.revision);
 const stale=store.modules.getAnalysis("fixture",a.id,"r2");
 expect(stale.declarationsFreshness).toBe("stale");
 expect(stale.brief.freshness).toBe("stale");
 expect(stale.brief.findings.some(f=>f.kind==="revision-changed")).toBe(true);
 expect(stale.modules.find(m=>m.id==="schema")!.responsibility).toBe("Own schema");
 expect(() => store.modules.analyze("fixture",input,revision)).toThrow("changed");
 const fresh=store.modules.analyze("fixture",input);
 expect(fresh.id).not.toBe(a.id);
 expect(fresh.declarationsFreshness).toBe("current");
});
test("corrupt or mismatched canonical records fail explicitly", () => {
 const {root,store} = setup(); const m=moduleRecord("schema"); store.modules.create("fixture",m);
 const file=join(root,"docs/roadmap/modules/fixture/schema.json");
 writeFileSync(file,"{broken"); expect(() => store.modules.list("fixture")).toThrow("Cannot read");
 writeFileSync(file,JSON.stringify({...m,id:"other"})); expect(() => store.modules.list("fixture")).toThrow("identity mismatch");
});
test("REST exposes module revisions, report replay and strict project selection", async () => {
 const {root}=setup(); const project=createRoadmapProject(root,"fixture");
 const handler=createRoadmapHandler(project.store,project.docsRoot,[project]);
 const call=(path:string, method="GET", body?:unknown, headers:Record<string,string>={}) => handler(new Request(`http://127.0.0.1:4177/api/roadmap/${path}`,{method,headers:{"content-type":"application/json",...headers},...(body === undefined ? {} : {body:JSON.stringify(body)})}));
 expect((await call("modules")).status).toBe(400);
 const {modules,input}=scenario();
 for (const m of modules) expect((await call("modules?project=fixture","POST",m)).status).toBe(201);
 const read=await call("modules/schema?project=fixture"); const original=await read.json();
 expect(read.headers.get("etag")).toBe(original.revision);
 expect((await call("modules/schema?project=fixture","PUT",original.module)).status).toBe(428);
 expect((await call("modules/schema?project=fixture","PUT",original.module,{"if-match":"stale"})).status).toBe(412);
 expect((await call("modules/schema?project=fixture","PUT",original.module,{"if-match":original.revision})).status).toBe(200);
 expect((await call("modules?project=fixture&includeArchived=maybe")).status).toBe(422);
 const report=await call("module-analyses?project=fixture","POST",input); expect(report.status).toBe(201);
 const saved=await report.json();
 expect(await (await call(`module-analyses/${saved.id}?project=fixture`)).json()).toEqual(saved);
 expect((await call("module-analyses?project=fixture","DELETE")).status).toBe(405);
 expect((await call("modules?project=missing")).status).toBe(404);
});
async function mcp(root:string,messages:unknown[]) {
 const child=Bun.spawn([process.execPath,join(import.meta.dir,"../src/mcp.ts"),"--","--projects-root",root],{stdin:"pipe",stdout:"pipe",stderr:"pipe"});
 child.stdin.write(messages.map((m,id)=>JSON.stringify({jsonrpc:"2.0",id,...m as object})).join("\n")+"\n"); child.stdin.end();
 const output=await new Response(child.stdout).text(); const errors=await new Response(child.stderr).text();
 expect(await child.exited).toBe(0); expect(errors).toBe("");
 return output.trim().split("\n").map(line=>JSON.parse(line));
}
test("MCP and CLI share durable module and analysis results with REST/store", async () => {
 const {root}=setup(); mkdirSync(join(root,"fixture/docs/roadmap"),{recursive:true}); mkdirSync(join(root,"other/docs/roadmap"),{recursive:true});
 const {modules,input}=scenario(); const tool=(name:string,args:unknown)=>({method:"tools/call",params:{name,arguments:args}});
 const results=await mcp(root,[{method:"tools/list"},tool("list_modules",{}),...modules.map(module=>tool("create_module",{projectId:"fixture",module})),tool("analyze_module_impact",{projectId:"fixture",input}),tool("list_modules",{projectId:"other"})]);
 expect(results[0].result.tools.some((t:{name:string})=>t.name==="get_module_analysis")).toBe(true);
 expect(results[1].result.isError).toBe(true);
 const saved=JSON.parse(results[5].result.content[0].text);
 const store=createRoadmapStore(join(root,"fixture/docs"));
 expect(store.modules.getAnalysis("fixture",saved.id)).toEqual(saved);
 expect(JSON.parse(results[6].result.content[0].text).items).toEqual([]);
 const cli=Bun.spawn([process.execPath,join(import.meta.dir,"../src/cli.ts"),"--projects-root",root,"module-analysis","get","fixture",saved.id],{stdout:"pipe",stderr:"pipe"});
 expect(JSON.parse(await new Response(cli.stdout).text())).toEqual(saved); expect(await cli.exited).toBe(0);
 const cliModule=Bun.spawn([process.execPath,join(import.meta.dir,"../src/cli.ts"),"--projects-root",root,"module","get","fixture","schema"],{stdout:"pipe",stderr:"pipe"});
 expect(JSON.parse(await new Response(cliModule.stdout).text())).toEqual(store.modules.get("fixture","schema")); expect(await cliModule.exited).toBe(0);
 const current=store.modules.get("fixture","schema");
 const update=await mcp(root,[tool("replace_module",{projectId:"fixture",moduleId:"schema",module:{...current.module,lifecycle:"archived"},revision:current.revision}),tool("replace_module",{projectId:"fixture",moduleId:"schema",module:current.module,revision:current.revision}),tool("get_module_analysis",{projectId:"fixture",analysisId:saved.id})]);
 expect(JSON.parse(update[0].result.content[0].text).module.lifecycle).toBe("archived"); expect(update[1].result.isError).toBe(true);
 expect(JSON.parse(update[2].result.content[0].text).declarationsFreshness).toBe("stale");
});
test("analysis snapshot corruption is not silently accepted", () => {
 const {root,store}=setup(); const {modules,input}=scenario();
 for (const m of modules) store.modules.create("fixture",m);
 const saved=store.modules.analyze("fixture",input);
 const file=join(root,`docs/roadmap/module-analyses/fixture/${saved.id}.json`);
 writeFileSync(file,JSON.stringify({schemaVersion:1,id:saved.id,projectId:"fixture",createdAt:saved.createdAt,declarationsRevision:saved.declarationsRevision,input,modules:[]}));
 expect(() => store.modules.getAnalysis("fixture",saved.id)).toThrow("integrity mismatch");
 expect(() => store.modules.analyze("fixture",input)).toThrow("integrity mismatch");
});
test("REST and MCP reject cross-project payloads and unsupported module methods", async () => {
 const {root}=setup(); const alpha=createRoadmapProject(join(root,"alpha"),"alpha"); const beta=createRoadmapProject(join(root,"beta"),"beta");
 mkdirSync(join(alpha.docsRoot,"roadmap"),{recursive:true}); mkdirSync(join(beta.docsRoot,"roadmap"),{recursive:true});
 const handler=createRoadmapHandler(alpha.store,alpha.docsRoot,[alpha,beta]);
 const response=await handler(new Request("http://127.0.0.1:4177/api/roadmap/modules?project=alpha",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(moduleRecord("schema","beta"))}));
 expect(response.status).toBe(400);
 expect(alpha.store.modules.list("alpha").items).toEqual([]);
 expect((await handler(new Request("http://127.0.0.1:4177/api/roadmap/modules/schema?project=alpha",{method:"DELETE"}))).status).toBe(405);
 expect((await handler(new Request("http://127.0.0.1:4177/api/roadmap/modules/%ZZ?project=alpha"))).status).toBe(400);
 const results=await mcp(root,[{method:"tools/call",params:{name:"create_module",arguments:{projectId:"alpha",module:moduleRecord("schema","beta")}}}]);
 expect(results[0].result.isError).toBe(true);
 expect(beta.store.modules.list("beta").items).toEqual([]);
});
test("two CLI writers cannot silently overwrite the same module revision", async () => {
 const {root}=setup(); const project=createRoadmapProject(join(root,"fixture"),"fixture");
 const original=project.store.modules.create("fixture",moduleRecord("schema"));
 const files=["first","second"].map(label => { const file=join(root,`${label}.json`); writeFileSync(file,JSON.stringify({...original.module,responsibility:label})); return file; });
 const writers=files.map(file=>Bun.spawn([process.execPath,join(import.meta.dir,"../src/cli.ts"),"--projects-root",root,"module","replace","fixture","schema",`@${file}`,original.revision],{stdout:"pipe",stderr:"pipe"}));
 const outcomes=await Promise.all(writers.map(async child=>({stdout:await new Response(child.stdout).text(),stderr:await new Response(child.stderr).text(),code:await child.exited})));
 expect(outcomes.filter(r=>r.code===0)).toHaveLength(1);
 const rejected=outcomes.find(r=>r.code!==0)!; expect(rejected.stderr).toMatch(/changed|busy/);
 expect(["first","second"]).toContain(project.store.modules.get("fixture","schema").module.responsibility);
});
test("MCP module arguments reject invalid optional revisions rather than dropping them", async () => {
 const {root}=setup(); mkdirSync(join(root,"fixture/docs/roadmap"),{recursive:true});
 const results=await mcp(root,[{method:"tools/call",params:{name:"analyze_module_impact",arguments:{projectId:"fixture",input:scenario().input,declarationsRevision:123}}},{method:"tools/call",params:{name:"list_modules",arguments:{projectId:"fixture",unexpected:true}}}]);
 expect(results[0].result.isError).toBe(true); expect(results[1].result.isError).toBe(true);
});

test("graph API scopes projects, validates visibility and remains read only", async () => {
 const {root}=setup(); const alpha=createRoadmapProject(join(root,"alpha"),"alpha"), beta=createRoadmapProject(join(root,"beta"),"beta");
 const {modules}=scenario(); for(const m of modules) alpha.store.modules.create("alpha",{...m,projectId:"alpha"});
 const archived=moduleRecord("archived","alpha");archived.lifecycle="archived";alpha.store.modules.create("alpha",archived);
 const handler=createRoadmapHandler(alpha.store,alpha.docsRoot,[alpha,beta]);
 const read=(query="",method="GET")=>handler(new Request("http://localhost/api/roadmap/modules/graph"+query,{method}));
 expect((await read()).status).toBe(400);
 expect((await read("?project=alpha","POST")).status).toBe(405);
 expect((await read("?project=alpha&includeArchived=yes")).status).toBe(422);
 const response=await read("?project=alpha");const graph=await response.json();
 expect(graph.projectId).toBe("alpha");expect(graph.nodes).toHaveLength(3);
 expect(graph.edges[0].consumerModuleId).toBe("editor");expect(graph.edges[0].providerModuleId).toBe("schema");
 expect(response.headers.get("etag")).toBe(graph.declarationsRevision);
 expect((await (await read("?project=alpha&includeArchived=true")).json()).nodes).toHaveLength(4);
 expect((await (await read("?project=beta")).json()).nodes).toEqual([]);
});
