# LinusBio Skin Design

## Intent

Add a new `linusbio` theme to the extension. It applies one visual system to
the webpage overlay and popup while preserving existing product behavior,
reading modes, storage keys, and public APIs.

The visual reference is the LinusBio material captured in
`tools/art-director/library/`: a blue/teal field, near-white paper surfaces,
hairline rules, light typography, restrained glass controls, and a sparse warm
accent.

## Theme Contract

`linusbio` is a new `LumenThemeId`; `classic`, `signal`, and `paper` remain
available and `classic` remains the default.

- Primary: `#317ea6`; soft primary: `#e8f2f6`.
- Accent: `#cf6b3c`; soft accent: `#faeee8`.
- Text: `#161616`; muted text: `rgba(23, 23, 23, 0.62)`.
- Panel: `rgba(255, 255, 255, 0.97)`; solid surface: `#fbfcfc`.
- Subtle/strong rules: `rgba(49, 126, 166, 0.18)` and `rgba(49, 126, 166, 0.34)`.
- Panel radius is 8px, controls 4px, pills remain fully rounded.
- Use one low-spread shadow family; reserve backdrop blur for floating controls.
- Use `cubic-bezier(0.4, 0, 0.2, 1)` with 150/300/500ms durations.
- Bloom colors are blue-led with a limited coral step; no new shape vocabulary.

## Overlay Treatment

Lens cards, Composer, InfoPanel, and Companion use the white-sheet surface,
blue hairline rules, compact radius, light-weight headings, and higher-contrast
body copy. Quote, reference, reaction, and debug areas are separated by rules
and pale blue washes rather than layered purple shadows.

Markers use the primary blue. Cluster heat and bloom progress from blue toward
coral. Quiet, Thinking, and Full retain authority over opacity, density, and
motion.

### Companion Alignment (2026-10-11)

The live Companion panel follows the selected skin rather than forcing a dark
teal field in every theme. In LinusBio it uses the near-white panel, blue rules,
8px panel radius, 4px controls, and a light heading. Sticker tabs, chat messages,
receiver controls, and the inactive listening placeholder share those tokens.
Own messages use a pale primary wash; coral is not a second chat palette.

Remove the decorative blurred field, retain the existing bloom vocabulary, and
keep explicit opt-in membership and reading-mode behavior unchanged. The live
chat composer owns a Companion-specific class so generic Lens authoring rules
do not position or texture it. Keep keyboard focus visible, the panel scrollable
on short viewports, and reduced-motion preferences respected. Other skins retain
their own palette, including Signal's dark surface.

### Companion Refinement (2026-10-11)

Use a 98%-coverage solid-theme tint and 20px backdrop blur for the floating
Companion surface. The goal is to obscure page text and imagery, not create
see-through glass. Solid surfaces remain the fallback without blur support;
text and controls keep full opacity. This is a scoped exception to the original
floating-control-only blur guideline.

Keep one Find companion action in the unjoined body; the header only gains Leave
after joining. Animate the bounded shell's measured natural height for 300ms,
anchored at its existing bottom edge, with a short opacity entrance for joined
content. Observe content rather than the animated shell, cancel superseded
motion, and skip motion when reduced motion is requested.

Replace the italic-letter Orb with an original pair of offset outlined Lens
cards. Use theme-colored strokes, a lightly frosted compact shell, and a small
presence dot. Preserve connecting, empty, occupied, expanded, focus, and toggle
semantics without a continuous animation or any borrowed brand artwork.

## Popup Treatment

Keep the existing 292px width and all business flows. Recompose the popup as a
compact research index:

- A 52px blue title band with `lumen` and the current handle when logged in.
- Hairline-separated Reading mode, UI skin, and current-site controls.
- Theme choices show a color swatch and label; the active choice is blue with
  white text.
- The signed-out view uses the same title band, one short explanation, two
  fields, and one primary action.
- Privacy and Log out remain footer actions, with Log out unfilled.

Theme changes continue to write the existing storage preference immediately and
update both the popup root and content host.

## Boundaries And Verification

No backend, schema, reading-mode semantics, storage key, or public API changes.
Add theme profile/normalization coverage and preserve existing theme-host and
popup behavior. Verify with:

```text
bun run typecheck
bun run test
bun run build:extension
```

The build may require local execution if the sandbox blocks Vite/esbuild.

## Operator Console Adaptation (2026-10-25)

The standalone server console uses the same primary blue, near-white sheets,
blue hairline rules, 8px panels, 4px controls, and restrained coral accent. Its
blue navigation rail and light headings adapt the captured reference to dense
moderation work. Arial/Helvetica body text and Segoe UI light headings use local
system fonts; no proprietary reference fonts or third-party brand assets load.
The original paired Lens-card mark replaces the previous gradient tile.

Tables scroll within their panels. At narrow widths, navigation scrolls
horizontally, inspection stacks below results, and the signed-in account strip
hides signup fields. Focus remains visible, active navigation exposes
`aria-current`, fields have associated labels, and reduced motion disables
transitions. Reading modes, moderation workflows, API contracts, and auth storage
retain their behavior. Glass is unnecessary for this full-page surface.

Verified against real fixture data across all seven views at 390, 768, 1024 and
1440px, with existing moderation browser acceptance. The static console was
published to the existing VPS release; external HTTPS checks with the authorized
Daze account verified all seven views and management APIs at desktop/mobile
widths. Before publishing, the previous HTML was backed up under
`/opt/lumen/backups/20261025145542-console-style/index.html`.
