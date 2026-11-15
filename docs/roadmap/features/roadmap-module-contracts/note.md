# Module Contracts and Agent Coordination

Date: 2026-11-04
Status: Stages 1-2 and the stage-3 storage/transport increment implemented on 2026-11-05; automatic workflow routing remains pending.
Feature: roadmap-module-contracts

## Purpose and approved boundaries

Roadmap is an organization system for agents as well as a review surface for humans. Persistent modules retain responsibilities and compatibility promises after a Feature completes or an agent session ends. The primary deliverable is actionable, evidence-backed change context, not a dependency diagram.

The owner confirmed long-lived code/domain modules, not Feature dependencies. Phase one only advises: warnings must not block edits, merges, handoffs or acceptance, and must not change existing acceptance policies. Deterministic tests are required from the first increment. The longer-term goal is executable verification with explicit results; verification and enforcement are separate capabilities. Any future blocking policy requires another owner decision.

## Domain model and ownership

- Module: stable project-scoped ID, responsibility, non-responsibilities, maintained path scopes, lifecycle and evidence references. It is not a directory, Feature or agent identity; paths may change without changing identity.
- Contract: a named public promise owned by a module, with invariants, source/test evidence, review state and verified revision. Initially keep contracts within their owning module unless independent lifecycle justifies separate storage.
- Dependency: a consumer-owned assumption about a provider contract, including reason, relevant change triggers and verification recommendations. Derive reverse consumers; do not manually maintain duplicate upstream/downstream lists.
- Work association: a Feature or Thread references modules involved in work without owning their lifecycle or granting exclusive edit rights.
- Impact brief: a derived, revision-bound result containing input scope, matched modules/contracts, reasons, evidence, affected consumers, recommended checks, uncertainty and coverage limits.
- Verification result (later increment): an explicit check outcome tied to the analyzed revision and environment, distinct from a warning acknowledgement.

Provider modules own promises; consumers own assumptions. Agents may propose updates, but inferred relationships must remain distinguishable from reviewed declarations. Registered declarations do not supersede code or tests as implementation evidence.

Modules are stored in project-owned canonical data at docs/roadmap/modules/<projectId>/<moduleId>.json; immutable analysis snapshots live at docs/roadmap/module-analyses/<projectId>/<analysisId>.json. This follows the existing flat context-record convention while retaining explicit project namespaces. Roadmap projections and graph views are derived, never a second canonical source. Project ID namespaces all references.

## Responsibilities and existing boundaries

Add module contracts beside, not inside, the Feature lifecycle. Preserve existing Feature ownership/watch/dependencies behavior; do not reinterpret existing dependency strings as module IDs. Reuse existing Changeset/Event/Attention/Handoff flows through explicit adapters and optional associations.

Pure domain matching must not depend on filesystem, Git processes, MCP, HTTP or UI. IO adapters collect paths, explicit contract-change declarations and revision metadata. All transports call the same domain service. A relationship view consumes the same results rather than implementing another impact engine.

Module-level unresolved findings must remain queryable even when no active Feature exists. Feature Attention is a routing projection, not the sole lifetime or storage location for module knowledge. Confirm whether existing Attention can safely express module targets; if not, retain module findings in the brief and generate Feature Attention only for applicable active work. Do not fabricate a Feature solely to receive warnings.

## Agent workflow

1. Before work, query planned paths and change intent, optionally with Feature/Thread context. Receive a compact brief with expandable evidence and clear coverage limits.
2. During work, expand context when another module is touched. Surface relevant ongoing work without exclusive locks or automatic task assignment.
3. Before completion, analyze actual changed paths and explicit contract changes against the current revision; compare with the planned scope. Preserve staged/unstaged/untracked distinctions and do not assume a clean worktree.
4. Record unresolved findings, checks and contract update proposals in existing change/handoff records. Acknowledgement does not prove compatibility or test success.

A path touch identifies a candidate review scope, not a proven semantic break. Internal-only changes can suppress downstream contract alerts only when supported by an explicit classification or suitable evidence; otherwise say review-needed. Unknown paths, incomplete declarations, missing evidence and stale revisions remain visible.

