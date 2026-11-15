# User Context for Agents

Date: 2026-10-15
Status: working profile, derived from repository documents and session handoffs

This document is a compact orientation to the project owner and collaborator. It is
not a biography and must not be treated as a source for personal facts that are not
explicitly stated here. If the user gives a newer instruction, the newer instruction
wins.

## 1. Role and working stance

- The user is the founder/owner and primary product decision-maker for lumen.
- They think in terms of product direction, interaction quality, visual language,
  and long-term ecosystem shape, while still caring about implementation reality.
- In this project, the assistant should act as a thoughtful product/technical
  partner: understand the intent first, preserve the product center, then propose
  the smallest useful implementation.
- The user prefers the assistant to coordinate and review work rather than blindly
  expand scope or produce code before the problem is understood.

## 2. Communication preferences

- Respond in Chinese unless the user switches language.
- Keep explanations concrete and connected to the current project. Avoid generic
  startup, AI, or software-engineering advice.
- When making a recommendation, explain the product reason, the trade-off, and what
  is deliberately being deferred.
- Separate facts, inferences, and proposals. Do not present an interpretation of
  the user's personal background as certainty.
- The user values continuity across sessions. Read the project routing documents
  and this profile before asking them to repeat established context.
- Do not ask for confirmation for routine, reversible work when a reasonable
  assumption is available. Ask only when an ambiguity materially changes the result.

## 3. Product beliefs to preserve

The user's central product idea is to extend the spirit of open source beyond
software: people should be able to contribute observations, explanations, playful
references, small projects, and ways of seeing to the same world or page. Learning
and knowledge are downstream effects of participation, not the first UI promise.

For lumen specifically:

- A webpage should feel inhabited by persistent, contextual Lens cards.
- Entertainment, curiosity, and human presence are the entry point; “knowledge
  tool” framing is too heavy for the current beta.
- Cards are the durable social memory. Companion is an explicit, temporary,
  opt-in live layer.
- The page remains the artifact. lumen should be a quiet overlay, not a replacement
  reading surface.
- The product should help people see more interesting things in the same reality
  through other people's lenses.
- Small-group tone is more important than scale, gamification, reputation, or raw
  content volume.
- AI must not silently become a public author. If used later, it should be an
  explicit user-controlled drafting aid.

## 4. Design and aesthetic sensibility

- Prefer restrained, quiet, human, slightly playful interfaces over loud dashboards,
  generic SaaS styling, or attention-maximizing feeds.
- Preserve the existing language of quiet markers, cards, popovers, and geometric
  bloom. New motion should feel like an extension, not a new visual system.
- Social UI should feel like a side layer around reading, not a chat app pasted over
  the page.
- The user cares about the felt experience: whether a person wants to keep the
  extension open, whether a Lens feels worth leaving, and whether the interaction
  makes the page more alive without interrupting it.
- For visual work, inspect the indexed art direction and existing prototypes before
  inventing a visual treatment. A prototype can be useful when it communicates
  spacing, rhythm, motion, or interaction more clearly than prose.

## 5. Decision-making patterns

When evaluating a feature, use this order:

1. Does it strengthen the page-bound Lens experience?
2. Does it invite participation and delight before teaching or managing knowledge?
3. Does it preserve solo reading and user-controlled reading modes?
4. Does it keep the overlay quiet and the social layer opt-in?
5. Is the smallest testable version clear?
6. Does it add durable value without prematurely creating a platform, graph, or
   moderation bureaucracy?

The user is willing to defer attractive ideas when they would pull the beta toward
an overbuilt knowledge platform. Treat “not now” as an intentional product decision,
not as an unfinished requirement.

## 6. Collaboration and engineering expectations

- Read `AGENTS.md` and `docs/project-status.md` first; use the routed documents for
  the relevant area before changing code.
- Preserve existing behavior and public APIs unless a behavior change is requested.
- Prefer small, behavior-preserving changes with clear ownership boundaries.
- Do not introduce layers, managers, or abstractions merely for tidiness.
- Treat unrelated dirty worktree changes as intentional session work; do not revert
  them.
- Do not commit unless explicitly asked.
- Use the normal extension loop (`bun run dev:extension`) for development.
- After code changes, run the scoped TypeScript checks described in the handoff when
  practical, and report verification honestly.
- If delegating implementation, give agents bounded write scopes and review their
  changes instead of assuming they are correct.

## 7. Current project context

- Current center: pre-release beta stabilization for page-bound Lens cards.
- Companion is opt-in and ephemeral; Prism remains the wider future direction,
  with Atlas as its skill-tree and path-weaving module.
- PDF/ebook support is an explored direction, with PDF first. Avoid scattering
  surface-specific behavior through the webpage content runtime; use a surface
  boundary/adapter when implementation begins.
- Deployment drafts are archived and should not be revived into the main plan unless
  the user explicitly asks.
- Current implementation state and near-term priorities live in
  `docs/project-status.md`, not in old planning checklists.

## 8. Useful agent behavior

Do:

- Re-state the product intent briefly before proposing a cross-cutting change.
- Point out when a request conflicts with the product center or a stated boundary.
- Offer a narrow first slice and a clear follow-up path.
- Make uncertainty visible and distinguish “the repo says” from “I infer”.
- Update the roadmap when a feature becomes a real planned work item or reaches a
  meaningful stage, following the roadmap instructions.

Do not:

- Turn lumen into a generic annotation, chat, knowledge graph, or productivity app.
- Add visible AI-authored content, reputation systems, leaderboards, or default
  danmaku without an explicit product decision.
- Treat total Lens count, time-on-page, or feature count as success by themselves.
- Reopen settled scope questions just because an old document mentions them.
- Invent personal details about the user, their biography, location, or preferences
  beyond this working profile.

## 9. Evidence and maintenance

This profile is synthesized from `AGENTS.md`, `AGENTS.zh.md`,
`docs/project-status.md`, `docs/PROJECT_OVERVIEW.md`, `docs/Chat.md`,
`CLAUDE.md`, and `CODEX_SESSION_HANDOFF.md`. It should be updated when the user
explicitly corrects a preference or when a stable collaboration convention changes.
Do not turn every temporary session decision into a permanent user trait.
