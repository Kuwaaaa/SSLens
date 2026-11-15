# Example Project Agent Instructions

This file is a filled-in example of the portable agent protocol.

## Source of truth

- Current implementation and near-term plan: `docs/project-status.md`
- Stable collaboration context: `docs/USER_CONTEXT.md`
- Agent-readable roadmap: `docs/roadmap.md`
- Product direction: `docs/product-overview.md`
- Architecture: `docs/architecture.md`

## Start of every task

1. Read this file and `docs/project-status.md`.
2. Read `docs/roadmap.md` and identify the feature ID.
3. Read that feature's `feature.json` and `note.md`.
4. Inspect relevant callers, code, and tests.
5. Choose the smallest useful implementation slice.

## Scope and completion

Preserve existing behavior, respect feature scope and exclusions, and do not
silently expand product or architecture scope. Run scoped checks and report
passed, failed, skipped, and blocked verification separately. Leave a resume
point and do not commit unless explicitly requested.
