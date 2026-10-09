---
title: linusbio system
id: linusbio
kind: system
source: https://www.linusbio.com
captured: 2026-10-09
summary: "A restrained scientific-editorial system binds blue-graded CGI, ultra-light type, white reading sheets, and a compact shared motion grammar."
media:
  - path: ../../color-and-light/linusbio-home/raw/screens/1440x900-full.png
    kind: full-page
    caption: Desktop full-page capture used to derive the scroll narrative
  - path: ../../color-and-light/linusbio-home/raw/screens/390x844-full.png
    kind: full-page
    caption: Mobile full-page capture used to verify narrative order
  - path: ../../color-and-light/linusbio-home/raw/screens/1440x900-viewport.png
    kind: screenshot
    caption: Desktop opening viewport
  - path: ../../color-and-light/linusbio-home/raw/screens/390x844-viewport.png
    kind: screenshot
    caption: Mobile opening viewport
related:
  - linusbio-home
  - linusbio-platform
  - linusbio-our-science
  - linusbio-publications
  - linusbio-pipeline
  - linusbio-conditions
  - linusbio-conditions-autism-spectrum-disorder
  - linusbio-404-bg
  - linusbio-mapping
  - linusbio-hair-slicing
  - linusbio-spectrometry
  - linusbio-processing-selection
  - linusbio-ablation
  - linusbio-identification
---
# linusbio system

## Summary

A restrained scientific-editorial system binds blue-graded CGI, ultra-light type, white reading sheets, and a compact shared motion grammar.

## Sources

- [linusbio-home](../../color-and-light/linusbio-home/card.md) - https://www.linusbio.com/ (2026-10-09)
- [linusbio-platform](../../motion/linusbio-platform/card.md) - https://www.linusbio.com/platform (2026-10-09)
- [linusbio-our-science](../../density-and-layout/linusbio-our-science/card.md) - https://www.linusbio.com/our-science (2026-10-09)
- [linusbio-publications](../../density-and-layout/linusbio-publications/card.md) - https://www.linusbio.com/publications (2026-10-09)
- [linusbio-pipeline](../../density-and-layout/linusbio-pipeline/card.md) - https://www.linusbio.com/pipeline (2026-10-09)
- [linusbio-conditions](../../material/linusbio-conditions/card.md) - https://www.linusbio.com/conditions (2026-10-09)
- [linusbio-conditions-autism-spectrum-disorder](../../typography/linusbio-conditions-autism-spectrum-disorder/card.md) - https://www.linusbio.com/conditions/autism-spectrum-disorder (2026-10-09)

## Transferable Rules

| Rule | Evidence | Strength (strong/weak) |
| --- | --- | --- |
| Let one anchor hue bridge interface and media so transitions feel continuous. | UI accent `#317ea6`; home opening pixels `#327da5` (24.10%); [linusbio-404-bg](../../motion/linusbio-404-bg/card.md) video midtone `#2e749a` (25.36%); five CSS edge gradients end at `#317ea6`. | strong |
| Separate spectacle from reading with a hard material change, while preserving alignment. | Our Science, Publications, Pipeline, and Conditions use a `625px` hero followed by an opaque white sheet inset `48px`, with `8px` corners; the title and sheet share the same left inset. | strong |
| Build hierarchy with scale and one accent phrase, not weight changes. | Home uses SuisseIntl weight `300` on 462 text nodes, sizes `16 / 56 / 130px`, and weight `700` once; ASD uses `40-56px` Light headings and `#317ea6` phrase emphasis with no bold. | strong |
| Keep motion on one curve and a short semantic duration ladder. | `cubic-bezier(0.4, 0, 0.2, 1)` governs the site; Platform records `12x 150ms` state changes, `6x 300ms` controls, `28x 500ms` crossfades, and `6x 1000ms` hero swaps. | strong |
| Couple a spatial index to scroll-driven media so state remains legible. | Platform's six-label rail changes active colour in `150/300ms` while neighbouring full-screen videos crossfade over `500ms`; captured pairs reach opacity `0.3047/0.6953` and `0.0222/0.9737`. | strong |
| Reserve translucency for controls; put reading content on opaque surfaces. | Pills use `rgba(22,66,88,0.4)` plus `blur(20px)`; the nav dropdown uses `rgba(14,61,85,0.5)`, `blur(80px)`, and `0 36px 80px rgba(0,0,0,0.25)`; content sheets remain opaque white. | strong |
| Reuse a motion scene through crop or grade before inventing another behavior. | [linusbio-404-bg](../../motion/linusbio-404-bg/card.md) and [linusbio-mapping](../../motion/linusbio-mapping/card.md) share the same `12.27s` choreography: cluster at `2s`, hold `5-7s`, exit at `8s`; only blue (`#2e749a`) becomes orange (`#c45d2a`). Hero/section pairs also retain `3.47s`, `7s`, `11s`, `15s`, or `20s` scene durations. | strong |
| Use hairlines and repeated rows to organize dense material before adding containers. | Publications has six ledger rows and Pipeline eight program rows separated by `1px` rules; Conditions uses a `2x2` hairline grid. Across Home, `0px` radius appears 451 times versus 15 uses of the `8px` card radius. | strong |
| Give secondary accents one job each. | Pipeline reserves green `#31a648` for 12 check marks; Platform uses orange `#cf5e23` nine times for stage grounds; [linusbio-ablation](../../color-and-light/linusbio-ablation/card.md) isolates a pink-red beam against grey-brown frames (`#897971`, `#30231c`). | strong |

