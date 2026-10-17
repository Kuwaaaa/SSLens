# Roadmap Page

Status: ongoing
Progress: 100 (current implemented storage/API/overview cut, not the full future studio)
Current stage: Content review and local operator form planning
Last worked: 2026-10-12

## Context

Roadmap is a local/static-first project notebook. Each feature owns feature.json
and note.md under docs/roadmap/features/<id>/. The overview index and agent
Markdown are generated, not independent mutable sources. Existing specialized
notes/design documents may remain linked in their original locations.

## Decisions

- Keep Roadmap out of apps/server and the lumen database.
- Shared public module: scripts/roadmap-data.ts; separate model/store/projection concerns.
- REST and MCP use identical domain mutation rules.
- DELETE archives reversibly; physical deletion is not exposed.
- Local-only loopback HTTP, origin checks and no remote auth.
- Atomic single-file commit plus recoverable index/Markdown rebuild, not a multi-file transaction.
- Preserve existing feature IDs, context and original ordering during migration.
- Compact equal-size cards across lanes, lazy ID-based details and static HTTP fallback.
- Full detail text remains accessible; no operator registration/edit form yet.

## Verification

- bun run test:roadmap: 21 isolated storage/API/MCP tests, including both stdio framings.
- bun run typecheck:roadmap: strict TypeScript boundary check.
- bun run test:roadmap:browser: actual API/static fixtures, equal card dimensions,
  duplicate-title identity, full detail sections, archive filtering, keyboard and mobile overflow.
- bun run roadmap:reindex: rebuild canonical feature projections.

## Next actions

Review real feature wording and which content may be published. If requested,
design a local registration/edit form consuming the existing template/CRUD API.
Keep release state in project-status.md and update roadmap only at stage boundaries.

## References

- docs/technical/roadmap-studio-design.md: current implementation and recovery contract.
- docs/technical/agent-roadmap-design.md: broader reusable product direction.
- docs/ARCHITECTURE.md section 14: recommended deep-module boundaries.
