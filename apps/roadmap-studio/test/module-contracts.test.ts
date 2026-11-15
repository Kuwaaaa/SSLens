import { describe, expect, test } from "bun:test";
import { analyzeModuleImpact } from "../src/roadmap/module-impact.ts";
import { validateModuleRecord, validateModuleChangeInput } from "../src/roadmap/module-validation.ts";
import { consume, evidence, fixtureVersion, moduleRecord, scenario } from "./fixtures/module-contracts.ts";

const impacted = (brief: ReturnType<typeof analyzeModuleImpact>) => brief.findings.filter(f => f.kind === "consumer-review").map(f => f.moduleId);
const codes = (brief: ReturnType<typeof analyzeModuleImpact>) => brief.findings.map(f => f.kind);

describe(`module contracts fixture v${fixtureVersion}`, () => {
  test("finds only trigger-relevant consumers with evidence, checks and no blocking", () => {
    const {modules, input} = scenario(); const brief = analyzeModuleImpact(modules, input);
    expect(impacted(brief)).toEqual(["editor"]);
    const finding = brief.findings.find(f => f.kind === "consumer-review")!;
    expect(finding.evidence.length).toBeGreaterThan(0);
    expect(finding.checks.map(c => c.id)).toContain("consumer-compatibility");
    expect(finding.chains).toEqual([["schema/public", "editor/schema-shape"]]);
    expect(brief.mode).toBe("advisory");
    expect(brief.coverage).toBe("declared-only");
  });
  test("evidence-supported internal changes suggest local checks without downstream warnings", () => {
    const {modules, input} = scenario(); input.changes = [{moduleId: "schema", kind: "internal", evidence: evidence()}];
    const brief = analyzeModuleImpact(modules, input);
    expect(impacted(brief)).toEqual([]);
    expect(brief.localChecks.map(c => c.id)).toContain("compatibility");
    expect(codes(brief)).not.toContain("semantic-review");
  });
  test("unsupported internal classification and bare path touches need review", () => {
    const {modules, input} = scenario(); input.changes = [{moduleId: "schema", kind: "internal", evidence: []}];
    expect(codes(analyzeModuleImpact(modules, input))).toContain("semantic-review");
    input.changes = [];
    expect(codes(analyzeModuleImpact(modules, input))).toContain("semantic-review");
  });
  test("unknown paths and overlapping scopes never silently imply safety", () => {
    const {modules, input} = scenario(); input.paths.push({path: "new/file.ts", kind: "untracked"});
    modules.push({...moduleRecord("overlap"), paths: ["src/schema/**"]});
    const brief = analyzeModuleImpact(modules, input);
    expect(codes(brief)).toContain("unknown-path"); expect(codes(brief)).toContain("ambiguous-path");
    expect(brief.paths).toEqual([...input.paths].sort((a,b) => a.path.localeCompare(b.path)));
  });
  test("stale revision or evidence invalidates suppression and exposes recheck needs", () => {
    const {modules, input} = scenario(); input.changes = [{moduleId: "schema", kind: "internal", evidence: evidence()}];
    input.currentRevision = "r2";
    const brief = analyzeModuleImpact(modules, input);
    expect(brief.freshness).toBe("stale"); expect(codes(brief)).toContain("revision-changed");
    expect(codes(brief)).toContain("semantic-review");
    input.currentRevision = "r1"; modules[0]!.contracts[0]!.verifiedRevision = "old";
    expect(codes(analyzeModuleImpact(modules, input))).toContain("declaration-review");
  });
  test("conditional propagation terminates cycles and deduplicates repeat declarations", () => {
    const a = moduleRecord("alpha"), b = moduleRecord("beta"), c = moduleRecord("gamma"), unrelated = moduleRecord("unrelated");
    consume(b, "alpha", "alpha", ["any"], ["public"]); consume(c, "beta", "beta");
    consume(a, "beta", "beta", ["any"], ["public"]); consume(unrelated, "gamma");
    const {input} = scenario(); input.paths = []; input.changes[0]!.moduleId = "alpha"; input.changes.push(structuredClone(input.changes[0]!));
    const brief = analyzeModuleImpact([a,b,c,unrelated], input);
    expect(impacted(brief).sort()).toEqual(["alpha","beta","gamma"]);
    expect(brief.findings.find(f => f.moduleId === "gamma")!.chains).toEqual([["alpha/public", "beta/alpha", "beta/public", "gamma/beta"]]);
    expect(new Set(brief.findings.map(f => f.id)).size).toBe(brief.findings.length);
    input.maxDepth = 1; expect(codes(analyzeModuleImpact([a,b,c], input))).toContain("traversal-limited");
  });
  test("missing and archived providers are diagnostics rather than discarded dependencies", () => {
    const {modules, input} = scenario(); modules[0]!.lifecycle = "archived";
    expect(codes(analyzeModuleImpact(modules, input))).toContain("unresolved-dependency");
    modules.shift(); expect(codes(analyzeModuleImpact(modules, input))).toContain("unresolved-dependency");
  });
  test("project scope isolates identical module IDs and rejects duplicate local IDs", () => {
    const {modules, input} = scenario(); const foreign = moduleRecord("schema", "other"); foreign.paths = ["**"];
    expect(analyzeModuleImpact([...modules,foreign], input)).toEqual(analyzeModuleImpact(modules,input));
    expect(() => analyzeModuleImpact([...modules, structuredClone(modules[0]!)],input)).toThrow("duplicate module");
  });
  test("inferred relationships stay visibly unreviewed; no Feature is needed", () => {
    const {modules,input} = scenario(); modules[1]!.dependencies[0]!.reviewState = "inferred";
    const brief = analyzeModuleImpact(modules,input);
    expect(codes(brief)).toContain("declaration-review"); expect(impacted(brief)).toEqual(["editor"]);
    expect(brief.findings.every(f => f.action === "review-needed")).toBe(true);
  });
  test("record order and duplicate input paths do not affect normalized results or mutate inputs", () => {
    const {modules,input} = scenario(); const saved = structuredClone({modules,input});
    const expected = analyzeModuleImpact(modules,input);
    expect({modules,input}).toEqual(saved);
    expect(analyzeModuleImpact([...modules].reverse(),{...input, paths:[...input.paths,...input.paths]})).toEqual(expected);
    modules[0]!.paths = ["renamed/**"]; input.paths = [{path: "renamed/file.ts", kind:"unstaged"}];
    expect(impacted(analyzeModuleImpact(modules,input))).toEqual(["editor"]);
  });
  test("literal and recursive globs have segment semantics", () => {
    const {modules,input} = scenario(); modules[0]!.paths = ["src/**/types.ts"];
    input.paths = [{path:"src/types.ts",kind:"planned"}]; input.changes=[];
    expect(codes(analyzeModuleImpact(modules,input))).not.toContain("unknown-path");
    modules[0]!.paths=["src/*/types.ts"]; input.paths=[{path:"src/a/b/types.ts",kind:"planned"}];
    expect(codes(analyzeModuleImpact(modules,input))).toContain("unknown-path");
  });
});

