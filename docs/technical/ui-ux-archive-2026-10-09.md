# lumen UI/UX Archive

Date: 2026-10-09  
Baseline commit: `38abaf7 Checkpoint current lumen UI and UX baseline`

This document records the complete current extension UI/UX state before the
`paper` skin. It is a historical reference, not a second source of runtime
truth. Runtime behavior remains defined by the code and the theme contract.

## Scope

The baseline includes the current Lens card/thread, passage marker and overlap
heat, Composer, InfoPanel, Orb, Companion chat and emoji layer, popup controls,
reading modes, references, orphan re-anchoring, and theme token adapter.

The baseline has `classic` as the default theme and `signal` as the alternate
theme. The theme host contract is `data-lumen-theme` plus `data-lumen-mode` on
the Shadow DOM host.

## Visual Surfaces

- Page markers are quiet CSS Custom Highlights with Shadow DOM overlap heat.
- Lens cards are opaque editorial reading surfaces with a capped long-reading
  region and internal scroll.
- Passage threads share a quote header and use progressive collapse for larger
  same-passage groups.
- Popovers and InfoPanel surfaces enter contextually; they are not a persistent
  HUD.
- The Orb is a fixed 40px page-level control with a presence indicator.
- Bloom is a bounded geometric acknowledgement emitted by marker/card actions.
- Popup controls use compact segmented theme and reading-mode controls.

## Interaction Contract

- Solo reading is the default; Companion is explicitly opt-in.
- Reading mode controls social signal volume and cannot be overridden by a
  theme or Lens importance.
- Lens actions include reading/expansion, references, reactions, copy, report,
  locate, and eligible orphan re-anchoring.
- Long cards scroll internally and preserve passage anchoring.
- Touch/no-hover states keep important actions visible.
- Reduced motion suppresses entry and bloom interpolation and keeps content
  usable in a static state.

## Known Constraints

- Overlay styles are Shadow DOM isolated, while markers still interact with
  host-page text and browser Custom Highlight rendering.
- Host backgrounds may be light, dark, image-based, or unknown; opaque reading
  surfaces and measured contrast are required.
- The reading adapter currently keeps Lens paper light even when the host or
  legacy `signal` chrome is dark.
- The existing expand path has a legacy layout-affecting max-height transition;
  new theme motion must not add similar transitions.

## Reference Files

- `apps/extension/src/styles.css`
- `apps/extension/src/theme.ts`
- `apps/extension/src/popup.css`
- `apps/extension/src/content/Overlay.tsx`
- `apps/extension/src/content/components/`
- `docs/technical/theme-system-design.md`
- `docs/ui-specimen.html`
- `docs/ui-optics-lab.html`

## Excluded From Baseline Commit

Local environment/configuration and generated artifacts were intentionally left
out of the baseline commit: `apps/extension/.env.development`, `tmp-shots/`,
`.agent-reference/`, `.claude/settings.local.json`, and art-director runtime
profiles, dependencies, media, and logs.
