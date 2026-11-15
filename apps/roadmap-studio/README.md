# Roadmap Studio

Roadmap Studio is a reusable local app for feature context, agent handoffs, project change impact, and human review. It stores canonical feature records under a project's `docs/roadmap/` directory and generates compact `docs/roadmap.json` and `docs/roadmap.md` projections.

Other projects can follow the [Chinese migration guide](../../docs/technical/roadmap-studio-migration-guide.zh-CN.md) to adopt the storage contract, single-project mode, or persistent multi-project mode.

## Agent operating guide

Updated: 2026-11-08. Use this section for current agent procedure; use the
technical design documents for rationale and the canonical Feature for remaining
work. Roadmap is an agent organization system and a human review surface.

### Choose the right record

| Record | Responsibility |
| --- | --- |
| Feature / iteration | A bounded outcome, stages, scope, next actions and acceptance; keep the Feature ID stable. |
| Program | Shared direction across independent Features; read live membership separately from historical narrative. |
| Category | One optional primary browsing/work type per Feature; project-defined names and order, independent of Program and status. |
| Module | Long-lived code responsibility, path scopes, provider contracts and consumer-owned dependency assumptions; survives Features and sessions. |
| Thread / Changeset / Handoff | Current work focus, a concrete work unit and resumable context; associate existing modules/reports through `moduleRefs`. |
| Bus / Attention | An explicit collaboration request / a derived review reminder; handling either does not prove compatibility. |
| Acceptance evidence | Actual test/review outcomes, limitations and revision context; recommendations alone are not passed evidence. |

Feature dependencies, module dependencies and `moduleRefs` have separate meanings.
An edge in the module graph is a consumer assumption about a provider contract.
`moduleRefs` associates work with existing modules/reports; it does not create
relationships or infer dependencies from changed paths.

### Start or resume work

1. Read the project's AGENTS.md and current project status. Read docs/roadmap.md
   for orientation, then the relevant canonical feature.json and note.md. Inspect
   current program/source relations when applicable; older prose may be stale.
2. With MCP, call `list_projects` and use its returned projectId on all scoped calls
   in multi-project mode. Do not derive the ID from a folder name. Read
   `read_agent_bus_summary` and `list_attentions` for the current Feature. Read the
   latest relevant Handoff/Thread from the project's canonical records.
3. Before code changes, call `list_modules`, then `get_module` for the affected
   responsibilities and their provider/consumer declarations. Follow existing
   `moduleRefs`, inspect path scopes, contracts, assumptions and recommended checks.
   An empty list means coverage is unknown. Do not treat it as permission to skip
   declaration maintenance for a new module or cross-module change.
4. Choose the smallest implementation slice and actual verification. When using
   work records, associate relevant existing module/report IDs with the Feature
   or Thread. `moduleRefs` requires projectId, moduleIds and analysisIds; either
   array may be empty. It is optional in the schema, not automatically populated.

Without MCP, use the shared CLI/REST operations documented below, or read the
canonical files. Prefer validated store operations for writes. Preserve current
revision checks; never overwrite another agent's declaration to resolve a conflict.

### Maintain module contracts during implementation

- Create a module for a durable responsibility when this task introduces one or
  needs to describe an existing uncovered boundary. Scope backfill to the work at
  hand; do not register every file or fabricate a complete project graph.
- Record a provider's public promise, invariants and checks on the provider.
  Record a consumer's `providerModuleId`, `contractId`, reason, change triggers and
  checks in the consumer's dependencies. Maintain paths and lifecycle as ownership
  changes; references to archived providers remain reviewable.
- Update these declarations when adding/removing a cross-module dependency or
  changing public shape, behavior or persistence. Internal changes may require no
  declaration edit after inspection; explain that result at handoff.
- Read relevant implementation, callers and tests before writing a relationship.
  `reviewState` is declared, inferred or reviewed. Use declared/inferred when not
  reviewed; record real evidence sources and revision context, and leave unknown
  verification out. Never claim reviewed/current evidence merely to clear a warning.
- Only set `exposesContracts` for consumer contracts actually affected through the
  dependency. Do not propagate to every reachable module automatically.
- For a relevant boundary change, `analyze_module_impact` can persist an advisory
  report. Inputs and source revision labels are caller-supplied: inspect changed
  paths and classify effects honestly. Use `get_module_analysis` to check current
  declaration freshness. After late work associations, `route_module_analysis`
  explicitly to deliver relevant review reminders.

