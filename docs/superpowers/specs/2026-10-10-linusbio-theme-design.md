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
