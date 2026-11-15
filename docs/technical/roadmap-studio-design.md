# lumen Roadmap Studio Design

Updated: 2026-11-08
Status: independent Roadmap Studio App is implemented; lumen compatibility entry points remain active

For the reusable cross-project direction, read `agent-roadmap-design.md`.
For step-by-step adoption by another project, read `roadmap-studio-migration-guide.zh-CN.md`.
For the proposed productization boundary, read `../superpowers/specs/2026-10-24-roadmap-studio-productization-design.md`; it is the current design under review and does not replace this implementation contract until approved.
For the Thread soft-boundary, Changeset, project change ledger and cross-feature attention design, read `../superpowers/specs/2026-10-24-roadmap-thread-impact-design.zh-CN.md`; it is the implementation preparation document for the next Roadmap Studio slice.
For Agent-native acceptance evidence, verification records, revision-aware evidence, and handoff summaries, read `agent-acceptance-evidence-design.md`; it is the registered implementation plan for the next productization slice.
This document is the current lumen implementation contract, not a cloud-service plan.

## Agent reading route

For task start/resume, module dependency maintenance, work coordination and stage
handoff, follow the [agent operating guide](../../apps/roadmap-studio/README.md#agent-operating-guide).
Read the project's AGENTS.md first and current canonical Features for remaining
work. This document describes implementation boundaries, not the daily checklist.
Module contracts, advisory routing and the read-only dependency graph are delivered;
authentic Git snapshots, fresh-context pilot and executable checks remain pending.

## 1. Goal and boundaries

Roadmap supports a readable public overview, local feature maintenance, and
agent resume context. It is a project notebook, not a task-management replacement.
`docs/project-status.md` remains the source of truth for current implementation
and release verification; roadmap records accepted feature intent and stage boundaries.

Roadmap has no routes, tables, migrations, authentication or runtime in
`apps/server`. Local REST and stdio MCP share the same module. Static publication
is a separate read-only workflow and must not include private notes accidentally.

## 2. Reusable boundary

Roadmap Studio has a reusable workflow layer and a lumen project profile. The
workflow layer is published in `tools/agent-workflow-template/` and contains the
agent entry point, feature-led planning, stages, scope boundaries, handoffs,
decisions, and verification conventions. These conventions are portable to
other repositories.

The Roadmap Studio core provides optional implementation support: canonical
feature storage, validation, generated projections, local REST, MCP, and CLI
transports. It should remain independent of lumen product concepts.

The lumen profile owns product vocabulary, feature records, source-of-truth
documents, status descriptions, visual styling, and project-specific guardrails.
Another project should copy the workflow template and create its own profile; it
should not import lumen's Feature data as a prerequisite for using the workflow.

The supported adoption levels are:

1. Workflow template only.
2. Workflow template plus Roadmap Studio core.
3. A project-specific profile built on both.

The current lumen repository is the reference profile and implementation, not the
definition of the reusable workflow.

### Independent App boundary and migration status

The independent Roadmap Studio App is implemented at:

```text
apps/roadmap-studio/
  package.json
  README.md
  tsconfig.json
  src/
    data.ts         # configured runtime and public data boundary
    server.ts       # HTTP process bootstrap
    config.ts       # project-root/docs-root resolution
    model.ts        # domain contracts and validation
    store.ts        # canonical feature-folder persistence
    projection.ts   # roadmap.json, roadmap.md and agent projections
    impact.ts       # changeset/event/attention matching
    http.ts         # local REST transport
    mcp.ts          # stdio MCP transport
    cli.ts          # local command-line transport
```

The reusable implementation lives under `apps/roadmap-studio/`. Active lumen
compatibility entry points delegate to this App:

```text
scripts/roadmap-data.ts       # lumen-configured App runtime and exports
scripts/roadmap-http.ts       # App REST exports
scripts/roadmap-mcp.ts        # App MCP entry point
scripts/roadmap-cli.ts        # App CLI entry point
scripts/serve-roadmap.ts      # App HTTP server entry point
```

Do not treat older `scripts/roadmap/*.ts` copies as the source for new behavior.
Make domain, persistence and generated-agent-document changes in the App. Existing
wrappers preserve lumen commands; removing them requires updating downstream users.

The App accepts a project profile through a filesystem configuration rather than
importing lumen modules. The normalized configuration is:

```ts
type RoadmapProjectConfig = {
  projectRoot: string;
  docsRoot: string;
  roadmapRoot: string;
  publicRoot?: string;
};
```

Resolution order is explicit and stable:

1. `--project-root <path>` or `ROADMAP_PROJECT_ROOT` selects the project root.
2. `--docs-root <path>` or `ROADMAP_DOCS_ROOT` selects the docs directory.
3. If neither is provided, the current working directory is the project root and
   `<projectRoot>/docs` is the docs directory.
4. `roadmapRoot` defaults to `<docsRoot>/roadmap`.
5. `publicRoot`, when supplied, is the directory containing the generated or
   published overview assets; it does not change canonical storage.

A project can therefore use the App without adopting lumen's repository layout by
pointing it at a compatible docs directory. The App must create or validate the
expected `roadmap/` subdirectories and must never infer a project's product rules
from its source code. A future config file may make these values persistent, but
environment variables and CLI flags are the initial portable contract.

The first extraction keeps the lumen commands as aliases:

```text
bun run dev:roadmap    # current lumen compatibility server
bun run mcp:roadmap    # current lumen compatibility MCP entry
bun run roadmap:cli    # current lumen compatibility CLI
```

After migration, the equivalent standalone commands will be exposed by the App,
for example `bun run apps/roadmap-studio/src/server.ts -- --project-root <path>` or a
packaged `roadmap-studio` binary. The exact package scripts are an implementation
detail; the project-root/docs-root contract and the local REST/MCP/CLI behavior are
what downstream projects should depend on.

## 3. Feature-owned storage

```text
docs/roadmap.json                         # generated overview and locations
docs/roadmap/features/<id>/feature.json   # canonical structured feature
docs/roadmap/features/<id>/note.md        # feature context / verification
docs/roadmap/features/<id>/assets/        # optional supporting files
docs/roadmap/threads/<id>.json             # Agent work context with a soft primary focus
docs/roadmap/changesets/<id>.json         # feature-aware work unit
docs/roadmap/events/<id>.json             # project change ledger facts
docs/roadmap/attentions/<id>.json         # generated cross-feature review attention
docs/roadmap/handoffs/<id>.json           # resumable Agent handoff
docs/roadmap/reviews/sessions/<id>/        # review session and annotations
docs/roadmap.md                           # generated agent projection
docs/roadmap.html                         # overview renderer
```

The index contains ID, title, status, phase, progress, current stage, summary,
update date, optional ordering/archive metadata and file locations. It does not
own scope, stages, updates or detailed planning fields. Reads scan feature folders,
so a missing or corrupt index cannot erase features. `order` belongs to the
feature and is projected into the index; otherwise IDs provide stable ordering.

Do not edit `roadmap.json` or `roadmap.md` by hand. After an intentional manual
edit to a canonical feature, run `bun run roadmap:reindex`. Prefer API/MCP writes
because they validate data and automatically rebuild projections.

Existing `docs/features/` documents are retained for historical compatibility
and links. Migrated feature notes now live in the feature directories; they are
not automatically synchronized with legacy copies. Specialized product or
technical design documents may remain at their existing paths and be linked
from a feature. Do not duplicate or migrate all project documentation by force.

## 4. Deep-module implementation

The App uses this ownership split under `apps/roadmap-studio/src/` (domain,
store and projection files are in its `roadmap/` subdirectory):

- `model.ts`: domain contracts, validation and statuses; no IO.
- `store.ts`: canonical persistence, mutations, locks and revision checks.
- `projection.ts`: pure summary/index and Markdown formatting.
- `impact.ts`: pure path/contract/dependency impact matching.
- `http.ts`: request parsing, HTTP methods, local access and responses.
- `mcp.ts`: stdio protocol/resources/tools using the same store.
- `cli.ts`: command parsing and operation dispatch.
- `config.ts`: path and profile configuration only.
- `data.ts`: configured runtime composition and public data boundary.
- `server.ts`: process bootstrap only.

The lumen compatibility files delegate to these operations. The App transports
do not duplicate feature mutation rules. Domain validation, persistence and
projection remain separate from transport concerns; this ownership split does
not require extra controller/service/repository layers.

Module declarations and advisory snapshots live in
`docs/roadmap/modules/<projectId>/` and
`docs/roadmap/module-analyses/<projectId>/`. The pure `module-*.ts` domain
files provide validation, path matching, advisory analysis, work routing and graph
projection; `module-store.ts` handles persistence. Graph data derives from the
canonical modules and never owns a second relationship database. The App README
contains the current tool/route contracts and agent maintenance procedure.

## 5. Registration contract

Required fields: `id`, `title`, `status`, `summary`.

```json
{
  "id": "example-feature",
  "title": "Example feature",
  "status": "planned",
  "summary": "A concise reader-facing outcome.",
  "scope": ["The independently useful first boundary"],
  "outOfScope": ["Adjacent work intentionally excluded"],
  "nextActions": ["Validate the first user interaction"],
  "stages": [{"id": "design", "title": "Design review", "status": "next"}]
}
```

Use `GET /api/roadmap/template` for the required fields, enums and minimal example.
IDs are immutable kebab-case, at most 100 characters. Titles are nonempty and at
most 180 characters; new/updated summaries are nonempty and at most 600 characters.
Progress is a finite number from 0 to 100. Lists, stage uniqueness, real calendar
dates and safe relative/HTTP(S) links are validated. Unknown fields are rejected.

Registration supplies timestamps, progress, empty lists and a managed note path,
and creates a note template with Context, Decisions and Verification sections.
Duplicate IDs return 409. `id`,
otePath`, `updatedAt`, `updates` and `archivedAt`
are not patchable: use log/archive operations instead. Optional planning fields
include phase, currentStage, why, scope, outOfScope, stages, links, resumePoint,
nextActions, lastWorkedAt and order.

Feature statuses: now, ongoing, next, planned, exploring, deferred, shipped.
`active` includes both now and ongoing; ongoing is continuous quality work, not backlog.
Stage statuses: planned, next, now, done, blocked, cut. New registrations and stage
list replacement allow at most one now stage. Selecting a now stage queues previous
now stages as next; it does not silently mark them done. Migrated legacy multi-now
records remain readable until explicitly normalized. Historical log backfills do
not move lastWorkedAt backwards.

## 6. Local REST and MCP

Start `bun run dev:roadmap`; default address is `http://127.0.0.1:14177/`.
`ROADMAP_PORT` overrides the port. The server binds to loopback, checks local hosts,
rejects foreign origins/cross-site requests, and provides no remote auth or CORS.
Treat it as a trusted local tool, not a public service.

```text
GET    /api/roadmap
GET    /api/roadmap/agent
GET    /api/roadmap/template
GET    /api/roadmap/features?status=active&includeArchived=false
POST   /api/roadmap/features
GET    /api/roadmap/features/:id
PATCH  /api/roadmap/features/:id
DELETE /api/roadmap/features/:id
POST   /api/roadmap/features/:id/archive
POST   /api/roadmap/features/:id/restore
POST   /api/roadmap/features/:id/updates
PUT    /api/roadmap/features/:id/stages/:stageId
GET    /api/roadmap/features/:id/note
GET    /api/roadmap/threads
POST   /api/roadmap/threads
GET    /api/roadmap/threads/:id
PATCH  /api/roadmap/threads/:id
GET    /api/roadmap/changesets
POST   /api/roadmap/changesets
GET    /api/roadmap/events
POST   /api/roadmap/events
GET    /api/roadmap/attentions?featureId=&status=
POST   /api/roadmap/attentions/:id/acknowledge
POST   /api/roadmap/attentions/:id/review
POST   /api/roadmap/attentions/:id/resolve
POST   /api/roadmap/attentions/:id/dismiss
GET    /api/roadmap/handoffs
POST   /api/roadmap/handoffs
```

The collection returns `{total, items}` with summaries; a single-feature GET
returns full structured context. JSON writes require `application/json` and are
limited to 256 KiB. POST registration returns 201, Location and ETag. GET and
mutation responses include ETag; send it as If-Match to avoid stale edits (412).
Without If-Match, serialized writes are last-writer-wins. Invalid input returns
422, absent features 404, unsupported methods 405, competing writers 409.

DELETE means reversible archive, not physical deletion. Archived features are
hidden by default, omitted from agent Markdown, and available through explicit
includeArchived or individual GET. Restore removes the archive marker.

`bun run mcp:roadmap` retains existing resources and exposes list_features, create_thread, update_thread, create_changeset, list_attentions, acknowledge_attention, resolve_attention, create_handoff,

The same store is available through `bun run roadmap:cli`. The first command set is intentionally small: `thread create/update`, `changeset create`, `attention list/acknowledge/resolve`, `handoff create`, and `reindex`. JSON can be supplied inline or with `@path/to/file.json`.
get_feature, create_feature, update_feature, append_update, set_stage_status,
archive_feature, restore_feature and export_agent_markdown. Tool failures use
isError rather than a successful-looking text result.

## 7. Iterations, review, Markdown and handoff flow

These records form one reviewable flow while keeping separate ownership:

```text
feature snapshot
  -> iteration and stage
  -> note/assets/evidence
  -> Markdown rendering
  -> human review session and annotations
  -> decision or follow-up iteration
  -> handoff for the next Agent
```

An **iteration** represents a bounded delivery or improvement cycle. It has its
own title, status, progress, goal and acceptance criteria, so a shipped `v1` can
remain visible while `v1.1` continues. The feature snapshot summarizes the
iterations; it must not collapse an ongoing improvement into the shipped
iteration's status.

A **review session** groups a human review at a point in the feature or an
iteration. An **annotation** belongs to that session and may target a rendered
block or a selected text range. Annotation state is review state, not feature
progress: an accepted or resolved annotation can lead to a decision, a stage
update, or a new iteration, but it does not silently mutate any of those records.
When the source revision no longer matches its anchor, the annotation becomes
stale and requires re-anchoring.

Markdown remains the authored document format. The browser renders it as
untrusted content using the safe renderer; the renderer's block IDs provide the
stable targets used by text-range annotations. Pre-rendered HTML may be an
export artifact, but uploading HTML is not a replacement for the Markdown
source. The compact home page shows a summary; the feature workspace exposes
the rendered note, iteration summary, handoff context and review information.

A handoff is the continuation boundary after an Agent's work unit. It records
what is true now, what was verified, what remains, and exactly where the next
Agent starts. It can reference the feature, iteration, stage, review session and
annotation IDs, but it does not replace their canonical records. Project-wide
changes are surfaced through the event and attention ledger so a thread can keep
its primary focus while still warning the next Agent about relevant changes
outside that focus.

### 7.1 Current implementation checkpoint (2026-10-25)

Implemented in the Roadmap Studio core and local API:

- feature-owned folders plus generated index and Agent projection;
- multiple iterations per feature with list/get/create/update operations;
- review sessions and typed annotations with revision checks, feature/iteration/
stage links, block or text-range targets, and stale-capable status;
- safe browser-side Markdown rendering for feature notes;
- recent handoff summaries on the home page and expanded handoff context in the
  Thread workspace;
- local REST, MCP and CLI paths sharing the same store and write rules.

Partially implemented or still pending:

- the feature workspace needs the final browser interaction for selecting text,
  creating a review session/annotation, and changing annotation state;
- browser acceptance coverage for iteration, handoff, rendered Markdown and
  review surfaces must be completed and kept aligned with the UI;
- persistent project registration and second-project verification remain the
  next multi-project adoption cut;
- typed asset manifests and package export/import remain productization work,
  not prerequisites for the current local review workflow.

### 7.2 Next Agent entry point

The next Agent should begin by reading this section, `docs/project-status.md`,
`docs/roadmap.md`, and the `roadmap-studio-app` feature record. Then inspect the
current workspace implementation and complete the pending feature-workspace
annotation interaction without changing the canonical review model. The first
verification target is a browser flow that renders
ote.md`, shows iteration
summary and handoff context, creates an annotation from a selected text range,
and updates its status. After that, run the scoped Roadmap Studio typecheck,
tests and browser checks, update the feature handoff with exact commands and
results, and reindex only if canonical feature data changed.

## 7. Agent operating procedure

1. Read AGENTS.md and project-status.md before treating a planning item as implemented.
2. Read generated roadmap.md for resume context; identify the feature by immutable ID.
3. Read its feature.json and note.md (or use get_feature).
4. Update only the relevant feature at a meaningful stage boundary.
5. Prefer API/MCP operations; after manual canonical edits run roadmap:reindex.
6. Put release verification in project-status.md and deeper feature context in note.md.
7. Run the scoped tests below and report skipped verification honestly.

Do not record every small CSS edit, speculative unaccepted idea, or automatically
reopen deferred work. Do not mutate generated projections as if they were storage.

### Consistency and recovery

A shared filesystem directory lock at `docs/roadmap/.write-lock` serializes HTTP,
MCP and reindex writers. Each feature/projection file is written via a unique temp
file plus atomic rename. A feature commit is atomic, but the canonical file,
index and Markdown together are **not** one transaction; unlocked readers may
briefly see different projection versions. Manual edits must not race running writers.

If projection generation fails after commit, the error explicitly says the
feature was saved. Run `bun run roadmap:reindex`; do not blindly repeat a
non-idempotent registration or append-update. A crashed writer can leave the lock:
stop all writers, verify no write is active, and only then remove that exact lock
directory. There is no unsafe time-based stale-lock deletion.

## 8. Overview and art direction

The page adapts the indexed LinusBio reference: restrained blue/paper fields,
light typography, subtle rules, rounded cards and small coral emphasis. It is not
a dashboard theme or a copy of third-party branding.

Each lane shares the same three-column desktop grid (two medium, one mobile),
including lanes with one card. Collapsed cards reserve consistent title, summary,
progress and footer space. Default content is title, status, phase, short overview,
progress/current stage and updated date. Long text is clamped only in the overview;
full content remains available in keyboard-accessible details.

Details load lazily by ID, never title, and include full overview, why, resume,
actions, scope, exclusions, stages, updates, links and note. Expanding affects only
that card. Static HTTP hosting falls back to roadmap.json plus feature files;
file:// fetching is not supported. Do not publish only the index without feature
files. Static publication must filter private content before upload; no public
sanitizing/export pipeline is implemented yet.

## 9. Verification and next cuts

The current implementation includes feature-directory migration, compact index,
local CRUD/archive/restore, iterations, Thread/Changeset/Event/Attention/Handoff
storage, review sessions and annotation storage, local REST/MCP/CLI APIs, shared
MCP rules, locks/revisions, safe Markdown rendering, LinusBio-aligned compact
cards, accessible lazy details, and REST/storage tests. The home page and Thread
workspace expose handoff and iteration summaries; Thread text selection creates
hash-anchored annotations, supports lifecycle actions, and reconciles stale anchors.

```sh
bun run test:roadmap:studio
bun run typecheck:roadmap:studio
bun run test:roadmap:browser
bun run roadmap:reindex
```

The next implementation cut is second-project acceptance and review durability. The
review interaction and browser verification identified in section 7.1 are complete.
Registration/edit forms, reviewable note editing, publication filtering, typed asset
manifests, package export/import and stronger durability are later work. Remote multi-user editing, SQLite persistence,
GitHub sync and a general project-management system remain out of this cut.

## 10. Persistent multi-project MCP mode

Roadmap Studio should normally run as one long-lived local MCP service. A service
instance may manage multiple registered project folders; it does not need to be
copied into each consuming repository.

Each registered project has a stable local identifier and a configured project
root or docs root. Its canonical data remains in that project's own
`docs/roadmap/` directory. The service keeps only a small local registry mapping
project IDs to paths and display metadata. It must not copy feature records into
the registry.

The implemented multi-project MCP contract provides:

- `list_projects` to inspect projects discovered under `--projects-root`.
- An explicit `projectId` argument on every project-scoped feature, thread,
  changeset, attention, handoff, and projection operation.
- A clear error when `projectId` is omitted in multi-project mode, preventing a
  feature from silently landing in the process working directory.
- Project-scoped resources such as
  `roadmap://projects/<projectId>/features/<featureId>` and its agent brief.
- A compatibility mode where starting the service with one project root keeps
  the current single-project resources and tool arguments working.

The registry is currently process-local and discovery-based. Persistent manual
registration and unregister operations remain a later extension. Feature
storage, locks, revisions, and projections remain project concerns. The service
is still loopback/local and does not become a hosted collaboration server.

This mode changes the adoption story: a new project only registers its folder
with the running service. It does not need to migrate Roadmap Studio files into
its repository or install a copy of the App. The existing per-project CLI and
HTTP commands remain useful for maintenance and browser review.

### 10.1 External project index

For projects that are not immediate children of one shared workspace, use a host project's `docs/roadmap-projects.json` as the discovery layer. Each entry supplies a stable `id` and a `projectRoot`; relative paths are resolved from the index file and absolute paths are supported. When this file exists, the default Roadmap Studio server and MCP entry points load it automatically. An explicit `--projects-index <path>` or `ROADMAP_PROJECTS_INDEX` can be used when the index is stored elsewhere.

```json
{
  "version": 1,
  "projects": [
    { "id": "sslens", "name": "SSLens", "projectRoot": ".." },
    { "id": "fishman", "name": "FishMan 5.7 5.8", "projectRoot": "E:/ue/fishman 5.7 5.8" }
  ]
}
```

The index is only a discovery layer. Feature canonical data remains in each project's own `docs/roadmap/` directory. Do not copy feature folders into the host project merely to make them visible. Use either an index or `--projects-root` for a process, not both.


## Project registration and feature assets

A project registration is an index entry plus presentation metadata. The index may provide `header.eyebrow`, `header.title`, and `header.lede`; the active overview and `/api/roadmap` expose this metadata so each project can submit its own masthead. Missing values receive bounded defaults. The registration index remains discovery metadata and does not replace the project's canonical feature folders.

Feature records may include optional screenshot metadata in `images`. Each item has a relative or HTTP(S) `src`, required accessible `alt`, and optional `caption`. Binary files belong under the feature folder, usually `docs/roadmap/features/<id>/assets/`. The overview cards deliberately omit images; the feature workspace renders them lazily in a Screenshots section.

The home project switcher is a horizontal navigation with keyboard-focusable buttons, `aria-current`, and horizontal overflow. The selected project remains addressable through `?project=<id>`, which keeps project context stable across reloads and handoffs.

Iterations are implemented as feature-local records with independent status, progress, goal, acceptance criteria, and dates. The API supports create/list/get/update under `/api/roadmap/features/<id>/iterations`; overview cards show the current iteration and the workspace lists the full iteration history. Browser fixtures and external project smoke tests exercise the capability. Human review is exposed through REST and MCP: sessions group review context, annotations target document blocks or text ranges, revisions protect concurrent edits, and asset hashes can reconcile stale anchors.
