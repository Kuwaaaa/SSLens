# Roadmap Feature Categories

## Approved design and implementation plan

Approved by the owner on 2026-11-11, including implementation and classification of existing Roadmap-related Features as an acceptance exercise.

Each Feature has at most one project-defined `categoryId`. Category IDs are stable across renames; array order determines group order. Missing categories appear as Uncategorized. Categories express browsing/work types independently of Program direction, status, dependencies and module associations. No nested categories or tags in this slice.

1. Extend domain validation, canonical category storage and projections. Use the existing writer lock and atomic file writes. Require collection revisions for category management and explicit Feature revisions for batch assignment. Validate an entire batch before writing. Deletion clears category membership including archived Features. Multi-file writes retain the existing crash-recovery limitation; reindex rebuilds projections.
2. Expose the same operations through REST, MCP and the standalone CLI. Individual Feature create/patch supports categoryId. Preserve evidence and acceptance state when only category changes.
3. Add category/status grouping, status filtering, collapsible category sections, detail membership controls and a compact management/batch-assignment surface. Store view/collapse preferences locally per project. Keep stable category ordering and status/recent-update ordering within categories. Follow existing LinusBio styling and keyboard/mobile contracts.
4. Verify validation, conflicts, delete behavior, legacy compatibility, transport parity, project isolation and browser workflows. Classify real Roadmap-related Features through the shared store, record exact results and remaining limitations, and rebuild generated projections.

## Verification

Completed locally on 2026-11-12:

- `bun run test:roadmap:studio`: 112 passed, including eight category tests covering legacy data, registry validation, stable renames/order, exact revisions, full-batch prevalidation, archived membership deletion, preserved evidence, projection recovery, project selection and REST/MCP/CLI parity.
- `bun run test:roadmap`: 23 compatibility tests passed. The shared overview still supports the older store without category methods; it hides unavailable write controls.
- `bun run typecheck:roadmap:studio` and `bun run typecheck:roadmap`: passed.
- `bun run test:roadmap:categories:browser`: passed category/status grouping, status ordering, keyboard collapse, remembered preferences, individual assignment, category CRUD/order, batch assignment/conflicts, preserved draft inputs during refresh, multi-project and single registered project behavior, 390px layout and static exports.
- Existing overview, Program, multi-project and module-graph browser suites passed. The overview regression explicitly selects Status when checking the previous status-lane ordering.
- Read-only visual inspection of the actual categorized ledger passed in Chromium 140.0.7339.16 at 1440px and 390px, with no horizontal overflow or page errors. Screenshots are stored under this Feature's `assets/` directory.

The browser exercise found a queued native `toggle` race when changing filters immediately after expanding a category; click-time persistence now keeps the last choice. It also covered the single registered project case, whose hidden project navigation still needs to supply the project ID for mutations.

## Real categorization acceptance

The owner-authorized exercise used `replaceCategories` and one revision-checked `assignCategories` batch against the existing canonical ledger. Eleven Features were categorized; ten remain visible and one was already archived. Before/after assertions compared all Feature fields except `categoryId`, `modifiedAt` and `updatedAt`, and compared each note byte-for-byte. All assertions passed. The archive state was preserved.

| Category ID | Assigned Features |
| --- | --- |
| `ui-interaction` | `roadmap-page`, `roadmap-image-viewer-drawing-annotations`, `roadmap-module-dependency-graph`, `roadmap-feature-categories` |
| `architecture` | `roadmap-studio-app`, `roadmap-studio-refactoring`, `roadmap-module-contracts` |
| `workflow` | `roadmap-programs-and-feature-extraction`, `agent-workflow-template`, `roadmap-thread-impact` (already archived) |
| `quality` | `agent-acceptance-evidence` |

Other Features retain their previous Uncategorized state. This is a starting classification, editable through the same UI and agent operations.

## Boundaries and dependency maintenance

Dependency maintenance: **updated**. Scoped declarations now describe `roadmap-catalog`, `roadmap-transports` and `roadmap-overview`, and this Feature associates all three through `moduleRefs`. Provider promises and consumer assumptions cover the category shape, persistence/revisions, transport payloads and static/API browsing. They remain `declared`; this task does not claim complete coverage of unrelated work-record contracts or a fresh-agent architecture pilot. Bus startup summary and Feature attentions were rechecked; both were empty.

Category validation lives in the domain helper; canonical writes remain in the existing project store. REST, MCP and CLI delegate to that boundary, while the HTML shell owns rendering, form feedback and local preferences. Existing Program relationships, dependency semantics, evidence invalidation behavior and feature-owned folders are preserved. No new service layer or second category storage implementation was introduced.

Tradeoff: the existing filesystem lock prevents competing writers, and validation failures do not partially apply a batch. Each file replacement is atomic, but a process crash or IO failure during a multi-file batch can still leave a partially applied batch. Reload current revisions and reapply remaining assignments; `reindex` repairs exports only. Deletion clears memberships before removing definitions. Category projection failures explicitly report that canonical data was saved and request reindexing.

A separate Popup update was found inside its `stages` array, blocking all catalog reads. That existing update was moved verbatim to `updates`; its scope and implementation were not changed.

## Verification source snapshot

Evidence uses a content hash of these working-tree files, including untracked contents, rather than a Git commit identity: `sha256:a351ea3a540f895f95155ab0e596dd14af4c221418de7ce67ada83c5809d26be`. This scope excludes generated projections and Feature metadata.

- `apps/roadmap-studio/src/roadmap/categories.ts`
- `apps/roadmap-studio/src/roadmap/model.ts`
- `apps/roadmap-studio/src/roadmap/store.ts`
- `apps/roadmap-studio/src/roadmap/projection.ts`
- `apps/roadmap-studio/src/data.ts`
- `apps/roadmap-studio/src/http.ts`
- `apps/roadmap-studio/src/mcp.ts`
- `apps/roadmap-studio/src/cli.ts`
- `docs/roadmap.html`
- `apps/roadmap-studio/test/categories.test.ts`
- `scripts/test-roadmap-categories-browser.mjs`
- `scripts/test-roadmap-browser.mjs`
- `scripts/test-roadmap-programs-browser.mjs`
- `scripts/test-roadmap-multi-project-browser.mjs`
- `scripts/test-roadmap-module-graph-browser.mjs`