Start with direct contract consumers. Propagate transitively only through explicitly relevant contract mappings, with a reason chain, cycle detection and bounded traversal. Never flag every reachable module as definitely affected. Deduplicate the same finding across repeated analysis without losing revision identity.

## Delivery sequence

### 1. Domain and deterministic fixtures

Define minimal records, identity/reference validation, lifecycle and evidence states. Freeze a versioned fixture input/output matrix before transport or UI work. Distinguish declared, inferred and reviewed relations; support rename, archive, unresolved references and overlapping path ownership without silently selecting one owner.

Exit: domain records and expected outcomes are reviewed, and the initial fixture suite runs without an LLM or network service.

### 2. Advisory core

Implement module lookup, reverse contract consumers, conditional impact matching, compact briefs, reason/evidence expansion and freshness checks. Record input revision and warn if it changes. Return explicit unknown coverage instead of a safe verdict. Warnings remain non-blocking.

Exit: deterministic fixtures pass and repeat runs produce equivalent normalized findings for the same input and revision.

### 3. Agent workflow integration

Expose registration/read/update and brief queries through MCP, CLI and REST using shared domain behavior and existing revision/concurrency conventions. Connect optional module references to Feature/Thread/Changeset/Handoff; route relevant findings into existing Attention with idempotency. Preserve backward compatibility and project isolation.

Exit: transport parity and existing coordination regressions pass; concurrent stale writes fail clearly rather than overwrite declarations. This protects data consistency, not a new policy gate on development work.

### 4. Derived relationship review and pilot

Add a local neighborhood/dependency view with relation type, direction, evidence, uncertainty and stale state, following existing art direction before UI work. Do not start with a full-project graph. Pilot with a small set such as schema, anchoring and Lens rendering; validate actual module boundaries before registering them.

Exit: a fresh agent can retrieve relevant constraints for one internal refactor, one public contract change and one undeclared-path change; exact known fixture impacts, justified non-alerts and unknown coverage are visible.

### 5. Executable verification

Attach explicitly configured checks to contracts and dependency assumptions. Checks need stable IDs, expected outcome, bounded execution, declared working directory/environment and safety classification. Never execute commands copied from untrusted module text automatically. Reuse the host's permission and command execution boundaries.

Persist passed/failed/not-run/error/stale outcomes, exit code or bounded diagnostic artifact, timestamp and tested revision. Distinguish analyzer correctness tests from actual software compatibility tests. A missing check or zero executed checks is not a pass. A changed revision invalidates applicability unless reverified. Failure reports remain advisory unless a future enforcement policy is separately approved.

Exit: one compatible and one deliberately incompatible fixture contract change produce the expected real test outcomes, and results are discoverable in the agent brief and handoff.

## Deterministic acceptance matrix

| Case | Required outcome |
| --- | --- |
| Evidence-supported internal-only refactor | Local checks recommended; no fabricated downstream contract-break warning |
| Declared public contract change | Exactly the registered relevant direct consumers appear, each with reason, evidence and check recommendations |
| Path touched; semantic effect unknown | Candidate scope and review-needed state; no unsupported internal-only or breaking verdict |
| Unregistered path or missing declaration | Explicit coverage gap; never a safe/no-impact guarantee |
| Conditional transitive chain | Only contract-relevant branches propagate; retain reason chains |
| Cycle or diamond dependency | Terminating traversal and deduplicated findings |
| Stale evidence or changed analysis revision | Stale/recheck state; previous verification is not silently reused |
| Provider/contract renamed, archived or missing | Stable IDs survive path rename; invalid or retired references are surfaced |
| Overlapping module path scopes | All applicable candidates or explicit ambiguity; no silent owner choice |
| Same module ID in two projects | No cross-project reads, warnings or mutations |
| Repeat event and concurrent declaration edit | No duplicate routed Attention; stale writes report conflict |
| Warning acknowledged or no active Feature | No claimed test pass; module finding remains available without a Feature |
| MCP, CLI and REST equivalent requests | Equivalent normalized domain findings and errors |
| Executable check passes, fails, cannot run or revision changes | Distinct revision-bound outcomes; no automatic development gate |