### Continue an existing session and hand off

Read this guide again after resuming an older session. Recheck Bus and Feature
Attention when scope changes and before stage handoff. For continued polling use
`read_bus_feed` and retain its returned `revision` as `since`. If handling a request,
update its status and resolution honestly. Acknowledge a reminder separately from
running its suggested checks; a historical Handoff's freshness is captured context.

At a meaningful stage boundary:

- Update the canonical Feature stage, nextActions and resumePoint, with actual
  evidence and limits. Respect its optional/handoff-required/completion-required
  acceptance policy. Extracted iteration history stays read-only; continue in the
  independent target Feature.
- Record module maintenance in existing update/Handoff text as updated (IDs and
  changes), inspected/no change needed (reason), or unresolved (gap and next step).
  This is a reporting convention, not a new required schema field or completion gate.
- Include relevant `moduleRefs`, report IDs, unresolved findings and executed versus
  unexecuted checks. Handoffs can inherit references and capture moduleReview;
  reread reports for current declaration freshness rather than trusting old labels.
- Do not hand-edit docs/roadmap.json or docs/roadmap.md. Validated mutations rebuild
  them; after intentional manual canonical edits run bun run roadmap:reindex.

### Current capabilities and limits

Module persistence, advisory analysis, explicit work associations, Attention
routing, Handoff review context and read-only graph visualization are implemented.
The graph and its accessible list expose declarations, diagnostics and historical
report overlays. Missing edges do not establish independence. Recommended checks
never execute through this workflow, and acknowledgement is not test success.

Authentic staged/unstaged/untracked Git snapshot collection, the fresh-context
agent pilot and opt-in executable compatibility verification remain pending.
MCP does not currently inject this guide into initialization or send it into
already-running conversations. These document rules require agents to read them;
Bus summaries and feeds are pull mechanisms, not guaranteed push notifications.
Mock graph data is synthetic manual-review material, never declaration evidence
for the real project.

## Layout

```text
apps/roadmap-studio/
├── src/server.ts       # local REST server and static roadmap host
├── src/cli.ts          # local maintenance commands
├── src/mcp.ts          # stdio MCP server
├── src/config.ts       # project/docs root configuration
├── src/data.ts         # configured Roadmap runtime
└── src/roadmap/        # domain, store, projection, and impact modules
```

The app accepts either a project root or a docs root. By default it uses the current working directory as the project root and `<projectRoot>/docs` as the docs root.

## Run

The web server defaults to `http://127.0.0.1:14177/`. Set `ROADMAP_PORT` to override the port.

```sh
bun apps/roadmap-studio/src/server.ts -- --project-root E:/path/to/project
bun apps/roadmap-studio/src/cli.ts -- --project-root E:/path/to/project reindex
bun apps/roadmap-studio/src/mcp.ts -- --project-root E:/path/to/project
```

The same options can be supplied with `ROADMAP_PROJECT_ROOT`, `ROADMAP_DOCS_ROOT`, or `ROADMAP_PROJECTS_ROOT`. Supported options are `--project-root`, `--docs-root`, `--projects-root`, `--projects-index`, and `--public-root`.

For a local Roadmap page that switches between projects, point the server at a workspace folder whose immediate subdirectories contain project `docs/roadmap/` folders:

```sh
bun apps/roadmap-studio/src/server.ts -- --projects-root E:/roadmap-workspaces
```

The page exposes `GET /api/roadmap/projects` and scopes overview/detail requests with `?project=<id>`. Single-project launch remains the default.

## Storage contract

A consuming project provides `docs/roadmap/features/<id>/feature.json` and optional `note.md`. Under `docs/roadmap/`, context directories include `threads`, `changesets`, `events`, `attentions`, `handoffs`, `bus`, and `reviews`; long-lived declarations live in `modules/<projectId>/` and durable advisory snapshots in `module-analyses/<projectId>/`. `roadmap.json`, `roadmap.md`, and `roadmap-attentions.json` are generated projections.

## Compatibility

The existing lumen commands under `scripts/` remain compatibility entry points. The standalone app is the reusable implementation boundary for other projects.

## Verification

The external project smoke tests copy `test/fixtures/external-project` into a temporary directory, create a feature, and read it through the local HTTP handler. They assert that canonical files and projections are written under that temporary project. `portable-project.test.ts` covers an empty external project as well.

