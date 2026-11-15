# Extension Popup Information Architecture and Compact UI

## Grouped settings trial (2026-11-13)

- Implemented the owner-requested trial in the production popup: 292px wide,
  354px tall home/settings shell, LinusBio title band, near-white surface,
  light typography and restrained control outlines. This is a trial size, not
  a measured match to the previous toolbar popup.
- Home prioritizes reading mode, current-site identity/state and local PDF.
  Settings groups appearance, page controls and language; brush tuning is nested
  in a disclosure. Descriptions sit below full-width shortcut selectors.
- Back/Escape restores focus to Settings. Settings errors now appear beside the
  relevant controls. Registration supports form submission with Enter.
- Storage keys, account API and PDF handoff ownership are preserved. PDF stays
  mounted while navigating settings so an in-flight handoff is not discarded.
- Verification: extension TypeScript check and all 187 extension tests passed.
  Isolated Chromium rendered the actual popup source with mocked Chrome APIs:
  both locales, signed-in/out, four themes, mode/site writes, nested brush controls,
  shortcut-save errors, invalid PDF input, stable dimensions and keyboard focus
  restoration passed. Screenshots are in `.tmp/popup-review/`.
- Actual browser-action window/native chooser sizing and live backend registration
  are not covered by the isolated browser run. Owner visual review remains open.
- Dependency maintenance: updated `extension-popup` presentation invariant and
  recommended checks for home/settings navigation; provider contracts were
  inspected with no changes needed. No new module or dependency was introduced.

## Skin reduction and persistent brush preview (2026-11-13)

- Removed the Classic and Signal skin profiles and popup choices. LinusBio remains
  the default; Paper remains available. Existing stored Classic/Signal values
  normalize to LinusBio. Their popup and overlay token overrides were removed.
- Brush tuning keeps one live preview at the top of the tuning area for every
  brush variant, including original lettering. Preview stays visible while the
  variant, treatment, sliders or advanced controls change; the rest of the
  controls scroll beneath it.
- Verification after this pass: extension TypeScript check, 187 extension tests,
  production build, and isolated Chromium popup acceptance pass. The browser
  review harness now covers the two remaining selectable skins.

## Context

Reshape the browser-action popup around its primary current-page controls and entry actions while keeping its established width and avoiding growth in the default window dimensions.

Implementation update (2026-11-11): The compact shell and hierarchy are implemented. The initial registration record is retained in Git history; this canonical note records the delivered decisions and verification.

## Decisions

- Keep the 292px popup width and reduce shell padding, header height, and section spacing.
- Signed-in popup hierarchy is reading mode/current-site control, advanced settings disclosure, compact PDF action, then privacy/logout actions.
- Keep theme, marker/brush, interaction bindings, and locale in collapsed settings. Bound the expanded settings panel with its own vertical scrolling.
- Preserve signed-out registration and local PDF chooser/drop access.
- Keep the existing PDF component and file handoff boundary unchanged.

## Verification

- `bun run test:extension`: passed, 176 tests.
- `bun run build:extension`: passed; Vite reports the existing PDF-related large chunk warning.
- `bun x tsc --noEmit -p apps/extension/tsconfig.json`: passed.
- `bun run typecheck:roadmap:studio`: passed.
- `bun run test:pdf:browser`: not run; blocked because `playwright-core` is unavailable in this environment. The CUA browser bridge also reports that its host is unavailable.
- Real-browser verification of action-popup dimensions and signed-in/out interaction states remains pending. Default popup dimensions have not yet been measured in Chromium.

Module dependencies and path ownership were inspected against `extension-popup.json`; no declaration change was needed because the component boundaries and public contracts remain unchanged.

## Art-direction prototype (2026-11-12)

- Standalone review artifact: [Popup UI preview](../../../popup-ui-preview.html).
- Uses the captured LinusBio blue field, near-white surface, light typography, and blue hairlines. No external fonts or assets are required.
- Proposes a 292 x 354px shell with same-size home/settings navigation and internal settings scrolling. Height is a prototype target, not a measured match to the current browser popup.
- Includes signed-in/out previews, Chinese/English labels, reading-mode selection, site toggle, registration simulation, brush disclosure, and local PDF selection/drop feedback. No authentication, persistence, uploads, or PDF handoff occurs.
- Verification: inline JavaScript parses successfully with Node. Browser rendering, overflow, keyboard behavior, and actual extension dimensions remain unverified.
- Dependency maintenance: inspected/no change needed; this artifact adds no production imports, persistence contracts, or module dependencies. Production popup remains unchanged by this prototype work.

## Production pass (2026-11-12)

- Applied the compact control direction to `apps/extension/src/popup.tsx` and `apps/extension/src/popup.css`.
- The current-site action is now one button with `aria-pressed` and explicit enabled/disabled state text; the checkbox is removed.
- The PDF chooser/drop action now uses the same compact button density while preserving drag/drop, busy, invalid-file, and local-reader handoff behavior.
- Removed the invite-code field from the signed-out popup and stopped passing an invite code during registration.
- Verification: extension TypeScript check passed, 187 extension tests passed, and the extension production build passed. Browser visual measurement remains pending.

## HTML parity pass (2026-11-12)

- Matched the production PDF control to the HTML study with a compact file icon, primary action label, drop hint, and trailing arrow.
- Matched the site action copy and compact button treatment more closely to the approved reference direction; it remains a single `aria-pressed` state button.
- Updated English and Chinese popup copy for the local PDF action and site reading-mode action. TypeScript and i18n checks passed after the parity pass.

### Prototype revision (2026-11-12)

- Removed the invite-code field from the signed-out preview.
- Reduced the current-site row to a single compact line with an inline host hint.
- Made the signed-out form a flex child so the footer stays anchored at the popup bottom; settings and privacy actions no longer drift downward.
- Inline JavaScript syntax was rechecked with Node.
