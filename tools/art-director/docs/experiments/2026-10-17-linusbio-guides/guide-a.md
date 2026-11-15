---
title: LinusBio Website Art Guide
lang: en
language: en
reference_date: 2026-10-17
---

# LinusBio Website Art Guide

## Brief and agent opinion

This guide reconstructs LinusBio's website art direction for full-bleed pages, editorial content, navigation, and process storytelling. It describes the source website, without mapping it to another product. Evidence comes from archived captures, categorized cards, measured JSON, and locally inspected media. No new crawl, prototype, or implementation was performed.

**Agent opinion:** adopt-with-limits as a website reference; confidence is medium overall, higher for measured static styles and lower for untested interaction behavior. The governing impression is spacious scientific editorial design: immersive microscopy-like imagery introduces a subject, then an opaque reading surface organizes it. The [system card][SYS] provides context; primary capture files take precedence when aggregate counts disagree.

`FACT` identifies recorded values or explicitly described visual observations. `PROPOSED:` identifies implementation choices requiring owner approval, rather than discovered website behavior. Rule strength is `strong` only when supported by measurement across distinct website contexts; `local` applies to one context; `weak` marks unmeasured or partly contradicted interpretation. All generalization beyond this single website remains `local`.

## Color and light

**Rule - strong within LinusBio:** continuous atmosphere -> match interface blue to the media's tonal field and fade media edges into it -> Home and Platform both record `#317ea6`, gradient overlays, and white foreground text ([Home tokens][HT], [Platform tokens][PT]). The inspected desktop Home image shows soft blue spheres behind oversized white lettering; the mobile crop preserves the same tonal relationship ([desktop figure][HD], [mobile figure][HM]). Depth comes primarily from luminance, occlusion, and focus variation.

| Value | Role / semantics | Allowed location | Source |
| --- | --- | --- | --- |
| FACT `#317ea6` | Anchor blue, links, emphasized phrases | Page field, gradients, editorial emphasis | [HT], [PT] |
| FACT `#ffffff`; `#161616` | Reading surface and primary ink; inverted hero text | Sheets, article text, navigation variants | [HT], [ASDT] |
| FACT `#ecf4f7`; `#e4f1f7` | Pale supporting grounds | Home tiles; ASD article regions respectively | [HT], [ASDT] |
| FACT `rgba(23,23,23,0.6)` | Secondary ink | Metadata and body passages | [HT], [ASDT] |
| FACT `#31a648` | Positive milestone checks | Pipeline checklist marks | [PIPE] |
| FACT `#cf5e23` | Warm process accent | Platform stage grounds / gradients | [PT], [PLAT] |

**Computed contrast:** using sRGB relative luminance and alpha compositing over the named flat background, `#161616`/white is **18.10:1**; blue/white, and white/blue, approximately **4.50:1**; secondary ink/white **4.69:1**; ink/`#ecf4f7` **16.24:1**; blue/`#ecf4f7` **4.04:1**; 60%-white text over flat blue **2.65:1**. These are calculations from [HT] values, not sampled moving-video contrast. Brand blue is close to the usual 4.5:1 normal-text threshold on white and below it on the tint; translucent hero copy needs particular scrutiny. Weight 300 further warrants visual legibility checks, although weight does not change this calculation.

**Rule - local:** warmth punctuates rather than replaces the blue identity -> use peach/orange spheres against the blue field -> the inspected [Publications full-page figure][PF] shows this complementary relationship. Do not promote every sphere highlight into an interface token.

## Material and imagery

**Rule - strong within LinusBio:** separate immersion from reading -> place opaque sheets over the media field, while reserving blur for controls -> [Home][HOME], [Our Science][SCI], and [ASD][ASD] document this distinction. The Publications image confirms a crisp white sheet against a blue surround. Large reading regions should not inherit the translucent navigation treatment.

| Value | Role / semantics | Allowed location | Source |
| --- | --- | --- | --- |
| FACT `rgba(22,66,88,0.4)` + `blur(20px)` | Recessive glass control | Hero CTA pills | [HT], [HOME] |
| FACT `rgba(14,61,85,0.5)` + `blur(80px)` | Floating menu material | Dark navigation dropdown | [HT], [HOME] |
| FACT `0 36px 80px rgba(0,0,0,0.25)` | Dropdown separation | Floating menu only | [HT] |
| FACT opaque white | Stable reading plane | Editorial sheets and ledger | [SCI], [PF] |

**Rule - local:** tactile scientific imagery -> combine rounded particles, reflective strands, and shallow focus rather than literal interface decoration -> the inspected [Platform opening][PV] shows metallic curves, bead-like structures, and blurred foreground depth. The [Mapping contact sheet][MC] shows orange particles gathering and dispersing. Conditions' cream/slate dotted terrain is documented in its [material card][COND]; that description was not independently checked against a Conditions screenshot here. No live shader implementation is established: detector negatives do not prove rendering technology is absent.

## Geometry and components