```sh
bun run typecheck:roadmap:studio
bun run test:roadmap:studio
```

From the repository root, the compatibility scripts are `dev:roadmap:studio`, `roadmap:studio:cli`, and `mcp:roadmap:studio`. From another project, invoke the App paths directly and pass `--project-root` or `--docs-root`.


## Persistent multi-project mode

Roadmap Studio can run as one long-lived local MCP service for several projects.
Pass `--projects-root` to discover immediate project folders that contain a
`docs/roadmap/` directory. The service keeps project metadata in memory for the
process; canonical feature folders remain inside each project's own repository.

Use `list_projects` first. Every project-scoped tool call must then include the
returned `projectId`, for example:

```json
{
  "name": "create_feature",
  "arguments": {
    "projectId": "fishman",
    "id": "storage-ui-equipment-integration",
    "title": "Storage UI and Equipment Integration",
    "status": "now",
    "summary": "..."
  }
}
```

Project resources use explicit URIs such as
`roadmap://projects/fishman/features/storage-ui-equipment-integration`.
Single-project launch keeps the existing optional `projectId` and legacy
`roadmap://features/...` resources for compatibility.

## Project index for external projects

When projects do not share one immediate workspace folder, add a project index at `docs/roadmap-projects.json`:

```json
{
  "version": 1,
  "projects": [
    {
      "id": "sslens",
      "name": "SSLens",
      "projectRoot": ".."
    },
    {
      "id": "fishman",
      "name": "FishMan 5.7 5.8",
      "projectRoot": "E:/ue/fishman 5.7 5.8"
    }
  ]
}
```

`projectRoot` is resolved relative to the index file when it is relative. An absolute path can point to any local project. The server automatically reads this file when it exists under the current project's `docs/` directory. You can also pass an explicit index with `--projects-index` or `ROADMAP_PROJECTS_INDEX`. Use either a project index or `--projects-root` for a process, not both.

## Agent Bus notifications

Roadmap Bus is available through both REST and the stdio MCP server. It is a
persistent, project-scoped inbox for requests between Features and between a
human and an Agent. In multi-project mode, every MCP call requires `projectId`
and every HTTP request selects a project with `?project=<id>`.

Use `read_agent_bus_summary` at Agent startup, or read the equivalent MCP
resource `roadmap://projects/<id>/bus/agent-summary`. The summary includes the
current cursor (`revision`), status counts, and unfinished requests. The
unfinished statuses are `open`, `acknowledged`, `in-progress`, and `blocked`;
`completed` and `declined` are retained in the store but omitted from the active
request list.

For lightweight polling, call `read_bus_feed` with the previous `revision` as
`since`. If `changed` is false, no requests are returned. The matching HTTP
endpoint is `GET /api/roadmap/bus/feed?since=<revision>`. This is a cursor-based
read interface rather than a push channel, so an Agent can poll without a
long-lived connection.

MCP Bus operations are `list_bus`, `get_bus_request`, `create_bus_request`,
`update_bus_request`, and `delete_bus_request`. The HTTP equivalents are the
existing `/api/roadmap/bus` CRUD routes, plus
`GET /api/roadmap/bus/agent-summary` and `GET /api/roadmap/bus/feed`.

