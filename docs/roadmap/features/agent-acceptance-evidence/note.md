# Agent-native acceptance evidence

## Context

Roadmap completion claims need inspectable evidence that a fresh Agent can
trust, repeat, or invalidate. This feature adds structured acceptance criteria,
revision-aware verification records, evidence artifacts, stale detection, and
handoff summaries while preserving existing string criteria and ordinary Feature
images.

## Decisions

- Keep `acceptanceCriteria: string[]` readable and writable during migration.
- Add structured criteria and evidence as first-class records rather than a
  single screenshot field.
- Keep ordinary Feature images for presentation; acceptance evidence belongs in
  an evidence asset area and carries criterion, iteration, revision, and
  environment context.
- Treat evidence as revision-scoped history. Direct relevant changes make the
  prior evidence stale instead of silently keeping it verified.
- Prefer executable checks and observable artifacts; do not store hidden
  chain-of-thought.
- Keep the full evidence surface in Feature review and expose only a compact
  verification summary on the homepage.

## Plan

1. Implement compatible model and validation. (done)
2. Add canonical persistence plus REST and MCP CRUD. (done)
3. Add Feature review status, evidence links, and evidence asset handling. (next)
4. Add stale invalidation and handoff / Agent startup summaries. (planned)
5. Dogfood Roadmap Studio and a second registered project. (planned)

## Current implementation

Phase 2 is complete. Evidence is still stored inside the canonical feature folder and `feature.json`, but it can now be managed as an independent resource:

- Store CRUD supports Feature-level and Iteration-level evidence.
- REST supports `/api/roadmap/features/:featureId/evidence` and `/api/roadmap/features/:featureId/iterations/:iterationId/evidence`; the `?iteration=` form remains compatible.
- MCP exposes `list_evidence`, `get_evidence`, `create_evidence`, `update_evidence`, and `delete_evidence`.
- Writes use the parent Feature revision, rebuild projections, and preserve project isolation.
- Verification: `bun run typecheck:roadmap:studio`; full Roadmap Studio suite: 28 passed, 0 failed.

The next Agent should implement the Feature review evidence surface, then stale invalidation and handoff summaries.

## Verification

Design phase complete on 2026-10-27. The implementation must add compatibility
coverage for legacy string criteria before changing transport behavior, then add
REST/MCP, stale-state, handoff, project-isolation, and browser review checks.

## Agent Update Protocol

Update this Feature when the evidence schema, invalidation rule, transport
contract, review UI, or handoff summary changes materially. Record the covered
revision and limitations for every implementation slice. Before starting work,
read `docs/technical/agent-acceptance-evidence-design.md` and inspect the
current Roadmap Studio model and iteration tests.

## Links

- `docs/technical/agent-acceptance-evidence-design.md`
- `docs/technical/roadmap-studio-design.md`
