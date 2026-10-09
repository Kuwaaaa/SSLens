# lumen Style Profile

All proposals in the first draft were approved by the owner on 2026-10-09.
`FACT` lines cite existing code or docs; unmarked lines are approved policy.
New additions must be marked `PROPOSED:` until approved.

## Visual Temperament

lumen is a restrained, page-first overlay: the webpage remains the artifact and persistent Lens cards make it feel inhabited. Its character is editorial and tactile rather than dashboard-like, using quiet markers, readable paper-like cards, small geometric blooms, and a compact popover/orb vocabulary. Participation should feel playful and accumulative, but never like school, a knowledge graph, or a stream of floating commentary. Motion is punctuation for an intentional action or opt-in Companion state, not ambient chrome.

## Hard Constraints

- FACT (AGENTS.md): the page is the artifact; lumen is a restrained overlay with quiet markers, and cards are primary.
- FACT (AGENTS.md): Solo reading is default; Companion and Lounge are explicit opt-in modes; Quiet / Thinking / Full are user control and must not be overridden by Lens importance.
- FACT (AGENTS.md; `docs/technical/theme-system-design.md`): accessibility > reading mode > surface constraints > theme personality; reduced motion overrides theme motion.
- FACT (AGENTS.md; `docs/technical/theme-system-design.md`): no default danmaku, visible AI-authored content, reputation/karma/leaderboards, or current-beta knowledge-graph UI.
- FACT (`docs/technical/theme-system-design.md`): the overlay must work on unknown hosts; generated bloom profiles distinguish light, dark, and image/unknown backgrounds, and measured composite text contrast must stay at least 4.5:1 where applicable.
- FACT (`apps/extension/src/styles.css`): the overlay is Shadow DOM isolated (`all: initial` at host level); page content must not bleed into its styles.
- Default new animation to `transform` and `opacity`; justify any layout, filter, or color animation in review.
- Treat host-background uncertainty as a reason to reduce bloom area/intensity or use an opaque card, never to increase spectacle.

## Signature Elements

| Element | Code location | Recognizable character |
| --- | --- | --- |
| Marker | CSS Custom Highlight API and SVG edge overlay in `apps/extension/src/marker.ts`; marker palettes and generated counts in `apps/extension/src/theme.ts` (`classic` primary `#6b21a8`, `signal` primary `#0891b2`) | A quiet, page-bound passage signal; it marks text without becoming floating text. Classic retains legacy violet/amber clusters outside the reading adapter (`docs/technical/theme-system-design.md`). |
| Lens card | `.card` in `apps/extension/src/styles.css`; `LensCard` / `LensThreadView` ownership in `docs/technical/theme-system-design.md` | Persistent, readable paper surface: 14px radius, `rgba(255,255,255,0.98)` baseline, 1px subtle border, capped long reading with internal scroll. |
| Popover | `.info-panel`, `.card`, and `@keyframes lumen-appear` in `apps/extension/src/styles.css` | Contextual reveal anchored to a page action; entry is 180ms with `translateY(4px)` to settled opacity, never a persistent HUD. |
| Orb | `.orb` in `apps/extension/src/styles.css` | Fixed 40px circular page control at right/bottom `18px`; italic Georgia mark and a small presence dot make page-level Companion state legible without competing with content. |
| Geometric bloom | `.bloom-layer-root`, `.bloom-shape`, `@keyframes lumen-bloom` in `apps/extension/src/styles.css`; palette/spread/counts in `apps/extension/src/theme.ts` | Short geometric burst emitted from a card outline or marker edge; `720ms`, compositor-friendly `transform`/`opacity`, staggered clockwise perimeter flow. |

## Token Source Of Truth

- `apps/extension/src/styles.css` — Shadow DOM semantic/component tokens, radii, shadows, surfaces, motion durations, orb/card/popover/bloom CSS.
- `apps/extension/src/theme.ts` — theme IDs, marker colors, bloom colors, spread, and shape counts.
- `apps/extension/src/popup.css` — popup-only token overrides and control radii (`6px` input, `3px` button, `4px` segmented controls, `2px` mode buttons).
- `docs/technical/theme-system-design.md` — contract, precedence, reading-surface adapter, theme/mode interaction, and accessibility rules.
- `docs/ui-optics-lab.html` — measured marker/bloom/background contrast findings and unresolved host-image limitations.

## Motion Vocabulary

The closed vocabulary begins with motion already shipped in code; proposals fill only semantic gaps.

Two curves, two jobs. Functional motion (enter, expand, settle, handoff) uses
`cubic-bezier(0.2, 0.8, 0.2, 1)` at 120-340ms. Expressive motion (bloom, toss)
uses `cubic-bezier(0.16, 1, 0.3, 1)` at 720-1180ms. A third curve is a new
vocabulary decision, not a local tweak.

Legacy exception: Expand currently animates `max-height`, margin and padding.
It is tolerated in existing code; new motion must not copy it.

