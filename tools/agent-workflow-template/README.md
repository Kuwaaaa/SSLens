# Portable Agent Workflow Template

This directory is a copyable starting point for projects that use coding agents
across multiple sessions, branches, or worktrees.

The template extracts the collaboration protocol currently used by lumen:

- one agent entry point and a routed source of truth;
- feature-led work instead of conversation-led task lists;
- explicit scope, exclusions, stages, and resume points;
- bounded delegation and human-controlled scope changes;
- durable handoff and decision history;
- verification recorded with the implementation result.
- long-lived module responsibilities and consumer-owned dependency assumptions.

The template contains no product rules, framework assumptions, or lumen-specific
paths. Replace the placeholders after copying it into another repository.

The reusable boundary has three layers:

1. **Workflow template**: the portable collaboration protocol in this directory.
   It covers agent entry points, feature records, stages, handoffs, decisions,
   and verification. Other projects can adopt it directly.
2. **Roadmap Studio core**: the optional local storage, validation, projection,
   REST, MCP, and CLI implementation. A project can adopt these capabilities
   without adopting lumen's product vocabulary.
3. **Project profile**: product rules, source-of-truth documents, status labels,
   visual identity, feature records, and project-specific guardrails. The lumen
   profile belongs to lumen and should not be copied as generic behavior.

A project may adopt only the workflow template, adopt the template plus the
Roadmap Studio core, or use both. The template is therefore a reusable
workflow asset, while lumen remains one concrete profile and first implementation
of that workflow.

## Optional Roadmap Studio integration

The template can be used without an application. A project only needs the
canonical feature records and the agent reading order described by its copied
`AGENTS.md`. When a project wants local CRUD, generated projections, MCP access,
or a browser overview, it can add the independent Roadmap Studio App as a
separate tool.

The App is intended to live in the adopting repository's `apps/roadmap-studio/`
directory, or to be installed as a standalone local tool. It receives the project
location through a project root or docs root:

```sh
bun run roadmap-studio -- --project-root /path/to/project
# or
ROADMAP_PROJECT_ROOT=/path/to/project bun run roadmap-studio
```

The portable filesystem contract is:

```text
<project>/docs/roadmap.json                  # generated index
<project>/docs/roadmap/features/<id>/         # canonical feature records
<project>/docs/roadmap/threads/               # agent work context
<project>/docs/roadmap/changesets/             # feature-aware work units
<project>/docs/roadmap/events/                 # project change ledger
<project>/docs/roadmap/attentions/             # review attention
<project>/docs/roadmap/handoffs/               # resumable handoffs
<project>/docs/roadmap/modules/<projectId>/   # long-lived module declarations
<project>/docs/roadmap/module-analyses/<projectId>/ # advisory snapshots
<project>/docs/roadmap/bus/                    # collaboration requests
<project>/docs/roadmap.md                     # generated agent projection
<project>/docs/roadmap.html                   # optional browser overview
```

A project may override the paths with `--docs-root` or `ROADMAP_DOCS_ROOT`.
The App owns storage validation, projections, REST, MCP, and CLI behavior; the
project profile owns product vocabulary, source-of-truth links, status meaning,
visual rules, and feature content. Keep the template's `AGENTS.md` and the App's
configuration aligned so an incoming agent can locate both the project status and
its canonical feature record.

With Studio installed, use the [agent operating guide](../../apps/roadmap-studio/README.md#agent-operating-guide)
for project selection, startup/resume checks, module maintenance and evidence.
The copied entry point requires checking module dependencies before code changes
and reporting their maintenance at handoff. Without Studio, keep this information
in existing architecture/feature notes. No graph, automatic test executor or
notification delivery is supplied by copying the template alone.

During the lumen migration, `scripts/roadmap-*.ts` and
`scripts/serve-roadmap.ts` remain compatibility wrappers. Other projects should
adopt the App through its project-root/docs-root contract rather than copying
lumen's scripts or importing lumen-specific modules. A copied template does not
require the App, and an App installation does not replace the template's agent
handoff and verification rules.

## Quick start

From the repository root:

```sh
cp tools/agent-workflow-template/templates/AGENTS.md AGENTS.md
mkdir -p docs
cp tools/agent-workflow-template/templates/docs/project-status.md docs/project-status.md
cp tools/agent-workflow-template/templates/docs/USER_CONTEXT.md docs/USER_CONTEXT.md
cp tools/agent-workflow-template/templates/docs/roadmap.md docs/roadmap.md
cp -R tools/agent-workflow-template/templates/docs/roadmap/features/example-feature docs/roadmap/features/example-feature
```

On Windows PowerShell, use `Copy-Item` with the same source and destination
paths. Replace every `{{PLACEHOLDER}}` before asking an agent to implement work.

The example project shows the resulting layout:

```text
AGENTS.md
docs/
  project-status.md
  USER_CONTEXT.md
  roadmap.md
  roadmap/features/example-feature/
    feature.json
    note.md
```

## Operating contract

Every agent should read `AGENTS.md`, then the current project status, then the
agent roadmap and the relevant feature record before changing code. A feature
record is the stable unit across sessions. An agent run is temporary.

Agents may update status, append meaningful progress, and record verification.
They must not silently expand scope, reopen deferred work, overwrite unrelated
user changes, or claim skipped checks passed.

## Adapting the template

1. Replace project identity placeholders in `AGENTS.md` and `docs/`.
2. Add the project's product and architecture source-of-truth documents.
3. Create one feature record for each real work item.
4. Keep generated roadmap views separate from canonical feature data.
5. Add the project's scoped verification commands.
6. If using Roadmap Studio, point it at the project root or docs root and verify
   that its generated files are ignored or reviewed according to project policy.
7. Run `bun run validate` before committing the adopted template.

The template is intentionally small. Add REST, MCP, generated projections,
locks, or worktrees only when the project has a real need for them.


