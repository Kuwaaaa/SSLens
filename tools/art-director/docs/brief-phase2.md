# art-director - Phase 2 Brief

Three additions: system-level analysis (relationships and experience),
structured card data, and a small local index server for viewing the library.
Stay inside `tools/art-director/`. Do not commit. Implement without asking for
confirmation. English only, no emojis.

## A. System-level analysis

Element cards miss how elements relate and what the visitor experiences. Add a
second card kind, the **system card**, one per site, stored in
`library/systems/<site-slug>/card.md`.

### A1. Config

Add `art-director.config.json` at the project root (loaded by every command,
CLI flags override it):

```json
{
  "capture": {
    "viewports": ["1440x900", "390x844"],
    "videoFrames": 16,
    "ux": "light"
  },
  "serve": { "port": 4173 }
}
```

### A2. UX depth: `--ux light|deep` (default from config, default `light`)

- `light`: current behavior (scroll-steps, hover probing).
- `deep`: additionally probe interactions on each page. Candidates: elements
  with `aria-expanded`, `details > summary`, `[role=tab]`, menu buttons,
  accordions, carousels' next/prev buttons. For each (cap 20 per page): record
  before screenshot, click, wait for animations to settle (max 2 s), after
  screenshot, a short DOM change summary (elements appeared/disappeared, text
  snippets), and animations started. Write `interactions.json` and
  `raw/interactions/<index>-before.png|after.png`. Animation trigger value
  `click:<selector>`. Restore state afterwards (press Escape / click again /
  reload if needed).
  Safety rules, enforced in code: never submit forms, never type into inputs,
  never click elements that navigate to another origin, never click elements
  whose accessible text matches
  /delete|remove|buy|purchase|checkout|pay|submit|sign ?out|log ?out|unsubscribe|subscribe|confirm/i.

### A3. Relationship hints: `relations-hints.json`

Machine-generated candidates the analyst agent verifies (not conclusions):
- Color echoes: palette colors from videos and screenshots matched against
  tokens.json colors (CIEDE2000 delta E < 6). Each hint: both sides, delta E,
  where each appears.
- Shared motion tokens: groups of animations/transitions sharing the same
  easing and duration across different components.
- Repeated media: same video content (sha256) used on several pages, and
  videos whose frame structure matches but palette differs (compare
  downscaled grayscale frame sequences; flag as possible regrade).

### A4. `ad system <site-host>`

Generates `library/systems/<site-slug>/card.md` skeleton from all captures of
that host (in inbox or filed): storyboard rows prefilled from the home page's
scroll-steps.json, relation hints listed as candidates, links to every filed
element item from that host. Agent fills judgment sections.

System card format (add to playbook as section "System Cards"):

- Summary (one line)
- Sources (pages captured, dates)
- Transferable Rules: table `Rule | Evidence | Strength (strong/weak)`.
  These are the most valuable output; they map directly into a project style
  profile.
- Relationships: table `From | To | Type | Evidence`, Type one of
  echo / contrast / handoff / sync / hierarchy.
- Scroll Narrative: table `Step | Screenshot | Focal element | Motion state |
  Information beat | Pacing`.
- Interactions (deep mode only): table `Element | Feedback | Motion | Notes`.
- What Not To Take
- Element Items (links)

Playbook updates: decomposition now has three levels - element, relationship,
experience. Translation order: port rules and relationships first, then select
elements. Also add the pilot rules: video items and variants (item-level card
plus `variants/`), harvest noise is deleted not filed as anti-reference,
tie-breaking when a reference spans dimensions (file under the dimension that
would be lost if the reference were removed from the library).

## B. Structured card data

Cards get YAML frontmatter so the server can render visual components. The
markdown body keeps the existing sections.

