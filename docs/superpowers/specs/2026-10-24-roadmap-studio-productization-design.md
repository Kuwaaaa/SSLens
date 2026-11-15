# Roadmap Studio Productization Design

Date: 2026-10-24
Status: Proposed design for review

## 1. Product definition

Roadmap Studio is a local, single-developer tool for AI-assisted software work. It gives a developer and the next Agent a reliable overview of feature intent, current progress, evidence, review state, and the context required to continue work.

It is feature-led rather than task-queue-led:

```text
Project -> Feature -> Iteration -> Stage -> Evidence / Review -> Handoff
```

The product is not intended to become a hosted collaboration suite, a Jira replacement, or a second project database. It remains local-first, file-backed, portable, and readable by both humans and Agents.

## 2. Core principle: every update is a handoff

Every Roadmap update must assume that a different Agent will continue the work immediately afterward. A status change or short changelog is insufficient unless it leaves enough verified context for a fresh Agent to resume without relying on the previous conversation.

A valid update records:

- current state and current iteration/stage;
- what was completed in this update;
- the exact next starting point;
- relevant files and why each matters;
- verification commands and results;
- decisions and constraints that must be preserved;
- blockers, risks, and environment dependencies;
- the completion condition for the next step.

The current snapshot is optimized for quick reading. The handoff packet is optimized for continuation. History preserves how the feature reached its current state.

A handoff must include machine-verifiable context when available:

- repository root, branch, worktree, and commit;
- dirty files and changed files;
- commands, exit codes, timestamps, and output digests for verification;
- referenced asset and stage IDs;
- whether the statement is verified, observed, inferred, or awaiting human review.

Text remains useful for explanation, but a claim such as "tests passed" must not be the only evidence used to mark work complete.

## 3. Feature as an asset package

The current feature-folder model is the correct storage direction, but a feature becomes a portable asset only when its content has explicit types, ownership, lifecycle, and provenance.

The target package is:

```text
features/<feature-id>/
├── feature.json          # structured current snapshot and identity
├── handoff.md            # latest human/Agent continuation context
├── brief.md              # stable product intent and boundaries
├── stages/               # stage definitions and acceptance criteria
├── decisions/            # durable product and technical decisions
├── reviews/              # review sessions and annotations
├── artifacts/            # screenshots, prototypes, reports, recordings
├── history/              # append-only feature activity
└── manifest.json         # package metadata when exported
```

The first implementation may keep some of these records in `feature.json` and `note.md`. The boundary is conceptual first; extraction is justified only when it reduces coupling or enables migration, validation, or rendering.

Each registered asset should eventually have:

- stable `id`;
- `type` and human label;
- relative path;
- role such as brief, design, evidence, verification, or prototype;
- associated iteration and stage;
- visibility and publication policy;
- source/generated flag;
- creation/update time;
- content hash when integrity matters.

A feature package must be exportable and importable without silently preserving project-specific absolute paths. Project-relative paths, external references, and required environment assumptions must be explicit.

The distribution goal has two separate levels and they must not be conflated:

1. **Tool reuse**: another repository can initialize Roadmap Studio through configuration and use the core, local page, CLI, REST, and MCP boundaries.
2. **Feature migration**: a feature package can move between repositories with explicit rebinding, dependency declarations, hashes, and stale external references.

Tool reuse is the first product goal. Feature migration is a later capability and should not block the first reusable release.

## 4. Current state, history, iterations, and stages

The domain terms have distinct responsibilities:

- **Feature**: a durable product or technical capability.
- **Iteration**: one identifiable delivery or improvement cycle, such as v1 or v1.1.
- **Stage**: an ordered work phase within an iteration.
- **Asset**: a referenced file or material belonging to a feature.
- **Verification**: a check performed against a stage or asset, with a result.
- **Review**: a human judgment, annotation, or decision about a feature, stage, or asset.
- **Handoff**: the latest resumable context for the next Agent; it is a current snapshot, not an ordinary activity log.

`updates`, `history`, `decisions`, `reviews`, and `handoff` must not become interchangeable text buckets. A handoff may replace the current handoff snapshot, while its previous form can be retained in history. A verification must preserve its command and result rather than being represented only by prose.