**Rule - strong within LinusBio:** restrained framing -> keep structural divisions square and thin, rounding selected surfaces and controls -> Home records `0px`, `8px`, and `9999px` radii, while Pipeline and Conditions repeat rounded tiles and hairline divisions ([HT], [PIPE], [COND]).

| Value | Role / semantics | Allowed location | Source |
| --- | --- | --- | --- |
| FACT `0px` | Structural neutrality | Rows and ordinary wrappers | [HT] |
| FACT `8px` | Soft surface edge | Sheets and media/content tiles | [HT], [SCI] |
| FACT `9999px` | Pill silhouette | CTA and navigation controls | [HT] |
| FACT `1px` | Quiet separation | Publication rows, Conditions cells, stage rail | [PUB], [COND], [PLAT] |

Preserve the pill's label-plus-circular-arrow composition, visible in both Home captures. The light ASD variant changes to an outlined white pill with a blue arrow disc ([ASD opening][AV]). Other recorded radii, including `84px` and `10px`, exist in [HT] but lack sufficiently clear component ownership to become universal defaults.

The component family extends beyond cards: a navigation dropdown, stage index, publication ledger, numbered program rows with checklist tiles, condition grid, article sections, and closing CTA/footer. Each solves a different information problem ([PUB], [PIPE], [COND], [ASD], [PLAT]).

## Typography

**Rule - strong within LinusBio:** quiet authority -> create hierarchy through scale, whitespace, and a blue phrase rather than frequent bolding -> Home and ASD both overwhelmingly record weight `300` ([HT], [ASDT]). Font family is `SuisseIntl, Arial, Helvetica, sans-serif`; archived font presence does not establish permission for reuse.

| Value | Role / semantics | Allowed location | Source |
| --- | --- | --- | --- |
| FACT `130px / 156px`, `300`, `-1.3px` tracking | Largest display | Desktop Home headline | [HT], [HOME] |
| FACT `56px / 67.2px` | Responsive display | Mobile Home hero | [HOME], [HM] |
| FACT `64px`; `56px`; `40px` | Major / editorial headings | Platform headline; section and article headings | [PT], [ASDT] |
| FACT `32px` | Repeated entry title | Publication and Pipeline rows | [PUB], [PIPE] |
| FACT `16px / 24px` | Reading copy | General body | [HOME], [SCI] |
| FACT `12-14px`; tracking `0.56px` on selected labels | Metadata / labels | Captured label treatments, not all small text | [HT], [SCI], [PUB] |

These are contextual measurements, not permission to interpolate an invented site-wide ladder. Keep display line breaks intentional: the inspected mobile headline wraps into four lines and leaves a substantial gap before body copy. Avoid transferring the lightest, translucent body treatment without a reading test.

## Density and layout

**Rule - strong within LinusBio:** generous pacing with repeatable alignment -> share outer edges between hero titles and inset sheets, then use label/content columns -> Our Science, Pipeline, and Publications document the pattern ([SCI], [PIPE], [PUB]).

| Value | Role / semantics | Allowed location | Source |
| --- | --- | --- | --- |
| FACT `48px` | Desktop horizontal inset | Standard hero title / sheet edges | [SCI] |
| FACT `625px` | Standard hero-band height | Our Science and documented related templates | [SCI], [PIPE] |
| FACT approximately `x=161` / `x=388` | Label / headline origins | Our Science internal split | [SCI] |
| FACT sticky `top:140px` | Reading/media relationship | Home first-sheet right column | [HOME] |

No measured general spacing ladder is available. The Home mobile image visually supports approximately 16px text gutters; this is an image estimate, not a recovered CSS token. A full-height Home opening and ASD's shorter pale introduction demonstrate that `625px` is not universal ([HD], [AV]).

The publication ledger organizes six entries with dates, imagery, metadata, titles, abstracts, and links; Pipeline organizes eight program rows; Conditions uses a 2x2 divided grid ([PUB], [PIPE], [COND]). Preserve these semantic differences instead of applying identical cards everywhere. Large blank areas in captured science/process pages may be unloaded or pinned content, not intended whitespace.

## Motion vocabulary

**Rule - strong within LinusBio:** coherent tempo -> share `cubic-bezier(0.4,0,0.2,1)` across control and media transitions -> [Home animations][HA] and [Platform animations][PA]. The menu fade additionally uses `cubic-bezier(0,0,0.2,1)`; "one easing everywhere" would overstate the evidence.