The future suite should use fixture repositories and frozen inputs/expected findings, with controlled revision changes and injected clocks. Exact assertions apply to known declared fixture coverage, not a claim of complete real-world dependency discovery. Golden changes must be reviewed rather than regenerated blindly.

Implementation verification should extend the existing Roadmap Studio unit/integration suites and typecheck, plus compatibility tests for the current scripts boundary and browser checks when the relationship UI is introduced. The focused command `bun run test:roadmap:modules` now runs the domain fixture acceptance suite.

## Non-goals and remaining decisions

No full-language indexing engine, automatic architecture rewriting, auto-assignment, exclusive module locks, hosted coordination service or mandatory enforcement. Static-analysis integrations can supply evidence later without replacing authored promises.

The domain core uses shape, behavior, persistence and unknown change triggers, plus any on consumer dependencies. The pure analyzer has no persistence. The stage-3 IO adapter now persists module records and input/declaration snapshots, with findings reconstructed on read. The subsequent routing increment adds explicit work associations, Attention delivery and generated Handoff review context. Git snapshot collection remains pending. Avoid a new general rule language or duplicate notification subsystem. Retain a small explicit model even if it means some impacts remain review-needed.

## Registration and handoff

The initial registration on 2026-11-04 delivered the plan only. On 2026-11-05, stages 1-2 delivered module declarations/validation, canonical path matching, pure advisory analysis and version-1 deterministic fixtures. The core is exported from the App data boundary and can be imported directly without IO. The domain core still performs none of those IO tasks. The subsequent stage-3 adapter now loads/saves modules and exposes durable reports through shared MCP/CLI/REST entry points; Git collection remains pending; explicit associations and reminder routing are delivered by the next increment below.

Verification on 2026-11-05:

- `bun run test:roadmap:modules`: 37 pass, 0 fail, 80 assertions.
- `bun run test:roadmap:studio`: 73 pass, 0 fail, 337 assertions (includes the 37 module tests).
- `bun test scripts/roadmap/roadmap.test.ts`: 23 pass, 0 fail, 95 assertions.
- `bun run typecheck:roadmap:studio` and `bun run typecheck:roadmap`: passed.

The analyzer reads caller-supplied revision/evidence metadata, not file contents or Git. Every touched consumer receives its outgoing assumptions even when no provider change is declared. Internal-only classifications without current evidence, or without declared current contracts, require review. Path roles are preserved. Findings retain conditional reason chains, inert check recommendations and coverage limits; no commands or mandatory gates are introduced.

Optional work-module associations and idempotent Attention/Handoff routing are now delivered (see the increment below). Durable reports already remain discoverable without Features. Preserve existing Feature dependency strings. A Git adapter must distinguish dirty snapshots, not infer evidence freshness from HEAD alone. Full workflow integration is not complete until these adapters and their tests are delivered. Relationship projection/UI/pilot are tracked by roadmap-module-dependency-graph; real executable compatibility checks remain unimplemented. Keep evidence invalidation conservative until narrower source-scoped revision evidence is designed.
## Stage-3 storage and transport increment (2026-11-05)

Implemented `module-store.ts` as a separate IO responsibility, injected with the existing project lock and atomic JSON writer. Module declarations are independent of Feature lifecycle, support archive/restore by full replacement, and require exact current revisions on updates. No public Feature API or dependency semantics changed.

Reports retain validated source inputs and declaration snapshots; stable content-derived IDs make repeated identical requests idempotent. Declaration changes make historical report reads explicitly stale, without replacing their captured declarations. Optional caller-supplied current source revisions produce source-snapshot recheck findings. These are provenance labels, not independent verification of Git content. Reports are discoverable and replayable after restart without any Feature.

MCP now exposes list/get/create/replace modules plus analyze/list/get reports. REST exposes project-selected module and module-analysis collections, with ETags and required If-Match for replacement. CLI exposes the same behavior and project discovery; see the App README for exact commands. All call the same store and pure analyzer. No recommended command is executed.