describe("module input validation", () => {
  test("validates versioned records and inputs without feature or agent identities", () => {
    const {modules,input} = scenario(); for (const m of modules) expect(() => validateModuleRecord(m)).not.toThrow();
    expect(() => validateModuleChangeInput(input)).not.toThrow();
  });
  for (const path of ["../escape", "C:/absolute", "/absolute", "src\\windows", "src//empty", "src/./file", "src/**suffix/file", "src/?bad", "src/file\n"]) {
    test(`rejects non-canonical scope ${JSON.stringify(path)}`, () => {
      const m = moduleRecord("sample"); m.paths=[path]; expect(() => validateModuleRecord(m)).toThrow();
    });
  }
  test("rejects unknown fields, duplicate child IDs, bad revisions and invalid references", () => {
    const m = moduleRecord("sample"); expect(() => validateModuleRecord({...m, execute:"command"})).toThrow();
    m.contracts.push(structuredClone(m.contracts[0]!)); expect(() => validateModuleRecord(m)).toThrow();
    const {input}=scenario(); expect(() => validateModuleChangeInput({...input, revision:""})).toThrow();
    expect(() => validateModuleChangeInput({...input, maxDepth:0})).toThrow();
    const n = moduleRecord("sample"); consume(n,"other","other",["any"],["missing"]);
    expect(() => validateModuleRecord(n)).toThrow("exposesContracts");
  });
});
// Fixed expected outputs are hand-authored, not regenerated from the analyzer.
describe("impact acceptance edge cases", () => {
  test("unknown triggers conservatively include all registered consumers", () => {
    const {modules,input}=scenario(); const change=input.changes[0]!;
    if (change.kind === "contract") change.trigger="unknown";
    expect(impacted(analyzeModuleImpact(modules,input)).sort()).toEqual(["editor","renderer"]);
  });
  test("diamond propagation keeps both reason chains without duplicate findings", () => {
    const a=moduleRecord("alpha"), b=moduleRecord("beta"), c=moduleRecord("gamma"), d=moduleRecord("delta");
    consume(b,"alpha","alpha",["any"],["public"]); consume(c,"alpha","alpha",["any"],["public"]);
    consume(d,"beta","beta"); consume(d,"gamma","gamma");
    const {input}=scenario(); input.paths=[]; input.changes[0]!.moduleId="alpha";
    const brief=analyzeModuleImpact([a,b,c,d],input);
    expect(impacted(brief).sort()).toEqual(["beta","delta","delta","gamma"]);
    expect(brief.findings.filter(f=>f.moduleId==="delta").map(f=>f.chains)).toEqual([
      [["alpha/public","beta/alpha","beta/public","delta/beta"]],
      [["alpha/public","gamma/alpha","gamma/public","delta/gamma"]],
    ]);
  });
  test("duplicate change declarations retain all evidence and path kinds", () => {
    const {modules,input}=scenario(); const duplicate=structuredClone(input.changes[0]!);
    duplicate.evidence=evidence("test/second.test.ts"); input.changes.push(duplicate);
    input.paths.push({...input.paths[0]!,kind:"unstaged"});
    const brief=analyzeModuleImpact(modules,input);
    expect(brief.paths.map(p=>p.kind)).toEqual(["staged","unstaged"]);
    expect(brief.findings.find(f=>f.kind==="consumer-review")!.evidence.map(e=>e.source)).toContain("test/second.test.ts");
    expect(analyzeModuleImpact(modules,{...input,changes:[...input.changes].reverse()})).toEqual(brief);
  });
  test("missing contract, empty scope and archived modules expose uncertainty", () => {
    const {modules,input}=scenario(); const change=input.changes[0]!;
    if (change.kind === "contract") change.contractId="missing";
    expect(codes(analyzeModuleImpact(modules,input))).toContain("contract-review");
    expect(codes(analyzeModuleImpact(modules,{...input,paths:[],changes:[]}))).toEqual(["empty-scope"]);
    modules[0]!.lifecycle="archived";
    const brief=analyzeModuleImpact(modules,input);
    expect(codes(brief)).toContain("unknown-module"); expect(codes(brief)).toContain("unknown-path");
  });
  test("unsupported internal classification needs review even without a path list", () => {
    const {modules,input}=scenario(); input.paths=[];
    input.changes=[{moduleId:"schema",kind:"internal",evidence:[]}];
    expect(codes(analyzeModuleImpact(modules,input))).toContain("semantic-review");
  });
  test("analysis results do not alias mutable declarations", () => {
    const {modules,input}=scenario(); const brief=analyzeModuleImpact(modules,input);
    brief.modules[0]!.contracts[0]!.invariants.push("local edit");
    expect(modules.every(m=>!m.contracts[0]!.invariants.includes("local edit"))).toBe(true);
    brief.findings.find(f=>f.kind==="consumer-review")!.evidence[0]!.source="local edit";
    expect(modules[0]!.contracts[0]!.evidence[0]!.source).toBe("test/contract.test.ts");
  });
  test("conflicting internal and contract classifications are rejected", () => {
    const {modules,input}=scenario(); input.changes.push({moduleId:"schema",kind:"internal",evidence:evidence()});
    expect(()=>analyzeModuleImpact(modules,input)).toThrow("classifications conflict");
  });
});
describe("scoped and bounded analysis", () => {
  test("unrelated broken references do not flood a local brief", () => {
    const {modules,input}=scenario(); const unrelated=moduleRecord("unrelated"); consume(unrelated,"missing");
    expect(analyzeModuleImpact([...modules,unrelated],input)).toEqual(analyzeModuleImpact(modules,input));
  });
  test("missing current evidence and stale internal claims never suppress review", () => {
    const {modules,input}=scenario(); input.changes=[{moduleId:"schema",kind:"internal",evidence:evidence("test/old.ts","r0")}];
    expect(codes(analyzeModuleImpact(modules,input))).toContain("semantic-review");
    input.changes[0]!.evidence=evidence(); modules[0]!.contracts[0]!.evidence=[];
    expect(codes(analyzeModuleImpact(modules,input))).toContain("declaration-review");
    expect(codes(analyzeModuleImpact(modules,input))).toContain("semantic-review");
  });
  test("sibling output contracts do not propagate without explicit mappings", () => {
    const a=moduleRecord("alpha"), b=moduleRecord("beta"), c=moduleRecord("gamma");
    consume(b,"alpha"); consume(c,"beta");
    const {input}=scenario(); input.paths=[]; input.changes[0]!.moduleId="alpha";
    expect(impacted(analyzeModuleImpact([a,b,c],input))).toEqual(["beta"]);
  });
  test("glob literals, Unicode, zero directories and all path kinds are preserved", () => {
    const {modules,input}=scenario(); modules[0]!.paths=["文档/**/file(+).ts"];
    input.paths=[{path:"文档/file(+).ts",kind:"planned"}]; input.changes=[];
    expect(codes(analyzeModuleImpact(modules,input))).not.toContain("unknown-path");
    input.paths=[{path:"文档/filex.ts",kind:"planned"}];
    expect(codes(analyzeModuleImpact(modules,input))).toContain("unknown-path");
  });
  test("contract and dependency order cannot change findings", () => {
    const {modules,input}=scenario(); const second=structuredClone(modules[0]!.contracts[0]!); second.id="secondary";
    modules[0]!.contracts.push(second); consume(modules[1]!,"renderer","rendering");
    const expected=analyzeModuleImpact(modules,input);
    const reordered=structuredClone(modules).reverse(); for(const m of reordered) {m.contracts.reverse();m.dependencies.reverse();}
    expect(analyzeModuleImpact(reordered,input)).toEqual(expected);
  });
  test("reaching the visit budget is explicit rather than silently truncating impacts", () => {
    const modules=[moduleRecord("root")];
    let previous=[modules[0]!];
    for(let level=0;level<10;level++) {
      const next=[moduleRecord(`level-${level}-left`),moduleRecord(`level-${level}-right`)];
      for(const consumer of next) for(const provider of previous) consume(consumer,provider.id,provider.id,["any"],["public"]);
      modules.push(...next); previous=next;
    }
    const {input}=scenario(); input.paths=[]; input.maxDepth=32; input.changes[0]!.moduleId="root";
    const brief=analyzeModuleImpact(modules,input);
    expect(codes(brief)).toContain("traversal-limited");
    expect(brief.mode).toBe("advisory");
  });
});
test("missing contracts expose a coverage gap even for evidence-supported internal claims", () => {
  const {modules,input}=scenario(); modules[0]!.contracts=[];
  input.changes=[{moduleId:"schema",kind:"internal",evidence:evidence()}];
  const brief=analyzeModuleImpact(modules,input);
  expect(codes(brief)).toContain("declaration-review");
  expect(codes(brief)).toContain("semantic-review");
});
test("a touched consumer receives its outgoing assumptions even when the provider is unchanged", () => {
  const {modules,input}=scenario(); input.paths=[{path:"src/editor/edit.ts",kind:"unstaged"}]; input.changes=[];
  const brief=analyzeModuleImpact(modules,input);
  expect(brief.modules[0]!.dependencies[0]!.reason).toBe("Consumes schema public promise");
  brief.modules[0]!.dependencies[0]!.evidence[0]!.source="local edit";
  expect(modules[1]!.dependencies[0]!.evidence[0]!.source).toBe("test/contract.test.ts");
});