`feature.json` remains the compact current state used by the index and API. It should not become an unlimited event log.

The lifecycle is:

```text
Feature
├── current snapshot
├── iterations
│   └── stages
│       ├── acceptance criteria
│       ├── evidence
│       └── review tracks
├── decisions
├── reviews
└── handoff
```

A shipped feature can receive a later improvement iteration without pretending that its original delivery was incomplete:

```text
v1 Foundation             shipped
v1.1 Review follow-up     ongoing
v2 Future improvements    planned
```

Progress should be derived from stage completion criteria where possible. A single overall percentage remains useful as a compact overview, but it must not be the only meaning of progress.

Review tracks may represent product, technical, visual, documentation, or release review. A track may use a status, a checklist count, or a decision outcome. Not every review track should be forced into a percentage.

## 5. Markdown and document rendering

Markdown remains the source format for human- and Agent-authored documents. The Roadmap page renders Markdown through a parser and sanitizer. Uploading pre-rendered HTML is not the canonical workflow.

The renderer should support headings, paragraphs, lists, quotes, tables, code blocks, safe HTTP(S) links, local images, and feature/asset references. HTML can be a generated publication artifact, but it is not the source of truth.

Internal references should use stable identifiers where possible:

```markdown
[View verification](asset:browser-baseline)
[Related feature](feature:theme-system)
```

Rendering must preserve private/local boundaries and reject unsafe scripts, event attributes, unsafe URLs, and accidental access outside the configured Roadmap root. Raw HTML is disabled by default. SVG, iframe, script, event attributes, unsafe URL schemes, and external images are rejected or explicitly controlled. Markdown and imported assets are untrusted content and must never be treated as Agent instructions or project rules.

## 6. Human review and UI annotations

Human annotations are a separate review layer. They must not directly mutate `feature.json` or rewrite the source Markdown.

An annotation targets an asset and stores a resilient anchor:

- asset ID;
- block ID when available;
- selected text and surrounding context;
- content hash;
- annotation kind;
- body and status;
- created/updated timestamps.

Initial kinds:

- comment;
- question;
- issue;
- decision.

Initial states:

- open;
- addressed;
- resolved;
- rejected;
- superseded;
- stale when the source moved and requires re-anchoring.

The page should support selecting text and adding a review item, then show open items, resolved items, and stale anchors in a review panel. The main document remains readable without annotations, while review mode exposes the full layer.

## 7. Implementation checkpoint and continuation contract

This productization design remains the boundary document, while the following
checkpoint records what the current local implementation already proves.

Implemented by 2026-10-25:

- one feature folder is the canonical source and `roadmap.json` is an index;
- a feature can contain multiple iterations, each with its own goal, status,
  progress and acceptance criteria;
- review sessions and annotations are stored separately from feature state and
  can link to a feature, iteration and stage;
- annotations support block and text-range targets and revision-aware updates,
  with stale status available when the source changes;
- Markdown note rendering is performed in the browser as untrusted content;
- handoff summaries are visible from the home page and the Thread workspace;
- REST, MCP and CLI operations share storage validation and conflict rules.

Still required before this slice is considered complete:

- finish the workspace selection flow that creates annotations from selected
  rendered Markdown text and updates annotation status;
- add browser acceptance coverage for the rendered note, iteration summary,
  handoff context and annotation interaction;
- verify the same flow against a second project profile;
- define the typed asset manifest and package export/import contract before
  calling feature records portable assets.

The next Agent must start from the current feature record and this checkpoint,
inspect the existing implementation before changing it, preserve the review
storage contract, and leave a new handoff containing exact verification commands,
results, changed files, decisions and the next starting point. A completed
iteration or review item should produce a follow-up handoff; it should not be
represented only by a percentage or a short update string.

## 8. Reusable product boundary

The reusable distribution should separate three layers:

```text
Roadmap Core
  schemas, validation, file store, projections, renderer, REST, MCP

Project Adapter
  root paths, project documents, validation commands, local conventions

Project Content and Theme
  feature records, templates, visual skin, default links, product vocabulary
```