| Verb | Meaning | Duration Range | Easing | Where Allowed |
| --- | --- | --- | --- | --- |
| Enter | A contextual card/popover becomes available | FACT: `180ms` | FACT: `cubic-bezier(0.2, 0.8, 0.2, 1)` | Popovers and card entry; transform/opacity only by default (`styles.css`, `theme-system-design.md`). |
| Bloom | A bounded geometric acknowledgement radiates from a marker/card edge | FACT: `720ms` | FACT: `cubic-bezier(0.16, 1, 0.3, 1)` | `.bloom-shape`; suppress under reduced motion. |
| Expand | A user opens a long card, panel section, or Companion chat | FACT: `220-340ms` (card stack/body); `240-300ms` (InfoPanel/chat) | FACT: `cubic-bezier(0.2, 0.8, 0.2, 1)` | User-triggered containers; existing code also animates max-height/margin/padding, so no new uses without review. |
| Toss | An opt-in Companion emoji travels in from an edge and fades | FACT: `1180ms` | FACT: `cubic-bezier(0.16, 1, 0.3, 1)` | Companion emoji layer only; never default Lens content. |
| Settle | A transient signal returns to its quiet resting state | `120-240ms` | `ease-out` or existing enter curve | hover/focus and marker emphasis; no looping. |
| Handoff | Focus moves between a marker, card, and referenced passage | `150-300ms` | existing enter curve | coordinated opacity/transform only; preserve reading position. |

## Intensity Tiers

| Tier | Intended Context | Limits |
| --- | --- | --- |
| Quiet | FACT: `Quiet` reading mode; solo reading and default page state | FACT: theme-system example sets marker opacity `0.22`, bloom opacity `0.45`; no ambient loops, no Companion tosses, and no mode override. |
| Thinking | FACT: `Thinking` reading mode; focused reading with contextual cards available | FACT: cards and markers remain available; reading surface stays legible and motion remains event-triggered. `docs/ui-optics-lab.html` treats Thinking as the held baseline in its optics discussion. |
| Full | FACT: `Full` reading mode; user explicitly opts into the strongest social signal | FACT: theme-system example permits marker opacity `0.45` and bloom opacity `1`; still no host-content obstruction, default danmaku, or reduced-motion violation. |
| Companion burst | Explicit Companion opt-in, orthogonal to reading intensity | allow `Toss` and presence bloom only while Companion is active; never infer activation from a Lens. |

## Positive References

`tools/art-director/library/systems/linusbio/card.md` is a full-bleed scientific-editorial system, so only its transferable rules below apply to lumen's overlay context.

| Rule quoted from linusbio | Lumen translation |
| --- | --- |
| “Let one anchor hue bridge interface and media so transitions feel continuous.” | Keep the existing hue-194 bloom family (`theme.ts`) as the bridge between marker/card feedback, while adapting contrast to the host rather than painting the page. |
| “Separate spectacle from reading with a hard material change, while preserving alignment.” | Keep blooms/transient Companion effects distinct from opaque reading cards; align card edges and marker anchors without introducing hero bands. |
| “Keep motion on one curve and a short semantic duration ladder.” | Use the closed verbs above and existing `180/220-340/720/1180ms` ladder; escalate any new verb instead of inventing a one-off animation. |
| “Reserve translucency for controls; put reading content on opaque surfaces.” | Preserve opaque/light reading paper for Lens cards and reserve translucency for small controls or transient overlays; this agrees with the phase-1 reading adapter. |
| “Use hairlines and repeated rows to organize dense material before adding containers.” | Prefer the existing 1px rules, quote border, and compact metadata hierarchy inside cards before adding nested panels. |
| “Give secondary accents one job each.” | Keep teal/purple marker identity, amber/orange cluster or warning accents, and green live state semantically separate; do not add decorative accent colors. |

These linusbio rules do **not** transfer: full-bleed CGI/video heroes, pinned scrollytelling, 625px hero bands, 48px-inset editorial sheets, oversized 130px headlines, media payloads, and brand/CTA grids. They assume a page the product owns; lumen must preserve arbitrary host content and card-first overlay hierarchy.

## Anti-References

- Floating danmaku, scrolling comments, or any default text stream that competes with the host page.
- Attention-grabbing infinite loops, autoplay spectacle, or bloom used as ambient decoration rather than a bounded event.
- Gamified badges, karma, leaderboards, reputation meters, or notification-red escalation that changes social volume without user control.
- Visible AI-authored comments or “expert” explainers presented as public Lens content.
- Knowledge-graph canvases, Atlas-like node maps, or dashboard chrome in the current beta.
- Full-bleed media, pinned scroll scenes, giant hero type, and opaque takeover panels borrowed from marketing sites.
- High-radius glass stacks, nested cards, or translucent reading surfaces that reduce contrast on unknown backgrounds.

## Review Rubric Additions

- Verify the page remains the visual artifact at first glance; the overlay is discoverable but not dominant.
- Identify the reading mode and prove it was not changed implicitly by content importance, theme, or Companion presence.
- Cite every non-proposed timing, easing, radius, color, shadow, and generated count to its source file.
- Reject any motion verb outside this profile or require an explicit `PROPOSED:` decision and owner approval.
- Check reduced-motion output: no bloom/entry interpolation, no hidden content dependency on animation, and a usable static state.
- Test light, dark, image, and unknown hosts for readable card text and marker/bloom contrast; document unresolved image-background cases.
- Confirm motion is transform/opacity-only unless a layout-affecting transition is an existing, user-triggered exception.
- Check that cards, popovers, and references preserve anchoring and do not cover the passage being read without an explicit action.
- Check overlays at 480px and touch/no-hover conditions, including long-card scroll boundaries and visible actions.
- Reject linusbio-derived choices that import full-bleed media, pinned narrative, or marketing hierarchy into the overlay.
