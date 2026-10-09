# Paper Theme Design

Date: 2026-10-09  
Status: Approved for implementation

## Goal

Add `paper` as an independent, selectable lumen skin while preserving
`classic` as the default and keeping `signal` available. The skin changes
visual personality only; Lens, Companion, reading-mode, anchoring, and popup
behavior remain unchanged.

## Visual Direction

`paper` uses a warm opaque reading surface, deep teal ink and rules, and a
restrained ochre accent. It should feel like a quiet annotated page rather
than a dashboard. The page remains the visual artifact, cards remain the
primary surface, and no new overlay layer or decorative ambient animation is
introduced.

## Implementation Boundaries

- Add `paper` to the existing theme ID/profile contract in `apps/extension/src/theme.ts`.
- Add a `paper` host token profile in `apps/extension/src/styles.css`.
- Add matching popup tokens in `apps/extension/src/popup.css`.
- Keep reading-surface adapter semantics and reading-mode precedence intact.
- Use a smaller paper bloom palette, spread, and generated shape counts while
  retaining the existing Bloom verb and reduced-motion behavior.
- Do not change component markup, routing, storage keys, or default theme.
- Update only the `theme-system` roadmap entry at the meaningful stage boundary.

## Archive

The pre-skin state is archived in
`docs/technical/ui-ux-archive-2026-10-09.md` and is anchored to baseline commit
`38abaf7`. That archive is the comparison and rollback reference for this work.

## Verification

- Run extension type/build checks and theme-related tests.
- Verify the popup exposes all three themes and keeps `classic` selected by
  default.
- Verify paper cards and controls remain readable on light, dark, image, and
  unknown hosts.
- Verify Quiet/Thinking/Full values and reduced motion continue to override
  theme personality.
- Check the existing specimen/optics surfaces at 480px and touch/no-hover
  conditions.
