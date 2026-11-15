import type { ModuleRecord, ModuleChangeInput, DeclarationEvidence } from "../../src/roadmap/module-model.ts";

export const fixtureVersion = 1;
export const evidence = (source = "test/contract.test.ts", revision = "r1"): DeclarationEvidence[] => [{ source, revision }];
export function moduleRecord(id: string, projectId = "fixture"): ModuleRecord {
  return {
    schemaVersion: 1, projectId, id, title: id, responsibility: `Own ${id}`,
    nonResponsibilities: ["No automatic enforcement"], paths: [`src/${id}/**`], lifecycle: "active",
    contracts: [{ id: "public", promise: `${id} public promise`, invariants: ["Preserve compatibility"],
      reviewState: "reviewed", verifiedRevision: "r1", evidence: evidence(),
      checks: [{ id: "compatibility", instruction: "Run the public compatibility test", evidence: evidence() }] }],
    dependencies: [],
  };
}
export function consume(consumer: ModuleRecord, provider: string, id = provider, triggers: ("any" | "shape" | "behavior" | "persistence")[] = ["any"], exposesContracts: string[] = []) {
  consumer.dependencies.push({ id, providerModuleId: provider, contractId: "public", reason: `Consumes ${provider} public promise`,
    triggers, exposesContracts, reviewState: "reviewed", verifiedRevision: "r1", evidence: evidence(),
    checks: [{ id: "consumer-compatibility", instruction: `Check ${consumer.id} compatibility`, evidence: evidence() }] });
}
export function scenario(): { modules: ModuleRecord[]; input: ModuleChangeInput } {
  const schema = moduleRecord("schema"), editor = moduleRecord("editor"), renderer = moduleRecord("renderer");
  consume(editor, "schema", "schema-shape", ["shape"]);
  consume(renderer, "schema", "schema-persistence", ["persistence"]);
  return { modules: [schema, editor, renderer], input: { schemaVersion: 1, projectId: "fixture", revision: "r1",
    paths: [{ path: "src/schema/types.ts", kind: "staged" }], changes: [
      { moduleId: "schema", kind: "contract", contractId: "public", trigger: "shape", evidence: evidence() },
    ] } };
}