## Relationships

| From | To | Type | Evidence |
| --- | --- | --- | --- |
| Home UI accent | Home particle hero | echo | Token `#317ea6` and opening-frame `#327da5` differ only slightly; the 404 video continues the family with `#2e749a`, while the bottom overlay resolves exactly to `#317ea6`. |
| [linusbio-404-bg](../../motion/linusbio-404-bg/card.md) | [linusbio-mapping](../../motion/linusbio-mapping/card.md) section variant | contrast | Identical cluster timing at `2s`, `5-7s`, and `8s` is regraded from blue `#2e749a` to orange `#c45d2a`, changing stage identity without changing motion. |
| Video hero band | White editorial sheet | handoff | Our Science, Publications, Pipeline, and Conditions end the hero at `625px`; the media fades to `#317ea6`, then the `48px`-inset white sheet takes over reading. |
| Our Science page template | Publications, Pipeline, and Conditions templates | echo | All repeat bottom-left hero title, `48px` sheet inset, `8px` radius, left label column, wide content column, and `1px` dividers. |
| Platform stage label | Corresponding stage video | handoff | Six labels name Hair Processing through Identification; the active label/tick changes in `150/300ms` as its video becomes the dominant layer. |
| Platform outgoing video | Platform incoming video | sync | Both layers share a `500ms` `cubic-bezier(0.4, 0, 0.2, 1)` crossfade; measured complementary opacity pairs include `0.3047/0.6953`. |
| Weight-300 headline | `#317ea6` phrase | hierarchy | Home has 462 weight-300 nodes and only one weight-700 node; Our Science and ASD instead colour one phrase blue inside `56px` Light headlines. |
| Pipeline blue link/state colour | Pipeline green completion marks | contrast | `#317ea6` appears 81 times across links and interface; `#31a648` appears 12 times and is confined to completed checklist cells. |
| Conditions identification hero | Conditions grid placeholders | echo | The `11.03s` cream/slate dot-lattice terrain is followed by tiles that reuse the dotted LinusBio mark, carrying particle geometry from atmosphere into empty-state UI. |
| Conditions listing | ASD detail page | contrast | The listing uses a blue video band and white sheet; the detail page flips to a near-white field (`#fbfcfc` 49.37%, `#f1f6f9` 24.46%) while preserving `#161616`, `#317ea6`, Light type, and the two-column rhythm. |

<details>
<summary>Candidate hints (reviewed)</summary>

Retained the `#327da5` to `#317ea6` echo; dropped duplicate pairs and all near-white/alpha matches because repeated token proximity within one page does not establish an element relationship.

</details>

## Scroll Narrative

The 13 viewport-height captures are sampled at `scrollY` 0-10305. `animations.json` records no scroll-triggered runtime; its six runtime entries are hover-only: `600ms`, `472.519ms`, or `300ms` on `cubic-bezier(0.4, 0, 0.2, 1)`, plus one `300ms` menu fade on `cubic-bezier(0, 0, 0.2, 1)`. Motion cells therefore report no animation started by that scroll step.

