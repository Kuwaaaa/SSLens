# Agent-Native Acceptance Evidence

Updated: 2026-10-27
Status: design and roadmap registration

This document defines the next Roadmap Studio productization slice: making
completion claims verifiable by a fresh Agent and reviewable by a human. It is
intentionally narrower than a general evaluation platform. The first goal is
to preserve concrete actions, outputs, versions, and limitations at the
feature and iteration boundary.

## Why this is a separate capability

A feature can currently record a summary, progress, acceptance criteria,
images, updates, and handoffs. That is enough to describe intended work, but
not enough to establish whether a later Agent can trust the completion state.
A statement such as “the viewer works” does not say:

- which acceptance item was checked;
- what command, browser action, or observation was used;
- which revision was checked;
- which environment was covered;
- where the result can be inspected;
- what remains untested or has become stale after later changes.

The capability therefore adds a verification record around existing feature and
iteration data. It does not replace Git, the project test runner, browser
automation, or human judgment. Roadmap stores the compact, durable context
that connects those systems for the next Agent.

## Research synthesis

The design follows several recurring ideas from current Agent engineering
practice:

1. **Verification needs a ground truth.** Agent claims should be checked against
   executable tests, observable browser behavior, files, logs, or an explicit
   human review. Natural-language completion claims are context, not proof.
2. **Different checks need different graders.** A code-based check is suitable
   for deterministic contracts; a browser check is suitable for visual and
   interaction behavior; an Agent or human review can interpret evidence where
   automation cannot. The record should preserve which kind of check was used.
3. **The work should be decomposed into vertical slices.** Each acceptance item
   should be small enough to verify independently and should produce a result
   that can be handed to a fresh context.
4. **A clean review context improves reliability.** The Agent that implements a
   change should not be the only source of its completion judgment. A later
   review pass should be able to inspect the changed surface and its evidence.
5. **UI work requires direct evidence.** Passing a typecheck does not prove that
   a card is readable, a modal fits, or an interaction works. Screenshots,
   short recordings, browser traces, and explicit viewport information are
   appropriate evidence for these claims.
6. **Evidence is versioned context.** Evidence can be correct for an earlier
   revision and still be insufficient for the current one. Roadmap must make
   this visible instead of silently treating historical proof as current proof.

Primary references:

- Anthropic, [Building effective agents](https://www.anthropic.com/research/building-effective-agents)
- Anthropic, [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents)
- Matt Pocock's public Agent and TDD workflow material, especially the practice
  of turning requirements into independently checkable slices and using a fresh
  review context after implementation.

These references are guidance for the data model, not requirements to copy a
specific vendor workflow. Roadmap remains local, feature-led, and optimized
for a solo developer working with short-lived Agents.

## Core model

The relationship is:

```text
acceptance criterion
  -> verification plan
  -> command / browser action / review
  -> evidence artifact
  -> revision / changeset
  -> verified, stale, failed, or blocked
  -> handoff summary
```

An acceptance criterion describes what must be true. A verification record
explains how it was checked. An evidence artifact points to the result. A
changeset or revision explains which version the result applies to.

### Acceptance criterion

The existing string form remains valid for compatibility. New records should
use a structured form:

```ts
type RoadmapAcceptanceCriterion = {
  id: string;
  statement: string;
  status?:
    | "pending"
    | "in_progress"
    | "verified"
    | "failed"
    | "blocked"
    | "waived"
    | "stale";
  evidenceIds?: string[];
  notes?: string;
};
```

The `statement` should describe an observable result. “Improve the UI” is too
broad; “At 390px, the feature workspace keeps the caption visible while the
image remains centered” is verifiable.

### Evidence artifact

```ts
type RoadmapEvidence = {
  id: string;
  kind:
    | "test"
    | "command"
    | "browser-test"
    | "screenshot"
    | "video"
    | "log"
    | "file"
    | "api-response"
    | "manual-observation"
    | "agent-review"
    | "human-review";
  status: "passed" | "failed" | "informational";
  summary: string;
  command?: string;
  src?: string;
  capturedAt: string;
  revision?: string;
  featureId?: string;
  iterationId?: string;
  threadId?: string;
  changesetId?: string;
  environment?: {
    viewport?: string;
    browser?: string;
    os?: string;
  };
  limitations?: string[];
};
```

The model records evidence metadata and references. It does not store hidden
chain-of-thought or require an Agent to reproduce its internal reasoning.

### Ordinary images and evidence images

Existing feature images remain presentation assets:

```json
{
  "src": "./assets/current-view.png",
  "alt": "Current feature view",
  "caption": "Current operator console layout."
}
```

Evidence images are tied to a criterion or verification record through their
IDs and revision metadata:

```json
{
  "id": "viewer-fit-desktop",
  "kind": "screenshot",
  "status": "passed",
  "src": "./assets/evidence/viewer-fit-desktop.png",
  "summary": "Image viewer fits and centers the image.",
  "capturedAt": "2026-10-27T08:30:00.000Z",
  "revision": "abc123",
  "featureId": "roadmap-studio-app",
  "iterationId": "v1.1"
}
```

Recommended feature folder layout:

```text
docs/roadmap/features/<feature-id>/
├── feature.json
├── note.md
└── assets/
    ├── design/
    ├── screenshots/
    └── evidence/
        ├── browser-test.txt
        ├── viewer-fit-desktop.png
        └── viewer-fit-mobile.png
```

## Staleness and revision rules

Evidence is historical and revision-scoped. When a feature, iteration, or
tracked changeset changes after evidence was captured, the related evidence
must become `stale` or cause the linked criterion to become `stale`.

The first implementation should use explicit associations rather than trying
to infer semantic impact from every file change:

- direct feature or iteration edits invalidate their linked evidence;
- a changeset may explicitly mark affected feature and iteration IDs;
- a later Agent can re-run verification and attach a new evidence record;
- historical evidence remains visible for audit and handoff, but cannot satisfy
  the current verified state by itself.

## Agent handoff contract

Every handoff generated after a verification pass should summarize:

- verified criteria and the evidence IDs supporting them;
- failed, blocked, waived, or stale criteria;
- commands and browser flows that should be repeated next;
- the revision and environment covered;
- limitations and untested areas;
- the next concrete action for the receiving Agent.

This keeps the handoff useful without recording private reasoning. A receiving
Agent should be able to start from the feature record, inspect the referenced
artifacts, and decide whether to trust, repeat, or invalidate the previous
verification.

## Implementation plan

### Phase 1: compatible data model

- Accept both `acceptanceCriteria: string[]` and structured criteria.
- Add feature and iteration evidence records.
- Validate IDs, statuses, timestamps, paths, and evidence references.
- Preserve existing image behavior and existing roadmap projections.

### Phase 2: persistence and API

- Add canonical evidence storage under each feature folder.
- Add MCP and REST CRUD for criteria and evidence.
- Allow evidence to reference feature, iteration, thread, and changeset context.
- Keep project isolation explicit in every operation.

### Phase 3: review surface

- Show each criterion's current status, evidence count, latest verification
  time, revision, and stale or failed state in Feature review.
- Add separate upload/reference handling for ordinary images and evidence
  artifacts.
- Keep the homepage compact: show only current iteration progress and a small
  verification summary; put the full evidence list in the workspace.

### Phase 4: handoff and invalidation

- Include verification summaries in generated handoffs and Agent startup views.
- Mark directly affected evidence stale after feature, iteration, or explicit
  changeset updates.
- Add browser coverage for the review flow, evidence links, stale state, and
  project isolation.

### Phase 5: dogfood and portability

- Use the feature on Roadmap Studio itself.
- Apply the model to a second registered project such as FishMan.
- Refine the generic schema only after both projects produce real evidence.

## Acceptance criteria for this roadmap feature

- A legacy string acceptance criterion remains readable and writable.
- A structured criterion can link to one or more evidence records.
- A command, browser check, screenshot, and human review can be represented
  without abusing the ordinary `images` field.
- Evidence records retain revision, environment, limitations, and scope links.
- A later relevant change makes previous evidence visibly stale.
- Handoffs expose verified, failed, stale, and uncovered work to the next Agent.
- Feature review remains usable at compact desktop and mobile widths.
- The implementation is project-scoped and works through both REST and MCP.

## Non-goals

- Replacing Git or a test runner.
- Automatic claims that a screenshot proves the entire feature.
- Hidden chain-of-thought capture.
- A cloud evaluation service or a universal benchmark registry.
- Requiring every small edit to produce an artifact.

## Decision record

The system stores evidence as a first-class, revision-aware record instead of
adding a single `acceptanceEvidence` image field. This makes the smallest unit
of trust explicit while keeping the existing feature asset model stable. The
remaining tradeoff is that stale detection initially depends on explicit
feature, iteration, and changeset associations; deeper file-level impact
inference can be added later if real usage justifies it.


## Stale invalidation and handoff rules

Evidence is historical proof with a current validity state. A later Agent may
revalidate a stale record by updating its status and preserving the same
artifact metadata, but the store keeps `staleReason` and `invalidatedAt` until
that explicit revalidation happens.

The Store invalidates evidence when a verification-relevant mutation occurs:

- Feature status, progress, current stage, stages, scope, out-of-scope data,
  acceptance criteria, or iterations change: all evidence for that Feature is
  marked `stale`.
- An Iteration status, progress, goal, or acceptance criteria changes: only
  evidence attached to that Iteration is marked `stale`.
- A changeset with `verified` status is recorded for a Feature: Feature-level
  evidence, or the named Iteration evidence, is marked `stale`.
- Feature notes, ordinary updates, Bus requests, project index rebuilds, and
  evidence CRUD do not invalidate unrelated evidence.

The original artifact remains available. This preserves the audit trail while
making it impossible for a stale screenshot or test result to look current.
Updating a stale evidence record to `passed`, `failed`, or `informational`
clears the stale metadata and records the new verification state. The update
must still use the normal Feature revision check.

Handoffs now carry an `evidenceSummary` for the focused Feature. It reports
verified, failed, stale, informational, total, and uncovered criterion counts.
A criterion is covered only by a linked `passed` evidence record, so stale or
failed proof appears in the next Agent's continuation work. Agent briefs,
MCP feature summaries, and the generated projection expose the same compact
status so a fresh Agent can decide what to rerun without reading every asset.


## Acceptance policy

Evidence remains optional by default so legacy Features and lightweight work can
continue to use the Roadmap. A Feature can opt into a stricter boundary with:

```json
{ "acceptancePolicy": "optional" }
```

Supported policies are:

- `optional`: evidence is recorded and summarized when available.
- `handoff-required`: creating a handoff for the Feature requires every
  structured acceptance criterion to reference at least one current `passed`
  evidence record.
- `completion-required`: changing a Feature to `shipped` applies the same
  requirement. Evidence is checked before the completion transition and is not
  invalidated by the status label itself.

Legacy string criteria remain readable but cannot satisfy a strict policy until
they are migrated to structured criteria with stable IDs and `evidenceIds`.
This keeps the normal development path low friction while making handoff and
completion claims enforceable when a Feature opts in.
