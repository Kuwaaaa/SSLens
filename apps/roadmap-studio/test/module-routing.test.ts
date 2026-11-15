import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createRoadmapStore } from "../src/roadmap/store.ts";
import { createRoadmapHandler } from "../src/http.ts";
import { createRoadmapProject } from "../src/projects.ts";
import { scenario } from "./fixtures/module-contracts.ts";
const roots: string[] = [];
const scope = {primaryPaths: [], observedPaths: [], changedPaths: []};
function setup() {
  const root = mkdtempSync(join(tmpdir(), "roadmap-module-routing-")); roots.push(root);
  const store = createRoadmapStore(join(root, "docs")); const {modules, input} = scenario();
  for (const module of modules) store.modules.create("fixture", module);
  return {root, store, input};
}
const refs = (moduleIds = ["editor"], analysisIds: string[] = [], projectId = "fixture") => ({projectId, moduleIds, analysisIds});
const feature = (id: string, moduleRefs?: ReturnType<typeof refs>, status = "ongoing") => ({id, title: id, summary: "Review the declared consumer contract", status, ...(moduleRefs ? {moduleRefs} : {})});
const handoff = (threadId = "worker") => ({id: "handoff-first", threadId, repository: {workingTree: "unknown"}, completedForPrimaryFocus: [], discoveredOutsidePrimaryFocus: [], continueFrom: [], decisionsToPreserve: [], verification: [], blockers: []});
afterEach(() => { for (const root of roots.splice(0)) { const target = resolve(root); if (!target.startsWith(resolve(tmpdir()) + sep) || !target.includes("roadmap-module-routing-")) throw new Error("Invalid test cleanup"); rmSync(target, {recursive: true, force: true}); } });

