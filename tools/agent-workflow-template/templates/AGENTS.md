# {{PROJECT_NAME}} Agent Instructions

This file is the entry point for coding agents working in {{PROJECT_NAME}}.
It defines the collaboration contract and routes agents to the current source
of truth. Project-specific product and architecture rules belong in the linked
documents, not in this generic protocol.

## Source of truth

- Current implementation and near-term plan: `docs/project-status.md`
- Stable user and collaboration context: `docs/USER_CONTEXT.md`
- Agent-readable feature roadmap: `docs/roadmap.md`
- Product direction: `{{PRODUCT_OVERVIEW_PATH}}`
- Technical architecture: `{{ARCHITECTURE_PATH}}`

If documents disagree, prefer the newest explicit user instruction, then the
current project status, then the relevant feature record, then older planning
documents.

## Start of every task

1. Read this file and `docs/project-status.md`.
2. Read `docs/roadmap.md` and identify the immutable feature ID.
3. Read that feature's `feature.json` and `note.md`.
4. If Roadmap Studio is installed, select the project with `list_projects`, read
   `read_agent_bus_summary` and relevant Feature attentions. Inspect existing work
   associations and the latest relevant Thread/Handoff. Read the installed
   Studio README agent operating guide on first use or after resuming old work.
5. Before code changes, inspect affected long-lived module responsibilities,
   provider contracts, consumer assumptions and suggested checks through
   `list_modules`/`get_module` or `docs/roadmap/modules/<projectId>/`.
6. Read relevant product, architecture, caller, and test documentation and inspect
   nearby code before choosing an abstraction.
7. State the smallest useful implementation slice and its verification plan.

## Long-lived module dependencies

- Maintain declarations when adding a durable module, adding/removing a
  cross-module dependency, or changing public shape, behavior or persistence.
- Record public promises on the provider and dependency assumptions on the
  consumer. Read actual implementation/callers; scope backfill to current work.
- Empty declarations mean unknown coverage. Mark unreviewed relationships
  `declared` or `inferred`; do not invent reviewed evidence or passing checks.
- With Studio, associate existing modules/reports through `moduleRefs` on work
  records. Module dependencies and Feature dependencies remain separate.
- Recheck Bus and Attention when scope changes and before handoff. Use
  `read_bus_feed` with its returned revision as `since` for continued polling.
- Graphs and analysis are advisory; recommendations and acknowledgements are not
  executed tests. Without Studio, record the same ownership and dependency
  information in the project's existing architecture or feature notes; no MCP or
  application installation is required by this template.

## Scope and ownership

- Preserve existing behavior and public APIs unless the user requests a change.
- Keep the work inside the feature's `scope` and `allowedAreas`.
- Treat `outOfScope` as an intentional boundary.
- Do not expand scope, reopen deferred work, or change product direction silently.
- Ask for a human decision when a change affects product center, public API,
  architecture, data migration, security boundary, or release scope.
- Treat unrelated dirty worktree changes as existing user work.
- Do not commit unless explicitly requested.

## Implementation defaults

- Prefer single-responsibility modules with clear ownership.
- Keep domain logic, IO, UI, orchestration, validation, formatting, and
  persistence separate when they have different reasons to change.
- Read callers and tests before introducing an abstraction.
- Prefer small, behavior-preserving changes over broad rewrites.
- Do not add a layer merely because it makes a file look cleaner.
- Keep changed code easy to test.

## Delegation

When using another agent, give it a bounded write scope and an explicit contract:

- goal;
- included work;
- excluded work;
- allowed paths;
- acceptance criteria;
- verification commands;
- required handoff fields.

Review delegated changes before integrating them.

## Completion and handoff

Before reporting completion:

- run the scoped checks;
- report passed, failed, skipped, and blocked checks separately;
- list changed files and material risks;
- update the feature at a meaningful stage boundary;
- update `docs/project-status.md` when implementation or release state changes;
- leave a concrete resume point for the next agent.
- report module/dependency maintenance as updated (IDs and changes), inspected/no
  change needed (reason), or unresolved (gap and next step); include relevant
  report references and actual versus unexecuted checks in the handoff.

Do not record every small edit. Record decisions, boundaries, blockers,
verification, and changes that affect future work.
