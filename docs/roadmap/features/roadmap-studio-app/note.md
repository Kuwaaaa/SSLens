# Roadmap Studio independent app

## Context

Roadmap Studio has been extracted from lumen's repository scripts into a reusable local app. Feature folders remain canonical storage; `roadmap.json`, `roadmap.md`, and attention indexes are generated projections for humans and agents.

## Decisions

- `apps/roadmap-studio/` owns configurable runtime, storage, projection, REST, MCP, and CLI boundaries.
- `projectRoot` and `docsRoot` are explicit configuration; the app has no lumen path dependency.
- The preferred adoption model is one long-running local MCP service managing registered project folders.
- Each project keeps its own canonical `docs/roadmap/` data. The service registry stores project IDs, paths, and display metadata only.
- Multi-project MCP tools and resources should use explicit `projectId` scope; single-project CLI/HTTP modes remain available for maintenance and browser review.
- The workflow template remains independently usable; the app is an optional implementation layer for projects that want local CRUD and agent transport support.

## Current implementation checkpoint

### Feature workspace ordering (2026-11-12)

The owner approved a presentation change: open Overview with all Stages expanded,
then execution context and Next actions before iteration details. Feature summary,
screenshots, category, scope, updates and references follow. Organization is a peer
tab alongside Overview and Feature review and owns the existing Program membership,
member creation and origin navigation. Fresh opens select Overview at scroll top;
same-Feature mutations retain the selected tab. Current stages have stronger text
and an explicit current-step accessibility marker.

This is a rendering/navigation change using existing canonical fields. Stage order,
acceptance, Program relationships, extraction history and persistence semantics are
preserved. Existing tab and organization renderers retain ownership; no new layer or
cross-module dependency was introduced. Large stage lists still require scrolling.

Dependency maintenance: updated `roadmap-overview` with a declared
`feature-workspace-navigation` contract and associated this Feature with the module.
Existing provider/consumer declarations were inspected; no dependency changes were
needed. This scoped declaration does not claim complete workspace coverage.

Browser verification covers API/static defaults, expanded done/now/planned stages,
current-step semantics, keyboard Organization activation and return, 1440/390px
first-view visibility and overflow, and same-Feature reopen behavior. Program
creation/membership/extraction, category controls and multi-project navigation
remain covered by their existing browser suites. Category navigation selectors were
scoped to the top project navigation after the new project dock introduced duplicate
project-ID matches. Fixture screenshots are under `tmp-shots/roadmap-feature-stages-*.png`.

Implemented by 2026-10-25:

- feature folders remain canonical and the generated index stores overview data;
- multiple feature iterations are available through the store and local REST API;
- review sessions and typed annotations are available through the store and local
  REST API, including feature/iteration/stage links and stale-capable targets;
- feature notes have a safe browser-side Markdown rendering path;
- home and Thread workspace surfaces include handoff summaries and iteration
  context;
- the standalone App remains the reusable implementation boundary and lumen
  compatibility commands remain available.

The remaining work for the current slice is the final browser interaction for
selecting rendered note text, creating an annotation and changing its status,
plus browser acceptance coverage for these surfaces. Typed asset manifests,
package export/import and persistent project registration are later cuts.

## Verification

The following checks were previously recorded as passing on 2026-10-24 and
remain the baseline to rerun after the current UI slice:

- `bun run typecheck:roadmap:studio`
- `bun run test:roadmap:studio`
- `bun run typecheck:roadmap`
- `bun run test:roadmap`
- `bun run test:roadmap:browser`
- external project fixture and temporary project CLI smoke tests

The current implementation checkpoint must not be marked complete until the
browser flow covers rendered Markdown, iteration summary, handoff context and
annotation creation/status updates.

## Handoff

The next Agent should read this feature note, `docs/technical/roadmap-studio-design.md`
section 7, and the current browser test scripts before editing. Continue from the
feature-workspace review interaction: preserve the existing review session and
annotation API, add or finish selection-based annotation controls, then add the
smallest meaningful browser assertions. Run the scoped typecheck, unit tests and
browser checks, record exact results and changed files in a new handoff, and
reindex only after canonical feature data changes. Keep project scope explicit;
do not copy Roadmap Studio feature folders into consuming projects.