test("analysis routes only to explicitly associated active Features and preserves dependency semantics", () => {
  const {store, input} = setup();
  store.create(feature("consumer", refs()));
  store.create({...feature("legacy"), dependencies: ["editor"], watch: {paths: ["src/**"]}});
  store.create(feature("unaffected", refs(["renderer"])));
  store.create(feature("shipped", refs(), "shipped"));
  store.create(feature("planned", refs(), "planned"));
  store.create(feature("archived", refs())); store.archive("archived");
  store.create({...feature("program", refs()), kind: "program"});
  const report = store.modules.analyze("fixture", input);
  expect(store.listAttentions().map(a => a.targetFeatureId)).toEqual(["consumer"]);
  expect(store.listAttentions()[0].moduleAnalysis).toEqual({projectId: "fixture", analysisId: report.id});
  expect(store.get("legacy").dependencies).toEqual(["editor"]);
  expect(store.listEvents()).toHaveLength(1);
});
test("replay and process restart preserve every acknowledgement and resolution without duplicate events", () => {
  const {root, store, input} = setup(); store.create(feature("consumer", refs()));
  const report = store.modules.analyze("fixture", input), attention = store.listAttentions()[0];
  for (const status of ["acknowledged", "reviewing", "resolved", "dismissed"] as const) {
    store.updateAttention(attention.attentionId, status);
    createRoadmapStore(join(root,"docs")).modules.analyze("fixture",input);
    expect(store.listAttentions()).toHaveLength(1);
    expect(store.listAttentions()[0].status).toBe(status);
  }
  expect(store.listEvents()).toHaveLength(1);
  expect(store.modules.listAnalyses("fixture").map(r => r.id)).toEqual([report.id]);
});
test("late associations route historical reports explicitly and reports remain discoverable without work", () => {
  const {store,input} = setup(); const report = store.modules.analyze("fixture",input);
  expect(store.listEvents()).toHaveLength(0);
  expect(store.listAttentions()).toHaveLength(0);
  store.create(feature("consumer",refs([], [report.id])));
  expect(store.routeModuleAnalysis("fixture",report.id).attentions.map(a=>a.targetFeatureId)).toEqual(["consumer"]);
  expect(store.routeModuleAnalysis("fixture",report.id).attentions).toHaveLength(1);
});
test("active Thread and Changeset associations route to active focus; paused work and superseded changesets do not", () => {
  const {store,input} = setup();
  for (const id of ["thread-focus","changeset-focus","paused-focus","superseded-focus"]) store.create(feature(id));
  store.createThread({id:"worker",primaryFocus:{featureId:"thread-focus",objective:"Review"},moduleRefs:refs(),scope});
  store.createThread({id:"changes",primaryFocus:{featureId:"changeset-focus",objective:"Review"},scope});
  store.createThread({id:"paused",status:"paused",primaryFocus:{featureId:"paused-focus",objective:"Review"},moduleRefs:refs(),scope});
  store.createChangeset({id:"work-change",threadId:"changes",moduleRefs:refs(),repository:{workingTree:"unknown"},scope,summary:"Review consumer assumptions"});
  store.createChangeset({id:"old-change",threadId:"changes",source:{featureId:"superseded-focus"},moduleRefs:refs(),status:"superseded",repository:{workingTree:"unknown"},scope,summary:"Old work"});
  const report=store.modules.analyze("fixture",input);
  expect(store.routeModuleAnalysis("fixture",report.id).attentions.map(a=>a.targetFeatureId)).toEqual(["changeset-focus","thread-focus"]);
});
test("unknown global scope does not broadcast to module work but explicit report work can receive uncertainty", () => {
  const {store,input} = setup(); store.create(feature("consumer",refs()));
  const report=store.modules.analyze("fixture",{...input,paths:[{path:"unknown/file.ts",kind:"untracked"}],changes:[]});
  expect(store.listAttentions()).toHaveLength(0);
  store.patch("consumer",{moduleRefs:refs([], [report.id])});
  expect(store.routeModuleAnalysis("fixture",report.id).attentions).toHaveLength(1);
});
test("same module names in other projects never receive this project's report", () => {
  const {store,input} = setup(); const {modules}=scenario();
  for (const m of modules) store.modules.create("other",{...m,projectId:"other"});
  store.create(feature("foreign",refs(["editor"],[],"other")));
  store.create(feature("local",refs()));
  const a=store.modules.analyze("fixture",input);
  expect(store.routeModuleAnalysis("fixture",a.id).attentions.map(a=>a.targetFeatureId)).toEqual(["local"]);
  expect(()=>store.routeModuleAnalysis("other",a.id)).toThrow("not found");
});
test("association shape, missing records and foreign report references fail before mutation", () => {
  const {store,input} = setup(); store.create(feature("consumer"));
  expect(()=>store.patch("consumer",{moduleRefs:refs(["missing"])})).toThrow("not found");
  expect(()=>store.patch("consumer",{moduleRefs:refs(["editor","editor"])})).toThrow("Duplicate");
  expect(()=>store.patch("consumer",{moduleRefs:{...refs(),extra:true}})).toThrow("unknown");
  const report=store.modules.analyze("fixture",input);
  expect(()=>store.createThread({id:"invalid",scope,moduleRefs:refs([], [report.id],"other")})).toThrow("not found");
  expect(store.readThreads()).toHaveLength(0);
  expect(store.get("consumer").moduleRefs).toBeUndefined();
});
test("handoff inherits explicit work associations and captures findings, inert checks and declaration staleness", () => {
  const {root,store,input}=setup(); const report=store.modules.analyze("fixture",input);
  store.create(feature("consumer",refs(["editor"],[report.id])));
  store.createThread({id:"worker",primaryFocus:{featureId:"consumer",objective:"Review"},scope});
  const original=store.modules.get("fixture","schema");
  store.modules.replace("fixture","schema",{...original.module,responsibility:"New promise ownership"},original.revision);
  const result=store.createHandoff(handoff());
  expect(result.moduleRefs).toEqual(refs(["editor"],[report.id]));
  expect(result.moduleReview![0].freshness).toBe("stale");
  expect(result.moduleReview![0].findings.length).toBeGreaterThan(0);
  expect(result.moduleReview![0].recommendedChecks).toContain("Check editor compatibility");
  expect(result.moduleReview![0].limitations.join(" ")).toContain("No commands");
  expect(result.verification).toEqual([]);
  expect(createRoadmapStore(join(root,"docs")).readHandoffs()[0]).toEqual(result);
  expect(()=>store.createHandoff({...handoff(),id:"forged",moduleReview:[]})).toThrow("read-only");
});
test("stale routing marks open work stale and never overrides resolved decisions", () => {
  const {store,input}=setup(); store.create(feature("consumer",refs()));
  const report=store.modules.analyze("fixture",input), initial=store.listAttentions()[0];
  const old=store.modules.get("fixture","schema");
  store.modules.replace("fixture","schema",{...old.module,responsibility:"Changed"},old.revision);
  expect(store.routeModuleAnalysis("fixture",report.id).attentions[0].status).toBe("stale");
  expect(store.readMarkdown()).toContain("[stale] consumer");
  store.updateAttention(initial.attentionId,"resolved");
  expect(store.routeModuleAnalysis("fixture",report.id).attentions[0].status).toBe("resolved");
});
test("module handoff context does not introduce acceptance enforcement or claim executed verification", () => {
  const {store,input}=setup(); const report=store.modules.analyze("fixture",input);
  store.create({...feature("consumer",refs([],[report.id])),acceptancePolicy:"handoff-required",acceptanceCriteria:["Real check remains pending"]});
  store.createThread({id:"worker",primaryFocus:{featureId:"consumer",objective:"Review"},scope});
  expect(store.createHandoff(handoff()).verification).toEqual([]);
  expect(()=>store.createHandoff({...handoff(),id:"with-focus",primaryFocus:{featureId:"consumer"}})).toThrow();
});
test("REST rerouting shares durable attention IDs and rejects unsupported methods", async () => {
  const {root,store,input}=setup(); const report=store.modules.analyze("fixture",input);
  store.create(feature("consumer",refs([],[report.id])));
  const project=createRoadmapProject(root,"fixture",join(root,"docs"));
  const handler=createRoadmapHandler(store,join(root,"docs"),[project]);
  const url=`http://localhost/api/roadmap/module-analyses/${report.id}/route?project=fixture`;
  const response=await handler(new Request(url,{method:"POST"}));
  expect(response!.status).toBe(200);
  const body=await response!.json();
  expect(body.attentions[0].attentionId).toBe(store.listAttentions()[0].attentionId);
  expect((await handler(new Request(url)))!.status).toBe(405);
});

