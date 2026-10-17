# lumen Roadmap Studio Design

Updated: 2026-10-12
Status: feature-folder storage, local REST/MCP and compact overview implemented

For the reusable cross-project direction, read `agent-roadmap-design.md`.
This document is the current lumen implementation contract, not a cloud-service plan.

## 1. Goal and boundaries

Roadmap supports a readable public overview, local feature maintenance, and
agent resume context. It is a project notebook, not a task-management replacement.
`docs/project-status.md` remains the source of truth for current implementation
and release verification; roadmap records accepted feature intent and stage boundaries.

Roadmap has no routes, tables, migrations, authentication or runtime in
`apps/server`. Local REST and stdio MCP share the same module. Static publication
is a separate read-only workflow and must not include private notes accidentally.

## 2. Feature-owned storage

```text
docs/roadmap.json                         # generated overview and locations
docs/roadmap/features/<id>/feature.json   # canonical structured feature
docs/roadmap/features/<id>/note.md        # feature context / verification
docs/roadmap/features/<id>/assets/        # optional supporting files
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

## 3. Deep-module implementation

- `scripts/roadmap-data.ts`: public entry point and configured store.
- `scripts/roadmap/model.ts`: domain contracts, validation and statuses; no IO.
- `scripts/roadmap/store.ts`: canonical persistence, mutations, locks and revision checks.
- `scripts/roadmap/projection.ts`: pure summary/index and Markdown formatting.
- `scripts/roadmap-http.ts`: request parsing, HTTP methods, local access and responses.
- `scripts/roadmap-mcp.ts`: stdio protocol/resources/tools using the same store.
- `scripts/serve-roadmap.ts`: local server bootstrap only.

Transports do not duplicate feature mutation rules. The deep module hides storage
and consistency mechanics behind a small operation-oriented API; it does not
mix domain validation with transport concerns. This is a reference for meaningful
ownership, not a mandate to add controller/service/repository layers everywhere.

## 4. Registration contract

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
Duplicate IDs return 409. `id`, `notePath`, `updatedAt`, `updates` and `archivedAt`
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

## 5. Local REST and MCP

Start `bun run dev:roadmap`; default address is `http://127.0.0.1:4177/`.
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

`bun run mcp:roadmap` retains existing resources and exposes list_features,
get_feature, create_feature, update_feature, append_update, set_stage_status,
archive_feature, restore_feature and export_agent_markdown. Tool failures use
isError rather than a successful-looking text result.

## 6. Agent operating procedure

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

## 7. Overview and art direction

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

## 8. Verification and next cuts

Implemented: feature-directory migration, compact index, local CRUD/archive/restore,
shared MCP rules, locks/revisions, generated Markdown, LinusBio-aligned compact
cards, accessible lazy details, REST/storage tests and API/static browser checks.

```sh
bun run test:roadmap
bun run typecheck:roadmap
bun run test:roadmap:browser
bun run roadmap:reindex
```

Next, only when requested: a local registration/edit form consuming the API,
reviewable note editing, publication filtering, stronger durability/transactions
if real usage requires them. Remote multi-user editing, SQLite persistence,
GitHub sync and a general project-management system remain out of this cut.