| Step | Screenshot | Focal element | Motion state | Information beat | Pacing |
| --- | --- | --- | --- | --- | --- |
| 0 (`scrollY 0`) | [0000](../../color-and-light/linusbio-home/raw/scroll-steps/0000.png) | Hero video: teal particle/sphere field; The Next Revolution in Precision Medicine and intro copy | None started by this step; runtime triggers are hover-only (`600ms`, `cubic-bezier(0.4, 0, 0.2, 1)` for logo hover) | State the precision-medicine promise | Opening hold; one full viewport |
| 1 (`scrollY 900`) | [0001](../../color-and-light/linusbio-home/raw/scroll-steps/0001.png) | White technology sheet; Temporal exposomics sequencing and orange hair/mapping video | None; no scroll trigger in `animations.json` (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Introduce temporal sequencing and mapping human physiology over time | Deliberate handoff from hero to explanation |
| 2 (`scrollY 1800`) | [0002](../../color-and-light/linusbio-home/raw/scroll-steps/0002.png) | Mapping copy with laser-on-hair video; Proprietary technology and AI-powered health insights rows | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Move from mapping into robotics, laser, and AI capabilities | Dense continuation; stacked process beat |
| 3 (`scrollY 2700`) | [0003](../../color-and-light/linusbio-home/raw/scroll-steps/0003.png) | Proprietary technology expanded beside blue molecular/hair media; mapping and AI rows recede | None; no scroll trigger recorded (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Detail mass spectrometry, biomolecule release, and analysis | Focused explanatory dwell |
| 4 (`scrollY 3600`) | [0004](../../color-and-light/linusbio-home/raw/scroll-steps/0004.png) | Our Science and ClearStrand-ASD cards with paired editorial images | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Split the proof into platform science and available diagnostic aid | Short two-card reset |
| 5 (`scrollY 4500`) | [0005](../../color-and-light/linusbio-home/raw/scroll-steps/0005.png) | Full-bleed robotic tweezer/hair video with It all begins with a single strand of hair | None; no scroll trigger recorded (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Reduce the abstract platform to a tangible specimen | Cinematic interlude; one viewport |
| 6 (`scrollY 5400`) | [0006](../../color-and-light/linusbio-home/raw/scroll-steps/0006.png) | Pipeline sheet: Our pipeline& headline, Featured projects, ClearStrand-ASD checklist | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Translate capability into named programs and milestones | Re-entry into dense reading |
| 7 (`scrollY 6300`) | [0007](../../color-and-light/linusbio-home/raw/scroll-steps/0007.png) | Lower pipeline rows with repeated status checklists; quote video begins below | None; no scroll trigger in runtime data (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Complete the development-status scan before the testimonial | Longest information tail; measured |
| 8 (`scrollY 7200`) | [0008](../../color-and-light/linusbio-home/raw/scroll-steps/0008.png) | Dark translucent quote panel over blue hair/molecular video; Meet the team | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0, 0, 0.2, 1)` for menu fade) | Add founder voice and human validation | Brief emotional release |
| 9 (`scrollY 8100`) | [0009](../../color-and-light/linusbio-home/raw/scroll-steps/0009.png) | Partnerships sheet: Collaborate in leading the future of healthcare and dotted-wave image | None; no scroll trigger recorded (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Turn credibility into an explicit partnership invitation | Spacious scan; CTA-led |
| 10 (`scrollY 9000`) | [0010](../../color-and-light/linusbio-home/raw/scroll-steps/0010.png) | News section with three dated article cards and thumbnails | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Bring the system into current launches, studies, and updates | Quick recency scan |
| 11 (`scrollY 9900`) | [0011](../../color-and-light/linusbio-home/raw/scroll-steps/0011.png) | Blue footer field: Transforming the way complex health conditions are diagnosed and treated, contact and sitemap | None; no scroll trigger in `animations.json` (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Restate mission and expose contact exits | Slow closing field |
| 12 (`scrollY 10305`) | [0012](../../color-and-light/linusbio-home/raw/scroll-steps/0012.png) | Footer lower fold with Legal alongside contact and sitemap columns | None; no step-started animation (hover-only `300ms`, `cubic-bezier(0.4, 0, 0.2, 1)`) | Finish navigation and legal handoff | Terminal viewport; low urgency |

## Interactions

| Element | Feedback | Motion | Notes |
| --- | --- | --- | --- |
| Navigation dropdown | Reveals a dark translucent menu and changes row fill | `300ms`; `cubic-bezier(0, 0, 0.2, 1)` fade, with `300ms` row transitions | Desktop-oriented; dropdown uses `blur(80px)` |
| Pill and text links | Colour/fill response plus circular arrow affordance | Common `150/300ms` transitions on the shared curve | Glass pills are controls, not content containers |
| Arrow glyph | Spins on hover | `600ms`, `-360deg`, `cubic-bezier(0.4, 0, 0.2, 1)` | A signature flourish; longer than routine feedback |
| Platform stage rail | Active label brightens/raises and tick advances | Label/background `150/300ms`; video crossfade `500ms` | Hidden below the `lg` breakpoint |
| Platform scroll scene | Incoming and outgoing full-screen videos exchange dominance | Scroll-scrubbed opacity; hero swap also scales `1.5 -> 1` over `1000ms` | `pin-spacer` DOM indicates ScrollTrigger despite detector miss |
| Condition hero video | Pause button exposes playback control | Playback state change; transition timing not captured | Clearer control treatment than the decorative Home hero |

## What Not To Take

- Do not copy weight `300` body text at `16px` with `rgba(23,23,23,0.6-0.7)` for long reading; the ASD page stretches this low-contrast treatment across roughly `8,250px`.
- Do not copy pinned scrollytelling without a mobile equivalent: Platform hides the six-stage rail below `lg`, and its static full-page capture contains blank pinned/lazy regions.
- Do not copy the media payload: Platform alone files 12 videos at about `65 MB`; the `3.47s` Spectrometry hero is `6.15 MB` (about `14 Mbps`).
- Do not turn decorative particles, shallow focus, or isolated glow into data semantics; several clips contain unreadable/empty frames, including Hair Slicing around `6-8s`.
- Do not repeat generic three-card CTA blocks or brand-mark placeholders merely to fill a grid; three of four Conditions cells read as unfinished.
- Exclude third-party Osano/Swiper keyframes from the system vocabulary; they are capture noise, not authored motion.
- Treat unrendered white gaps and unsaved hero assets as unknown evidence, not as intentional whitespace.

## Element Items

- [linusbio-home](../../color-and-light/linusbio-home/card.md): Full-bleed teal-blue particle video under a `130px` Light headline, then white sheets on the same blue field.
- [linusbio-platform](../../motion/linusbio-platform/card.md): Six-stage pinned process with indexed, scroll-scrubbed video crossfades.
- [linusbio-our-science](../../density-and-layout/linusbio-our-science/card.md): `625px` video hero and a `48px`-inset editorial sheet with sparse citations.
- [linusbio-publications](../../density-and-layout/linusbio-publications/card.md): Orange spheres over blue followed by a six-row research ledger.
- [linusbio-pipeline](../../density-and-layout/linusbio-pipeline/card.md): Lab hero and eight-program catalog with four-step checklist tiles.
- [linusbio-conditions](../../material/linusbio-conditions/card.md): Dot-mesh terrain hero and a `2x2` hairline condition grid.
- [linusbio-conditions-autism-spectrum-disorder](../../typography/linusbio-conditions-autism-spectrum-disorder/card.md): Near-white long-form theme with Light headlines and one slate pull quote.
- [linusbio-404-bg](../../motion/linusbio-404-bg/card.md): Teal sphere cloud that gathers at `2-7s` and disperses at `8-11s`.
- [linusbio-mapping](../../motion/linusbio-mapping/card.md): Orange reuse of the sphere-cloud choreography plus a closer hero crop.
- [linusbio-hair-slicing](../../material/linusbio-hair-slicing/card.md): `15s` macro blade-and-hair scene with rack focus and structural variant.
- [linusbio-spectrometry](../../motion/linusbio-spectrometry/card.md): `3.47s` orange granule stream through glass on blue.
- [linusbio-processing-selection](../../shape-and-geometry/linusbio-processing-selection/card.md): `7s` robotic-tweezer action in hero and wider truss views.
- [linusbio-ablation](../../color-and-light/linusbio-ablation/card.md): `20s` isolated laser/plume bloom against a muted ground.
- [linusbio-identification](../../material/linusbio-identification/card.md): `11s` cream/slate dot-lattice terrain in close and aerial variants.