test("handoff carries routed reports even when work originally declared only module IDs", () => {
  const {store,input}=setup(); store.create(feature("consumer",refs()));
  store.createThread({id:"worker",scope,primaryFocus:{featureId:"consumer",objective:"Review"}});
  const report=store.modules.analyze("fixture",input);
  const result=store.createHandoff(handoff());
  expect(result.moduleRefs!.analysisIds).toEqual([report.id]);
  expect(result.moduleReview![0].recommendedChecks).toContain("Check editor compatibility");
});

test("MCP and CLI route the same report and persist associations and handoff summaries", async () => {
  const {root,store,input}=setup(); const report=store.modules.analyze("fixture",input);
  store.create(feature("consumer"));
  // The single-project transports select the default namespace.
  const original=store.modules.list("fixture").items;
  for (const module of original) store.modules.create("default",{...module,projectId:"default"});
  const defaultReport=store.modules.analyze("default",{...input,projectId:"default"});
  const moduleRefs=refs(["editor"],[defaultReport.id],"default");
  const tool=(name:string,args:unknown)=>({method:"tools/call",params:{name,arguments:args}});
  const messages=[{method:"tools/list"},tool("create_thread",{id:"worker",scope,primaryFocus:{featureId:"consumer",objective:"Review"},moduleRefs}),tool("route_module_analysis",{analysisId:defaultReport.id}),tool("create_handoff",handoff()),tool("route_module_analysis",{analysisId:report.id,unexpected:true})];
  const child=Bun.spawn([process.execPath,join(import.meta.dir,"../src/mcp.ts"),"--project-root",root],{stdin:"pipe",stdout:"pipe",stderr:"pipe"});
  child.stdin.write(messages.map((m,id)=>JSON.stringify({jsonrpc:"2.0",id,...m})).join("\n")+"\n"); child.stdin.end();
  const output=await new Response(child.stdout).text(), errors=await new Response(child.stderr).text();
  expect(await child.exited).toBe(0); expect(errors).toBe("");
  const results=output.trim().split("\n").map(line=>JSON.parse(line));
  expect(results[0].result.tools.some((t:{name:string})=>t.name==="route_module_analysis")).toBe(true);
  expect(JSON.parse(results[1].result.content[0].text).moduleRefs).toEqual(moduleRefs);
  const routed=JSON.parse(results[2].result.content[0].text);
  expect(routed.attentions).toHaveLength(1);
  expect(JSON.parse(results[3].result.content[0].text).moduleReview[0].analysisId).toBe(defaultReport.id);
  expect(results[4].result.isError).toBe(true);
  const cli=Bun.spawn([process.execPath,join(import.meta.dir,"../src/cli.ts"),"--project-root",root,"module-analysis","route","default",defaultReport.id],{stdout:"pipe",stderr:"pipe"});
  const cliOutput=await new Response(cli.stdout).text();
  expect(await new Response(cli.stderr).text()).toBe(""); expect(await cli.exited).toBe(0);
  expect(JSON.parse(cliOutput)).toEqual(routed);
});

test("REST still accepts a module named route and rejects a cross-origin routing mutation", async () => {
  const {root,store,input}=setup();
  const original=store.modules.get("fixture","schema").module;
  store.modules.create("fixture",{...original,id:"route"});
  const report=store.modules.analyze("fixture",input);
  const project=createRoadmapProject(root,"fixture",join(root,"docs"));
  const handler=createRoadmapHandler(store,join(root,"docs"),[project]);
  expect((await handler(new Request("http://localhost/api/roadmap/modules/route?project=fixture")))!.status).toBe(200);
  expect((await handler(new Request(`http://localhost/api/roadmap/module-analyses/${report.id}/route?project=fixture`,{method:"POST",headers:{origin:"https://untrusted.example"}})))!.status).toBe(403);
});

test("valid long dependency explanations and check instructions remain usable in handoff context", () => {
  const {store,input}=setup(); const editor=store.modules.get("fixture","editor");
  editor.module.dependencies[0].reason="r".repeat(4000);
  editor.module.dependencies[0].checks[0].instruction="c".repeat(2000);
  store.modules.replace("fixture","editor",editor.module,editor.revision);
  const report=store.modules.analyze("fixture",input);
  store.createThread({id:"worker",scope,moduleRefs:refs(["editor"],[report.id])});
  const result=store.createHandoff(handoff());
  expect(result.moduleReview![0].findings.some(f=>f.includes("r".repeat(4000)))).toBe(true);
  expect(result.moduleReview![0].recommendedChecks).toContain("c".repeat(2000));
});