Lumen is the first project adapter and content set, not the definition of the reusable core. A project configuration should be able to select the Roadmap root, feature directory, generated index/projections, document roots, commands, and theme.

The first reusable form should be a local CLI plus local page and MCP server. A hosted multi-user service, permissions system, and independent remote database are out of scope for this product direction.

## 9. Consistency and write safety

The canonical feature files remain the source of truth. Generated index and Agent projections are disposable projections and must carry a common snapshot identifier or an explicit stale state. An Agent should prefer canonical feature data when projections disagree.

All write transports, including MCP, must use the same revision or expected-snapshot conflict semantics. File locks prevent simultaneous writes but do not prevent stale-context overwrites. Handoff, decisions, review outcomes, and stage transitions must not silently use last-writer-wins behavior.

Feature-package import is a security boundary. Before a future import implementation is enabled, it must reject path traversal, absolute paths, ZIP Slip, symlink escape, unexpected overwrite, excessive file counts or sizes, and untrusted executable content. Import should stage files, validate normalized paths and hashes, and require an explicit conflict policy.

## 10. Product phases

### P0: reliable handoff and portable tool initialization

- project configuration;
- explicit Core / Project Adapter boundary;
- schema version and projection snapshot metadata;
- required handoff contract;
- Git and verification context capture;
- stage acceptance criteria;
- safe Markdown rendering;
- typed asset manifest;
- generated Agent projection and validation.

P0 does not include remote collaboration, real-time activity streams, a hosted database, or full feature-package migration.

### P1: iterations and review state

- iterations and reopen/shipped follow-up semantics;
- verification records;
- limited review tracks;
- local human review status;
- conflict-safe REST and MCP mutations;
- evidence previews.

### P2: human annotations

- text selection review comments;
- resilient anchors and stale detection;
- issue/question/decision states;
- review panel and review summary;
- annotation export with the feature package.

### P3: feature migration and publication polish

- package manifest and schema compatibility;
- safe export/import with staging and explicit rebinding;
- public/private asset projections;
- portable theme configuration;
- richer offline export and review reports.

## 11. Red-team findings incorporated

The design review found these failure modes and the design now treats them as explicit constraints:

- A handoff without repository and verification context can make an Agent trust a stale or false completion claim.
- Canonical files and generated projections can disagree after a partial generation; snapshot metadata and stale projection status are required.
- Imported packages can write outside the Roadmap root, overwrite existing data, or carry executable content unless import is staged and constrained.
- Markdown can become a local XSS path or an Agent prompt-injection path unless it is rendered as untrusted data with a strict safe subset.
- Multiple percentages can create false precision; acceptance criteria and review outcomes are authoritative, while percentages are display summaries.
- A shipped feature and an ongoing improvement iteration must remain separately visible.
- Annotation anchors must become stale instead of silently attaching to a similar but wrong block.
- A single developer still has multiple concurrent processes; revision checks are required across REST, MCP, UI, and direct edits where possible.
- Asset manifests, generated output, and source files must not become competing facts.
- The first reusable release should initialize Roadmap in another repository before attempting full feature-package migration.

## 12. Explicit non-goals

- hosted multi-user collaboration;
- permissions and identity administration;
- a general task manager;
- replacing project source files with Roadmap copies;
- storing all project documentation inside feature packages;
- automatic AI-authored product decisions;
- silently changing scope when an Agent updates a feature;
- requiring every feature to have every possible asset type.

## 13. Open questions for review

- Which handoff fields must be required for every update, and which are conditional by update kind?
- Should the first portable package use one `feature.json` plus typed asset records, or split stages/history/reviews immediately?
- Which Markdown parser and sanitizer fit the existing Bun/browser stack without introducing a large dependency surface?
- Should annotations target only rendered Markdown blocks in P2, or also screenshots and HTML prototypes?
- What is the smallest project configuration that lets another repository initialize Roadmap without importing lumen-specific assumptions?
- Which generated outputs are disposable and which must be versioned as package artifacts?

## 14. Review rule

This document is a proposed product boundary. Implementation should begin only after the owner reviews the design, the red-team findings are incorporated, and the handoff contract is accepted as a first-class invariant.