```yaml
---
id: linusbio-404-bg
kind: element            # element | system
title: Blue sphere cluster that assembles and disperses
category: motion
tags: [material, particle-field]
medium: video            # page | video | image | gallery
source: https://...
captured: 2026-10-09
parent: home             # optional
palette:                 # from palette.json, role filled by agent if known
  - { hex: "#317ea6", coverage: 0.42, role: base }
type:                    # from tokens.json
  - { family: SuisseIntl, weight: 300, size: 130 }
motion:                  # from animations.json
  - { name: nav fade, duration: 300, easing: "cubic-bezier(0.4,0,0.2,1)", trigger: load }
media:
  - { path: raw/screens/1440x900-viewport.png, kind: screenshot, caption: Hero }
  - { path: contact-sheet.png, kind: contact-sheet }
  - { path: raw/scroll.webm, kind: video }
related: [linusbio-home]
---
```

- Card skeleton generation (capture, video, gallery, system) emits frontmatter
  prefilled from measured data (top 6 palette colors, top type styles, top
  motion entries by occurrences, available media).
- `ad cards migrate [path]`: add frontmatter to existing cards that lack it,
  prefilled from adjacent JSON data and the card's own title / category (from
  library location) / tags (from index.md). Must be idempotent and must not
  alter the markdown body. Run it on the filed linusbio items.
- Globally unique slugs: library folder names and index slugs are currently
  bare (`home`, `platform`) and will collide across sites. New rule: slug =
  `<site-key>-<slug>` where site-key is the registrable domain without TLD
  (`linusbio`). `ad file` and inbox naming must apply it. `ad cards migrate`
  renames existing filed folders accordingly and rewrites index.md slugs,
  `related`/`parent` references and "Related items" lines. Frontmatter `id`
  equals the slug.
- Parsing and serialization helpers in src/lib with tests. Use a small YAML
  dependency (e.g. `yaml`) rather than hand-rolling.

## C. `ad serve` - local index server

`bun run ad serve [--port N]`: Bun.serve, no frontend framework. Server-side
HTML templates in `src/serve/templates/`, one CSS file, a small vanilla JS
file. Markdown via `marked`. Reads the library on each request (no build
step, no cache needed at this size).

Routes:
- `/` library overview
- `/item/<category>/<slug>` element card page (variants shown as tabs)
- `/system/<slug>` system card page
- `/reviews/<file>` rendered review markdown
- `/media/<path>` static files from `library/` with HTTP Range support (video
  seeking) and correct content types. Prevent path traversal.

### Visual specification (follow precisely)

Concept: a quiet specimen sheet. The UI is achromatic so the references are
the only color on screen. No decoration competes with the material.

Foundations
- Light theme: page `#F4F3EF`, surface `#FBFAF7`, ink `#1A1A18`, muted ink
  `#6B6A65`, hairline `rgba(26,26,24,0.10)`.
- Dark theme (prefers-color-scheme, plus a toggle in the header persisted in
  localStorage): page `#121211`, surface `#1A1A19`, ink `#ECEAE4`, muted
  `#8E8C85`, hairline `rgba(236,234,228,0.10)`.
- No accent color, no gradients, no shadows. Borders are 1px hairlines.
  Radius 6px on media and tiles, 999px on tag pills.
- Type: UI `system-ui, -apple-system, "Segoe UI", sans-serif`; measured values
  (hex, ms, bezier, px, sizes, paths) in `ui-monospace, "JetBrains Mono",
  Consolas, monospace` with `font-variant-numeric: tabular-nums`. Scale 12 /
  14 / 16 / 20 / 28 / 40 px. Headings weight 400 (never bold), letter-spacing
  -0.01em at 28px and above. Labels 12px uppercase, letter-spacing 0.06em,
  muted ink.
- Spacing on a 4px grid; section gaps 48px.
- Motion: only `150ms cubic-bezier(0.2, 0, 0, 1)` for hover/focus. Under
  prefers-reduced-motion, no autoplay and no transitions.
- Focus ring: 2px ink outline, 2px offset.