| Value / trigger | Role and location / evidence | Interruptible / reversible | Frequency | Reduced-motion substitute |
| --- | --- | --- | --- | --- |
| FACT `150ms / 300ms`, stage changes | Label/ground feedback, Platform [PA] | Not behaviorally verified | Per stage change | PROPOSED: immediate active-state update |
| FACT `300ms`, hover; chevron `180deg` | Navigation expansion [HA] | Return transitions recorded; full interruption policy unknown | Per hover encounter | PROPOSED: instant reveal and static indicator |
| FACT `600ms`, hover; arrow `-360deg` | Navigation flourish [HA] | Partial-angle return recorded | Per hover encounter | PROPOSED: retain arrow without rotation |
| FACT `500ms`, scroll-triggered opacity | Pinned stage video blend [PA] | Mid-transition values exist; reverse scrolling unverified | Per stage boundary | PROPOSED: static labeled stage images |
| FACT `1000ms`, opacity and scale `1.5 -> 1` | Platform hero swap [PLAT], [PA] | Unknown | Per hero swap; cadence unmeasured | PROPOSED: static selected scene |
| FACT `12.27s` sampled scene | Mapping particle choreography [MAP], [MC] | Playback control behavior untested | Loop schedule unverified | PROPOSED: representative poster |

Scroll-triggered CSS transitions do not by themselves establish continuous scroll scrubbing. One-second Mapping samples support build/hold/exit phases, not frame-accurate timing. Visible Pause controls in [HM] and [PV] establish affordances, not successful playback tests. Actual reduced-motion handling was not captured.

## Interaction states and review criteria

**Rule - local:** quiet feedback -> reveal a blurred dropdown and animate its indicator without restructuring the page -> [Home interactions][HI] records hover-driven appeared/disappeared elements. This dataset predominantly probes Conditions navigation; it does not validate every component.

Hover is measured; active-stage differentiation is visible in [PV]. Focus, pressed, disabled, loading, error, and feedback latency lack representative measurements. Conditions' "Coming soon" cells are documented unavailable-content placeholders ([COND]), not proof of disabled-button semantics. **PROPOSED:** specify visible keyboard focus, explicit unavailable labels, and stable loading/error content before implementation approval; exact styling remains undecided.

Aesthetic review remains pending: blur hierarchy ([HD]), first fixation after three seconds ([PV]), grayscale hierarchy ([AV]), element removal ([PF]), and anti-reference comparison ([HD]) each require a controlled test. Existing figures are test inputs, not completed test results; no independent anti-reference was supplied.

## Evidence coverage and limitations

Representative coverage includes Home desktop/mobile, Publications full page, Platform opening, ASD opening, Mapping's contact sheet, and categorized science/pipeline/conditions cards. Only those six images were visually inspected. Capture versions differ: categorized Home counts do not exactly match inbox tokens, so this guide avoids pooling them. Contact capture metadata reports `blocked: true` ([CONTACT]); no contact-form states are inferred. Responsive breakpoints, continuous animation behavior, complete accessibility, performance, and missing rendered sections remain unresolved. No prototype or subjective human test was conducted.

Figures are local cache artifacts. For archival reconstruction only, from `tools/art-director`, page figures correspond to `bun run ad capture <original-page-url>` with the recorded viewports (1440x900 and 390x844); this was not run. Mapping's sheet can be regenerated without crawling using `bun run ad video library/motion/linusbio-mapping/variants/hero.mp4`; that command creates an inbox derivative rather than overwriting the filed sheet. No reconstruction was performed during this task.

## Human Review

- Reviewer:
- Date:
- Decision:
- Notes:

[SYS]: ../../../library/systems/linusbio/card.md
[HOME]: ../../../library/color-and-light/linusbio-home/card.md
[HT]: ../../../library/_inbox/www.linusbio.com/linusbio-home/tokens.json
[PT]: ../../../library/_inbox/www.linusbio.com/linusbio-platform/tokens.json
[ASDT]: ../../../library/_inbox/www.linusbio.com/linusbio-conditions-autism-spectrum-disorder/tokens.json
[HA]: ../../../library/_inbox/www.linusbio.com/linusbio-home/animations.json
[PA]: ../../../library/_inbox/www.linusbio.com/linusbio-platform/animations.json
[HI]: ../../../library/_inbox/www.linusbio.com/linusbio-home/interactions.json
[SCI]: ../../../library/density-and-layout/linusbio-our-science/card.md
[PUB]: ../../../library/density-and-layout/linusbio-publications/card.md
[PIPE]: ../../../library/density-and-layout/linusbio-pipeline/card.md
[COND]: ../../../library/material/linusbio-conditions/card.md
[ASD]: ../../../library/typography/linusbio-conditions-autism-spectrum-disorder/card.md
[PLAT]: ../../../library/motion/linusbio-platform/card.md
[MAP]: ../../../library/motion/linusbio-mapping/variants/hero/card.md
[HD]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/screens/1440x900-viewport.png
[HM]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/screens/390x844-viewport.png
[PF]: ../../../library/_inbox/www.linusbio.com/linusbio-publications/raw/screens/1440x900-full.png
[PV]: ../../../library/_inbox/www.linusbio.com/linusbio-platform/raw/screens/1440x900-viewport.png
[AV]: ../../../library/_inbox/www.linusbio.com/linusbio-conditions-autism-spectrum-disorder/raw/screens/1440x900-viewport.png
[MC]: ../../../library/motion/linusbio-mapping/variants/hero/contact-sheet.png
[CONTACT]: ../../../library/_inbox/www.linusbio.com/linusbio-contact/meta.json
