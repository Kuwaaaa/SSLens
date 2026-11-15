# {{PROJECT_NAME}} Agent Roadmap

Generated: {{YYYY-MM-DD}}

This view is for fresh-context agents. Canonical feature data lives under
`docs/roadmap/features/<feature-id>/feature.json`; feature notes live beside it.
Do not edit generated views by hand.

## Agent rules

- Features are the stable unit across sessions.
- Read the relevant feature before changing code.
- Respect `scope`, `outOfScope`, `allowedAreas`, and the current stage.
- Update at meaningful boundaries, not for every small edit.
- Record verification and skipped checks honestly.
- Leave a resume point when work continues later.

## Active features

- {{FEATURE_ID}}: {{FEATURE_TITLE}} — {{FEATURE_STATUS}}

## Feature record shape

Each feature should contain a goal, why, scope, exclusions, current stage,
next actions, relevant links, verification expectations, decisions, and a
resume point.

## Update protocol

Update the canonical feature data first. Regenerate this view after intentional
changes. Keep implementation truth in `docs/project-status.md` and deeper
feature context in each feature note.