Overview `/`
- Header 56px: "art-director" wordmark (14px, weight 500), search input
  (filters title, summary, tags client-side), theme toggle.
- Left rail 220px, sticky: categories with item counts (mono), then a
  `medium` toggle (all / page / video / image), then tag pills (top 30 tags by
  frequency, multi-select AND filter). Active state = ink text + 1px ink
  underline, nothing else.
- Main: first a "Systems" row (tiles span 2 columns), then the element grid:
  `grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 24px`.
- Tile: 4:3 media frame (viewport screenshot for pages, contact sheet's first
  frame or poster for videos, object-fit cover) with a 4px palette strip along
  its bottom edge, segments proportional to coverage. Below: title 14px ink,
  one-line summary 12px muted (single line, ellipsis), category label.
  Video tiles play the muted video on hover only (not under reduced motion).
  Hover: hairline becomes ink at 40% opacity. No scaling, no lift.
- Filters update the URL query string so views are shareable.

Element card page
- Header as overview plus breadcrumb `category / slug`.
- At >= 1200px two columns: left 60% media stage, right 40% data panel that is
  sticky (top 72px) and scrolls independently if taller than the viewport.
  Below 1200px, single column, data panel after primary media.
- Media stage: primary media large (video with native controls, muted, loop);
  then contact sheet; then scroll-step filmstrip (horizontal, scroll-snap,
  180px tall thumbnails, step index in mono below each); then full-page
  screenshot collapsed behind a "Show full page" button.
- Data panel sections, each with a 12px uppercase label:
  - Palette: 48px square swatches in a wrap row; under each the hex in mono
    and coverage as a percent; click copies hex (brief "copied" text, no toast).
  - Type: per style a specimen line "Aa Qq 0123" in the named family (falls
    back visibly - show the fallback note in muted text), plus
    family / weight / size in mono.
  - Motion: per entry a 96px square SVG of the cubic-bezier curve on a faint
    4x4 grid (linear diagonal dashed for comparison), name, duration and
    easing in mono, trigger. A play button animates a 12px ink square across a
    160px track using the real duration and easing - the point is to feel the
    curve. Keywords (ease, ease-in-out, linear...) map to their bezier values.
  - Tags (pills), Source (link, opens new tab), Captured date, Related items
    (64px thumbnails with titles).
- Markdown body below the two-column area, max-width 68ch, 16px/1.6, tables
  styled with hairlines and mono numbers.
- Variants: tabs above the media stage, switching media and data panel.

System card page
- Same header. Title and summary, then Transferable Rules as a prominent list
  (rule 20px weight 400, evidence 14px muted, strength as a small label).
- Scroll Narrative as a vertical storyboard: each row = screenshot thumbnail
  320px wide | focal element | motion state | information beat | pacing.
- Relationships table with small thumbnails for From / To when they reference
  library items, and the type as a pill.
- Element Items grid using the overview tile component.

General
- Missing data sections are omitted, never rendered empty.
- Pages must work with JS disabled except search, filters, copy, play, toggle.
- Accessible: semantic landmarks, alt text from captions, keyboard reachable.

## Verification

1. `bun test`, `bun x tsc --noEmit`.
2. `ad cards migrate` on the filed library; spot-check that bodies are byte
   identical below the frontmatter.
3. Capture any public site with `--ux deep` into `--out .tmp/verify`, check
   interactions.json and that no forbidden element was clicked; delete
   `.tmp/verify`.
4. `ad system www.linusbio.com` creates the skeleton (leave it for an analyst
   to fill; do not fill judgment sections yourself).
5. Run `ad serve`, then capture its own pages with the tool:
   `ad capture http://localhost:4173/ --out .tmp/selfcheck` and one element
   card page and the system page. Inspect the screenshots against the visual
   specification and fix discrepancies. Leave `.tmp/selfcheck` in place for
   review.

Final report: concise; list routes, new commands, and paths of the
self-check screenshots.