For the complete task lifecycle, follow the [agent operating guide](#agent-operating-guide). Bus-specific startup sequence:

1. Call `list_projects` when using multi-project mode.
2. Read the project `roadmap/agent` resource and the Bus startup summary.
3. Review requests targeted at the current Feature before starting work.
4. Move a request to `in-progress` when work begins and `blocked` when it cannot
   proceed; include a resolution note when completing or declining it.
5. Keep the returned Bus cursor for the next polling check and include the Bus
   state in the next handoff when it affects continued work.

## Programs and feature extraction

A program (`kind: "program"`) records shared direction, scope and decisions.
Features use an optional `programId` for one primary program in the same project.
Programs cannot nest or contain iterations. Omit `kind` for legacy features;
set `programId` to `null` to detach a feature. Feature folders stay flat.
An optional, immutable `origin: { featureId, iterationId? }` records provenance
independently of program membership.

The homepage **New program** form creates a program. Program details list live
members and provide **New feature**. Feature details provide a membership selector,
source/program navigation, and **Extract ... to a feature** for local iterations.
Extracted iterations show a read-only historical goal, acceptance and evidence view
with a link to the new feature. Static mode shows relationships without write controls.
Programs show derived member counts instead of an averaged progress bar; members
remain visible as independent homepage cards.

REST operations (append `?project=<id>` in multi-project mode):

```text
POST  /api/roadmap/features                           # kind, programId, origin
PATCH /api/roadmap/features/:id                       # kind or programId
GET   /api/roadmap/features/:id/relations
POST  /api/roadmap/features/:id/iterations/:iterationId/extract
```

An extraction body requires `id`; `title`, `summary` and `programId` are optional.
Membership and extraction support the source feature ETag in `If-Match`; stale
revisions return 412. The UI sends the revision it loaded with the feature.
Extraction creates one canonical feature with `origin`, preserving the source
record. It starts planned at 0%, resets structured acceptance to pending, and does
not copy evidence. The origin derives the frozen source iteration and active
iteration/evidence projections, including when the new feature is archived.
Duplicate extraction and writes to the old iteration return 409. New work belongs
in the extracted feature. Existing acceptance policies continue to apply.

MCP exposes `get_feature_relations` and `extract_iteration`; `create_feature` accepts
`kind`, `programId` and `origin`, and `update_feature.patch` accepts kind/membership.
Every call requires `projectId` in multi-project mode. Agent briefs and generated
Markdown include live organization context. Read that context alongside shared
program scope and source history: historical narrative may predate current
acceptance findings. Existing MCP clients must reconnect to load new tool schemas.

Limits: one main program, no nested programs, no automatic shared-decision
invalidation, and no multi-file transaction promise. API/MCP writes validate
relationships; manual edits must preserve them. If projection generation fails
after a canonical write, reindex before retrying an extraction.

Validation: `bun test apps/roadmap-studio/test` and
`bun run test:roadmap:programs:browser`, alongside the existing browser suites.

## Project navigation while scrolling

Multi-project pages reserve a 176px project rail on desktop (1100px and above).
Its page-toned background and fine right separator span the full viewport height
from the initial layout, staying 12px from the main content. The Projects label
and list align near the top. Once the top project navigation scrolls
above the viewport, they fade in over 200ms without moving
or resizing cards. A 32px threshold buffer avoids flicker; pointer/focus interaction
keeps the list available until the user leaves it. Hover or focus reveals complete
project names and directories. Reduced-motion mode changes state immediately.

Below 1100px a compact current-project button opens a scrollable list with full
names and directories. Escape and selection return focus to the button; clicking
outside dismisses the list. Feature, Bus and module-graph dialogs suppress the
navigation. Single-project and static pages retain their original layout. Both
navigation surfaces use the existing project selection and stale-response guard.

Verification: `bun run test:roadmap:navigation:browser` covers reserved geometry,
handoff/hysteresis, keyboard/pointer retention, full labels, asynchronous switching,
dialogs, mobile disclosure, reduced motion, long lists and single/static fallback.

## Feature categories

The overview defaults to category groups; switch **Group by** to Status to use the previous lanes. Status filtering and collapsed categories are remembered locally per project. Cards retain their status, and category groups sort by status then recent modification. Static exports support the same browsing controls.

Use **Manage categories and batch assignment** to create, rename, reorder or delete project categories and assign selected Features. Feature details also offer a primary-category selector. IDs remain stable across renames. Missing membership is Uncategorized. Deleting a category clears its memberships, including archived Features; notes, progress, Program relations, acceptance and evidence remain intact.

Canonical definitions live in `docs/roadmap/categories.json` as `{schemaVersion:1,items:[{id,name}]}`; array order is display order. Features optionally store `categoryId` (string or null). Older projects need no migration. Generated JSON includes categories and memberships; agent Markdown and MCP summaries expose membership.

All operations share the project store and writer lock:

- REST: `GET/PUT /api/roadmap/categories?project=<id>`; PUT accepts `{items}` and requires the exact collection ETag in `If-Match`. `POST /api/roadmap/categories/assign?project=<id>` accepts `{assignments:[{featureId,categoryId,revision}]}`. The overview returns `categoryRevision` and `categoryFeatureRevisions`; Feature GET also returns its ETag. Multi-project category routes require explicit project selection.
- MCP: `list_categories`, `replace_categories({items,revision})`, `assign_categories({assignments})`, with `projectId` in multi-project mode. `get_feature` and `list_features` return Feature revisions for batch assignment. Feature create/patch accepts `categoryId` too. Restart a running MCP server and refresh tool discovery after upgrading.
- CLI: `category list <projectId>`, `category replace <projectId> @categories.json <revision>`, `category assign <projectId> @assignments.json`, using the same project discovery options as module commands. JSON arguments also accept inline JSON; preserve the quotes inside returned revision strings when passing argv.

Every batch entry is validated before any writes. Exact revisions prevent stale overwrites; reload on conflicts. Canonical files are replaced atomically under the shared lock, but batches and category deletion span multiple files and are not crash-atomic transactions. An interrupted batch may need reapplication with fresh Feature revisions; `reindex` only repairs projections. Deletion clears memberships before removing definitions to avoid creating dangling IDs on interruption.

Verification: `bun test apps/roadmap-studio/test/categories.test.ts` and `bun run test:roadmap:categories:browser` cover legacy compatibility, CRUD/order, archived memberships, unchanged acceptance, conflicts and full-batch validation, transport parity, project isolation, keyboard/mobile/static browsing, remembered preferences and unfinished management forms during background refresh.

## Advisory module contracts (domain core)

The first two module-contract stages are implemented as an IO-free domain API:

- `src/roadmap/module-model.ts`: project-scoped modules, provider contracts, consumer-owned dependency assumptions, inert check recommendations and advisory result types.
- `src/roadmap/module-validation.ts`: strict schema/reference-shape validation. Missing external provider/contract references remain analysis findings; invalid local exposure mappings are rejected.
- `src/roadmap/module-paths.ts`: canonical project-relative paths and segment-based `*`/`**` matching.
- `src/roadmap/module-impact.ts`: `analyzeModuleImpact(records, input)` returns matched responsibilities, contracts, outgoing assumptions, local checks and evidence-backed findings. The API is also re-exported by `src/data.ts`; direct domain imports avoid runtime/store initialization.

Inputs declare `schemaVersion: 1`, `projectId`, a snapshot `revision`, optional `currentRevision`, path entries with `planned`/`staged`/`unstaged`/`untracked` kind, and explicit internal or contract-change classifications. Contract triggers are `shape`, `behavior`, `persistence` or `unknown`; consumer triggers support `any`. A dependency propagates only through its explicit `exposesContracts` mapping. Unknown propagated semantic effects match all downstream trigger types conservatively. Traversal has a depth limit (default 8, configurable 1-32) and a 2,000-item queue budget; truncation is an explicit finding.

Results always use `mode: advisory` and `coverage: declared-only`. A missing warning is not proof of safety. Internal-only suppression requires current evidence and reviewed, current public contracts. Unreviewed/inferred declarations, missing contracts, ambiguous scopes and stale evidence stay visible. Review acknowledgement and actual test success are not modeled as equivalent.

Revision/evidence identities are caller-supplied, not discovered or authenticated by this core. A future Git adapter must include dirty working-tree state, not just HEAD. Revision changes conservatively invalidate evidence even when they may be unrelated; finer evidence invalidation remains a later optimization.

The pure analyzer remains IO-free. The module store and transport adapters described below persist declarations and analysis snapshots, route Attention/Handoff context and expose the relationship UI. Git diff collection and executable checks remain unimplemented. Existing Feature dependency semantics and acceptance policies are unchanged.

Focused acceptance command from the repository root:

```sh
bun run test:roadmap:modules
```

The version-1 typed fixture has hand-authored expected assertions, controlled revisions and no LLM/network dependency. It covers direct/conditional consumers, cyclic/diamond propagation, deduplication, bounded traversal, invalidation, unknown/overlapping scopes, inactive/missing references, cross-project isolation and deterministic non-mutating output. It tests analyzer correctness, not real application compatibility checks.
## Module storage and advisory reports (stage 3 increment)

`store.modules` shares the project writer lock and atomic file replacement with the existing Roadmap store. Records live at `docs/roadmap/modules/<projectId>/<moduleId>.json`; analysis snapshots live at `docs/roadmap/module-analyses/<projectId>/<analysisId>.json`. No Feature is required. Create rejects duplicates; full replacement requires the exact current module revision, including when archiving/restoring via `lifecycle`. There is no hard delete or implicit dependency cleanup: references to archived providers remain review findings.

A durable report retains its validated input and the complete declaration snapshot; findings are recomputed by the domain analyzer on read. Its content-derived ID makes repeated identical inputs against identical declarations idempotent. Historical declarations are never silently replaced. Declaration changes mark a read report stale. A supplied `currentRevision` additionally checks source-snapshot freshness. Neither field independently authenticates Git state, and recommended commands are never executed. An optional declaration collection revision guards analysis against concurrent declaration edits.

### MCP tools

- `list_modules({projectId, includeArchived?})` -> `{items, revision}` (revision covers all declarations, including archived ones).
- `get_module({projectId, moduleId})` -> `{module, revision}`.
- `create_module({projectId, module})` and `replace_module({projectId, moduleId, module, revision})`.
- `analyze_module_impact({projectId, input, declarationsRevision?})` -> durable snapshot plus advisory brief and declaration freshness.
- `list_module_analyses({projectId})` and `get_module_analysis({projectId, analysisId, currentRevision?})`.

Use the ID from `list_projects`; nested `module.projectId` / `input.projectId` must match the selected project. In single-project mode without a project index the ID is `default`. Existing MCP launchers delegate to the same app implementation; restart a long-running MCP server/client discovery to load the new tool list.

### REST

- `GET/POST /api/roadmap/modules?project=<id>` (GET accepts `includeArchived=true`).
- `GET/PUT /api/roadmap/modules/<moduleId>?project=<id>`; PUT requires exact `If-Match`, GET returns ETag.
- `GET/POST /api/roadmap/module-analyses?project=<id>`; POST takes `ModuleChangeInput` and optionally the declaration collection ETag in `If-Match`.
- `GET /api/roadmap/module-analyses/<analysisId>?project=<id>&currentRevision=<snapshot>`.

Project discovery requires explicit project selection for these new APIs. With no discovered projects, omit `project` and use `default` inside records. Existing local-host, same-origin, JSON body limits and error handling apply.

### CLI

Use the same project index/root options as MCP. JSON arguments accept `@path-to-json`; revisions are quoted hash strings returned by read operations (preserve those quotes when passing argv).

```sh
bun apps/roadmap-studio/src/cli.ts --projects-root /path/to/projects module list alpha
bun apps/roadmap-studio/src/cli.ts --projects-root /path/to/projects module create alpha @module.json
bun apps/roadmap-studio/src/cli.ts --projects-root /path/to/projects module get alpha schema
bun apps/roadmap-studio/src/cli.ts --projects-root /path/to/projects module-analysis create alpha @change-input.json
bun apps/roadmap-studio/src/cli.ts --projects-root /path/to/projects module-analysis list alpha
```

Replacement: `module replace <projectId> <moduleId> @module.json <revision>`; report replay: `module-analysis get <projectId> <analysisId> [currentRevision]`. Module listing accepts `--include-archived` after the project ID. Analysis creation optionally takes a declaration collection revision after its input.

Storage/transport acceptance: `bun test apps/roadmap-studio/test/module-store.test.ts`. This covers durable replay, missing-Feature discovery, stale declarations, exact revision conflicts, the shared lock, project/payload isolation, corruption, CLI/MCP/REST parity and competing CLI writers. It does not claim browser acceptance, source snapshot collection or actual application compatibility test execution.

### Work associations, attention routing and handoffs

Feature create/patch, Thread create/update, Changeset create and Handoff create accept optional `moduleRefs`:

```json
{"projectId":"alpha","moduleIds":["editor"],"analysisIds":[]}
```

Both ID arrays are required, may be empty and must contain unique existing records in that project namespace. Associations are independent of existing Feature `dependencies` and watch strings. The same validation applies through MCP, CLI and REST. Feature summaries, agent briefs and generated Markdown expose declared associations.

Analyzing a change automatically routes review findings to associated active (`now`/`ongoing`), unarchived Features. Associations can belong to the Feature, an active Thread focused on it, or a non-superseded Changeset in an active Thread. Programs do not receive these work reminders. Routing uses the finding's affected module IDs or an explicit report association; global unknown-path findings do not broadcast to every module. Reports without an active Feature remain durable and discoverable.

The stable project/report/target identity deduplicates Attention delivery, including across restarts. Replays preserve acknowledged, resolved and dismissed decisions. Rerouting a historical report marks open/reviewing reminders stale when its declarations have drifted. Attention acknowledgement is not verification. For associations added after analysis, explicitly reroute the retained report (or repeat the identical analysis):

- MCP: `route_module_analysis({ projectId, analysisId })`.
- REST: `POST /api/roadmap/module-analyses/<analysisId>/route?project=<id>` (no body required).
- CLI: `module-analysis route <projectId> <analysisId>` with the same project discovery options as other module commands.

Report persistence and routing each use the shared writer lock. If delivery fails after snapshot persistence, the error is surfaced; retry the same analysis or reroute to repair delivery without reopening prior decisions. These writes are retryable, not a multi-file transaction.

Handoff references prefer explicit input, then Thread associations, then the primary Feature's associations. Within that project, relevant report references already routed to the focus Feature are included as well. The store generates read-only `moduleReview` entries with report IDs, captured freshness, finding reasons, recommended check instructions and limitations. Historical handoffs retain their captured context; use `get_module_analysis` for current declaration freshness. Only declared/caller-supplied source identities are available until the Git adapter is implemented. No checks execute, verification results are not fabricated, and existing handoff acceptance policy behavior is preserved.

Workflow acceptance: `bun test apps/roadmap-studio/test/module-routing.test.ts`. The focused `bun run test:roadmap:modules` command includes the domain, storage/transport and routing suites.

### Module dependency visualization

Open **View full graph** in the compact **Module dependencies** summary. The modal workspace uses React Flow (`@xyflow/react`) for nodes, handles, edge selection and viewport interaction, with ELK (`elkjs`) for layered layout and orthogonal routes. The keyboard-accessible list and details consume the same canonical declarations. Cyclic modules use dashed outlines; ELK may reverse a cycle edge for layout without changing its canonical direction. The initial view fits all nodes and routes, including disconnected modules and missing-provider placeholders. Selecting a node or dependency opens dismissible declaration details without resetting the camera. No commands run from this view.

Scroll to zoom around the pointer, drag to pan, or use the zoom buttons and **Fit graph**. On the focused canvas, `+`/`-` zoom, arrow keys pan and `0` fits. Search highlights and centers matching modules without hiding the rest of the graph. **Focus selected** includes both consumers and providers; **Expand neighbors** adds another hop. **Overview** returns to all declarations. Counts distinguish visible from total nodes and dependencies. The accessible list and diagnostics are collapsed by default. Escape closes the workspace and restores its trigger; background refresh waits while it is open.

The canvas draws one connection per directed consumer/provider pair, with a count badge for multiple original dependencies. ELK routes use separate hollow consumer and filled provider ports. Default lines have no arrow markers; hover, keyboard focus and selection reveal a small direction cue. Selecting a bundled connection exposes each original contract, assumption and advisory finding. The list and dependency counts retain every canonical dependency, even when the canvas groups them.

Canvas sources live in `src/graph/`: `canvas.tsx` embeds React Flow, `layout.ts` adapts canonical graph data to ELK and `canvas.css` preserves the existing theme. The HTTP adapter serves app-owned `/roadmap-assets/canvas.js` and `canvas.css`, compiled together by `Bun.build` on first request and cached for the process lifetime. Assets are independent of selected project docs and require no CDN or manual production build. Install workspace dependencies with `bun install`; restart the local Studio server after changing canvas sources. The graph bundle loads only when the workspace opens. Failed loading leaves the declaration list usable and supports closing/reopening to retry. Static read-only Feature browsing remains available without graph APIs.

`GET /api/roadmap/modules/graph?project=<id>&includeArchived=true` returns the deterministic graph projection, declaration revision and ETag. Missing/archived providers, missing contracts, cycles, inferred/unreviewed declarations and stale evidence remain explicit. All coverage is declared-only; absence of an edge does not establish independence. Evidence consistency does not verify the live checkout.

Select an advisory report to overlay affected nodes/edges and inspect its finding reasons. Historical reports retain their analyzed source and declaration revisions; declaration drift is labeled stale. Switching projects resets graph selection, search and report overlay. Empty declarations and module API failures have explicit states.

Verification: `bun run test:roadmap:studio` covers the projection and read-only API; `bun run test:roadmap:graph:browser` covers keyboard selection, edge details, stale overlays, search, desktop/390px layouts, project isolation, empty declarations and API failure. A fresh-agent contract-discovery pilot remains pending.