Acceptance adds `test/module-store.test.ts`: restart/replay, archive/restore, revision conflicts, shared locking, independent project namespaces, corruption, cross-project payload rejection, transport parity and competing CLI writers. This is a stage-3 increment, not completion of optional module associations, Attention/Handoff routing, Git collection, UI or executable verification.

## Stage-3 work routing increment (2026-11-05)

Feature, Thread, Changeset and Handoff records now support explicit project-scoped `moduleRefs` (module and analysis IDs). Validation rejects malformed, duplicate, missing and foreign-namespace references. The existing Feature dependencies remain unchanged. Pure target selection and stable Attention construction live in `module-routing.ts`; persistence/orchestration uses the existing shared lock and atomic writers. Module persistence does not depend on Feature internals: an injected callback runs routing after snapshot persistence releases its lock.

Analysis findings route only to explicitly associated active work, including active Thread and Changeset associations. Programs, archived/shipped/planned Features and paused Threads do not receive module-work reminders. Unknown global findings require an explicit report association rather than broadcasting to unrelated module work. Stable project/report/target identities retain acknowledgement and resolution decisions across retries and process restarts. Reports remain queryable without Features. Explicit rerouting is available through MCP, CLI and REST for late associations and delivery recovery. Rerouting historical reports marks open/reviewing reminders stale when declarations changed; handled decisions are retained.

Handoffs inherit Thread/Feature associations unless explicitly supplied, include relevant reports already routed to that focus, and capture read-only finding reasons, recommended checks, limitations and freshness. These recommendations remain inert; acknowledgement does not become passed evidence. Existing handoff acceptance policy behavior is preserved. Historical handoff context is a snapshot; report reads/rerouting expose current declaration freshness. Source identities still come from callers, so no independent Git authenticity is claimed.

The new routing suite covers explicit targeting, active-work boundaries, unknown coverage, namespace isolation, duplicate delivery/restarts, late associations, stale history, handoff inheritance, unchanged acceptance policies, and MCP/CLI/REST parity. See feature evidence for the final full-suite counts.

Next: implement a read-only Git snapshot adapter with distinct staged, unstaged and untracked content identities, then connect fresh-agent pilot/relationship review through `roadmap-module-dependency-graph`. The workflow-integration stage remains `now` until source snapshot collection and its verification are delivered. Graph projection and read-only visualization are delivered; the fresh-context pilot and opt-in executable contract checks remain pending. Multi-file routing writes are retryable rather than transactional; failed routing surfaces an error after report persistence and can be repaired by idempotent retry.

## Agent documentation alignment (2026-11-08)

The project entry points, Chinese mirror, portable workflow template and generated
roadmap rules now route agents through the Studio README operating guide. The
guide distinguishes Features, long-lived Modules, work associations, review
reminders and actual evidence. Start/resume includes inspecting affected module
contracts; implementation includes consumer-owned declaration maintenance; stage
handoff reports updated, inspected/no change needed, or unresolved dependencies.
Only the current work needs backfill, and uncertain declarations must not claim
reviewed evidence. Graph delivery and pending Git/pilot/executable-check work are
now distinguished consistently. This documentation update does not implement
MCP startup injection, push notifications or new acceptance gates.

## Repository dependency baseline (2026-11-12)

The owner approved a bounded initial baseline followed by ongoing maintenance,
not a claim that every repository dependency can be completed in one session.
Canonical declarations under `docs/roadmap/modules/sslens/` now contain 31
modules, 56 provider contracts and 101 consumer-owned assumptions. Fifteen
relevant Features have additive `moduleRefs`; their stages, acceptance decisions,
existing analysis references and product behavior were preserved. The completed
Thread and Handoff are both `dependency-baseline-20261112`.

### Covered responsibilities

- Shared Lens/anchor, Companion and peer shapes and limits; canonical webpage/PDF
  room identity.
- Server SQLite schema, signed-token/revocation access, Lens/account HTTP
  operations, room WebSocket authorization, ephemeral Companion state and peer
  registry/ICE configuration.
