# AGENTS.md - lumen Assistant Entry

You are working on **lumen**, a browser extension and small backend for
contextual social Lens cards on real webpages. Read this file first. It is the
AI entry and routing document, not the current implementation snapshot.


## Source Of Truth

- User/collaborator context and stable interaction preferences: docs/USER_CONTEXT.md.
- Current implementation, release state, verification checklist, and near-term
  plan: docs/project-status.md.
- Production release, VPS maintenance, TLS/DNS/OpenResty/WebSocket changes, and
  incident response: `docs/operations/README.md` and its linked standards.
- Temporary session handoff: `CODEX_SESSION_HANDOFF.md`. It may be overwritten
  often. If it conflicts with `docs/project-status.md`, trust project status.
- Stable product framing: `docs/PROJECT_OVERVIEW.md`.
- Stable technical architecture and rationale: `docs/ARCHITECTURE.md`.

Do not treat stale checklist text in older planning docs as current status.

## Roadmap workflow for every agent

Roadmap organizes agent work as well as human review. Read the [agent operating
guide](apps/roadmap-studio/README.md#agent-operating-guide) on first use and after
resuming an older session. It covers project selection, Features, work records,
module contracts, review reminders and acceptance evidence.

- At task start or resume, read `docs/project-status.md`, `docs/roadmap.md` and
  the relevant canonical Feature and note. With MCP, select the project using
  `list_projects`, read `read_agent_bus_summary`, and inspect Feature attentions.
- Before code changes, use `list_modules`/`get_module` to inspect the affected
  responsibilities, provider contracts and consumer-owned dependencies. Without
  MCP, read `docs/roadmap/modules/<projectId>/`. Empty declarations mean unknown
  coverage, not independence.
- Maintain declarations when adding a long-lived module, a cross-module
  dependency, or changing a public shape, behavior or persistence contract.
  Read actual code/callers first; record assumptions on the consumer. Limit
  backfill to the current work and mark uncertain relationships `declared` or
  `inferred`; never invent reviewed evidence or passing tests.
- Associate relevant existing modules/reports through `moduleRefs` when using
  Feature, Thread, Changeset or Handoff records. These associations are separate
  from Feature dependencies. Check Bus and Attention again when scope changes
  and before a stage handoff; existing sessions must reread this workflow.
- At stage completion, update the canonical Feature and report dependency
  maintenance as updated, inspected/no change needed, or unresolved with reasons.
  Record actual verification separately. Graphs and analysis are advisory;
  recommended checks do not execute automatically or establish safety.

## Product Center

lumen makes webpages feel inhabited through persistent, contextual Lens cards.
People can leave playful comments, questions, explanations, and references on
real pages. Companion is an opt-in live layer for people currently on the same
page. Lounge is a future social layer, and Atlas is a future Prism module for
skill trees and paths, but page-bound Lens cards remain the current beta center.

North star:

> lumen exists to make a webpage feel inhabited through cards that persist, not
> chrome that interrupts.

## Non-Negotiable Principles

1. **UGC first.** Knowledge may emerge from participation, but lumen is not a
   knowledge tool in the UI.
2. **Entertainment is the substrate.** If a feature feels like school before it
   feels like people have been here, reshape or defer it.
3. **Cards are primary.** Do not make floating text or default danmaku the main
   experience.
4. **Solo reading by default.** Companion and Lounge are explicit opt-in modes.
5. **Reading modes are user control.** Never override Quiet / Thinking / Full
   because a Lens seems important.
6. **No visible AI-authored content.** AI may be an explicit draft assistant
   later, never a default public commenter or explainer.
7. **No knowledge graph UI in current beta.** Prism is real as a larger direction,
   with Atlas as its future skill-tree and path module; both remain out of scope for
   lumen unless a feature is independently justified by the page Lens experience.
8. **No reputation, karma, or leaderboards.** Preserve small-group tone.
9. **Default quiet markers.** The page is the artifact; lumen is a restrained
   overlay.
10. **Do not optimize for total Lens count.** The success metric is qualitative
    and accumulative.

## Read By Task

- Current status or next work: `docs/project-status.md`.
- Release, deployment, production maintenance, or outage work: read docs/operations/README.md before starting.
- Product direction: `docs/PROJECT_OVERVIEW.md`, then
  `docs/product/lens-design.md`.
- Original Chinese conception and ecosystem vision: `docs/Chat.md`.
- Architecture or cross-cutting technical decisions: `docs/ARCHITECTURE.md`.
- Lens rich content / long reading: `docs/product/lens-reading-design.md`.
- Visual design and art direction: read the Project Art Direction index below
  before designing or restyling UI.
- Roadmap or feature-stage coordination:
  `docs/technical/agent-roadmap-design.md`, then
  `docs/technical/roadmap-studio-design.md`, then `docs/roadmap.md` for
  agent-readable feature context, then `docs/roadmap/features/` for canonical
  feature records and `docs/roadmap.json` for the generated index. When an MCP
  client is configured, `bun run mcp:roadmap` exposes the same local roadmap files
  through stdio MCP resources and tools.
- Ecosystem, Atlas, paths, and toy projects: `docs/product/ecosystem-roadmap.md`.
- Atlas design thinking and first prototype path: `docs/product/atlas-design.md`.
- Companion mode: `docs/technical/companion-mode-mvp.md`.
- Persistent Lounge: `docs/product/persistent-lounge-design.md`.
- Anchoring: `docs/technical/lens-anchoring.md` and
  `packages/anchoring/README.md`.
- Server scaling risks: `docs/technical/server-bottlenecks.md`.
- Extension implementation notes: `apps/extension/README.md`.
- Server API and local development: `apps/server/README.md`.
- 在一个新功能讨论到一定程度时，可以适当向用户建议是否将当前话题注册进roadmap。在代码开发完成某个阶段时，自动填充roadmap。


Deployment drafts are currently archived and should not be treated as mainline
project plan until the user asks to revisit deployment.

## Project Art Direction

All visual design and UI restyling must follow the project's indexed art
direction, not an agent's default aesthetic. Read the reference cards, tokens,
screenshots, and interaction evidence before implementation. Adapt them to
lumen's quiet overlay, accessibility, and existing theme contracts; do not copy
third-party branding or unlicensed assets. If a reference conflicts with product
behavior or reading-mode control, preserve those constraints and explain the
visual tradeoff.

### Art Direction Index

- **lumen current reference:** `tools/art-director/library/_inbox/www.linusbio.com/`.
- Start with `linusbio-home/card.md`, `linusbio-home/tokens.json`, and
  `linusbio-home/raw/screens/`; inspect other page captures for relevant layouts.
- Motion and interaction evidence: each capture's `animations.json`,
  `interactions.json`, and `raw/` recordings/screenshots.
- Existing adaptation and theme contract:
  `docs/superpowers/specs/2026-10-10-linusbio-theme-design.md`.
- Reference cards may contain unfinished analysis. Treat captured tokens and
  screenshots as evidence, not TODO text as an approved design decision.
- Keep this index updated when the owner changes the project's art direction.

## Current Stack Snapshot

Use `docs/project-status.md` for exact current state. At a high level:

- Backend: Bun, SQLite, Bun WebSocket server.
- Extension: MV3, Vite, React, TypeScript.
- Anchoring: local `@lumen/anchoring` package using W3C-style selectors and
  fuzzy quote recovery.
- Rendering: CSS Custom Highlight API for markers, React overlay for cards and
  panels.

Do not swap core stack choices without reading the architecture rationale and
getting user approval.

## Repository Orientation

```text
apps/extension/    MV3 browser extension
apps/server/       Bun backend
packages/schema/   shared types
packages/anchoring/ anchoring implementation
docs/              product, architecture, technical, and status docs
scripts/           CLI and shared utility scripts
```

The old 0.x prototype is deprecated reference only. Do not import code from it.

## Working Conventions

- Respond to the user in Chinese unless they switch language.
- Code and repo docs are English unless the user asks otherwise.
- Prefer editing existing files over creating new docs.
- Do not create new documentation files unless asked; expanding docs dilutes the
  signal.
- If you change an English doc that has a Chinese mirror, update the mirror too.
- Commit messages are imperative, present tense, and have no AI co-author tags
  unless requested.
- Do not revert unrelated user changes. Treat a dirty worktree as normal.
- No emojis in code, docs, or commit messages unless explicitly requested.

## Extension Workflow

The user's normal extension loop is:

```bash
bun run dev:extension
```

Then refresh the test tab. Reload the extension at `chrome://extensions` only
when `manifest.json` or the service worker changes. Do not recommend full
production builds as the default development loop.

## Historical Context To Preserve

- 0.x overbuilt knowledge infrastructure before validating participation. current beta is
  deliberately narrower.
- Older docs may mention scheduled co-reading or floating danmaku as central.
  That framing is superseded by async card accumulation, opt-in companion mode,
  and reading modes.
- Prism is part of the larger vision and Atlas is one of its future modules, but
  current beta should validate Lens participation first.
- Lens body is Markdown. `[[lens:id]]` and `[[url:...]]` references are
  first-class.
- Per-Lens anonymity is moderation-aware: the UI may hide the author, but the
  server records the real author.
- Visual identity should extend the existing quiet marker, card, popover, and
  geometric bloom language rather than introducing a new motion vocabulary.
