# Portable Agent Workflow Template

Status: now
Progress: 55
Current stage: Template scaffold and validation
Last worked: 2026-10-22

## Resume Point

The copyable template, minimal adoption example, and validation script are
implemented and pass local validation. Next, apply the template to a second
repository and refine the adoption contract.

## Goal

Turn the current lumen agent collaboration method into a portable quick-start
subproject that can be copied into another repository and adapted with a small
amount of project-specific configuration.

## Implemented

- `README.md` with the adoption workflow and operating contract.
- Copyable `AGENTS.md`, project status, user context, roadmap, feature, and note templates.
- A filled-in `examples/minimal-project/` adoption example.
- `scripts/validate-template.ts` for required-file, JSON, placeholder, and project-specific-term checks.

## Scope

- Portable `AGENTS.md` entry protocol and document routing.
- Current-status, feature, stage, handoff, and verification templates.
- Feature-led roadmap structure with canonical data and generated agent view.
- Bounded delegation, scope control, meaningful updates, and honest verification.
- Adoption instructions and a minimal example project.

## Out Of Scope

- Hosted multi-user project management.
- Remote collaboration, cloud persistence, or GitHub synchronization.
- lumen-specific product rules in the portable core.
- Replacing an adopting project's own product and architecture documentation.

## Current Stage

The first copyable scaffold exists and passes local validation. The next risk is
whether the adoption instructions and placeholder contract remain clear when
used in a second repository.

## Next Actions

- Apply the template to a second repository.
- Check copy instructions on Windows PowerShell and a Unix shell.
- Refine placeholders and validation based on dogfooding.
- Add generated roadmap tooling only if a second project needs it.

## Decisions

- The reusable unit is a tools subproject rather than a product runtime feature.
- The portable core contains protocol and templates, not lumen product rules.
- Feature state remains the stable unit across agent sessions.
- Current state and append-only history remain separate.
- Scope expansion requires an explicit human decision.
- Verification results are part of the handoff contract.

## Verification

- `bun run --cwd tools/agent-workflow-template validate` — passed; 13 required files checked.
- `bun run roadmap:reindex` — passed; 21 roadmap features reindexed.
- Template typecheck and roadmap tests remain the next verification pass.

## Agent Update Protocol

Update this feature when the portable template boundary, copyable file set,
validation contract, or adoption guidance changes materially. Do not log every
small wording or formatting edit.

## Links

- `tools/agent-workflow-template/README.md`
- `docs/technical/agent-roadmap-design.md`
- `docs/technical/roadmap-studio-design.md`
- `AGENTS.md`