- Extension HTTP client, content/worker API and room/peer bridge, webpage Lens
  composition, explicit audio listening, Companion client participation, popup,
  preferences, theme profiles and localization.
- Core text anchoring, separate webpage anchor registry/authoring adapter, shared
  authoring/drafts/reference lookup and Lens reading presentation, and PDF loading,
  local file handoff and Lens orchestration.
- Roadmap catalog/work facade, module semantics/analysis/graph, revisioned module
  storage, reminder derivation, separate human-review persistence, project runtime,
  transports and overview consumers. Existing project navigation declarations from
  concurrent work were preserved using exact module revisions.

These are existing responsibilities described by declarations, not new runtime
layers. Core anchor algorithms were kept independent of the webpage adapter and
shared Composer. `CompanionPanel.tsx` ownership moved from audio listening to the
parent Companion client; `Overlay.tsx` now has explicit composition ownership.
PDF's existing imports of webpage Lens reference/reaction helpers remain visible
as a dependency on `webpage-lens-runtime/lens-client-state`; no code was moved to
hide that coupling.

Roadmap has declaration cycles because the catalog facade composes module/review
services while they consume shared `model.ts` definitions or injected catalog
writer callbacks. The graph records those cycles honestly. A module-level cycle
does not by itself establish an executable import cycle, and no refactor was
performed to make the diagram acyclic. Coarse facade contracts can produce broad
conditional review recommendations; refine contracts when actual work justifies
narrower promises rather than suppressing uncertainty.

### Verification and evidence limits

All records pass the real module validator. Every declared provider/contract
reference resolves, exact ownership/evidence paths exist, and the inspected
source inventory has no overlapping module ownership. Four in-memory hypothetical
changes (peer metadata, room identity, theme profiles and Roadmap advisory graph)
reach their expected consumers without traversal truncation. A known uncovered
path, `apps/extension/src/features/pdf/regions.ts`, still produces unknown-path.
These scenarios check declaration behavior; they are not actual public contract
changes, durable impact reports, full compatibility results or a fresh-context
agent pilot.

Executed in the dirty checkout:

- `bun run test:roadmap:modules`: 65 tests, 226 assertions passed.
- `bun run test:peer`: 42 tests, 225 assertions passed.
- `bun run test:pdf`: 12 extension and 5 backend tests passed.
- `bun run test:canonicalize`: 7 cases passed.
- `bun run test:anchoring` and `bun run test:schema`: runners passed, including
  four image schema tests.

Provider contracts remain `declared`; newly added consumer assumptions are
`inferred`. No `verifiedRevision` or source-level `reviewed` claim was added.
Referenced source/test files explain each declaration, while check instructions
remain recommendations. Selected evidence-file fingerprints from the temporary
audit are not complete authenticated Git snapshots. Browser, TURN, deployment and
exhaustive application acceptance were not rerun for declaration maintenance.

### Remaining coverage and maintenance

The baseline deliberately leaves marker painting/brushes, image/region surfaces,
Kept shelf/source-page landing, interaction normalization, complete CSS cascade,
PDF.js/build packaging, operator analytics/audit, HTTP rate limiting/ULID and
production configuration outside the established contracts. An owned file can
still contain undeclared behavior: notably `service-worker.ts`, `Overlay.tsx`,
`routes.ts` and Roadmap's `store.ts` are current composition hotspots. Neither path
coverage nor an empty dependency list proves independence or complete semantics.

For each subsequent boundary change, read the provider and callers, update
consumer assumptions and `exposesContracts` only where justified, run scoped
checks, and record updated/no-change/unresolved maintenance. Prefer following a
real change through one chain over speculative all-repository backfill. Keep
Git snapshot collection, the independent fresh-context pilot and executable
contract verification as their existing unfinished stages.

Two tooling findings were sent through Bus: isolated contract warnings absent
from the graph diagnostic summary (`bus-1794463716596-d1ec3a7c`), and MCP work-record
argument shapes disagreeing with domain validation (`bus-1794464754541-96682dcf`).
The first still has node-level visibility; the second was worked around through
validated shared-store operations, without changing transport code in this task.
