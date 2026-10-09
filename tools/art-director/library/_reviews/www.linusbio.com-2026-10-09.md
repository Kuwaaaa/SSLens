# Batch Review: www.linusbio.com

Scope: 8 page captures and 13 distinct background videos (19 video files were downloaded; 6 are exact duplicates by name or bytes across pages). Nothing has been filed or moved. All paths below are relative to `library/_inbox/www.linusbio.com/`.

## 1. Proposed category list

Categories are the six decomposition dimensions from the playbook plus one boundary category. Names are generic so future sites fit.

| Category | Definition |
| --- | --- |
| color-and-light | References whose main value is palette, contrast, illumination, glow or colour-grading strategy (e.g. one-hue fields, accent isolation on neutral ground). |
| material | References whose main value is surface, depth, translucency, texture or edge treatment (glass, mesh, fabric, skin, render quality). |
| shape-and-geometry | References whose main value is silhouette, repetition, proportion or alignment of forms (grids of objects, mechanical forms, icon systems). |
| typography | References whose main value is typeface choice, scale, weight, rhythm or voice of text. |
| density-and-layout | References whose main value is whitespace, grouping, scanning order, information load or page template structure. |
| motion | References whose main value is temporal behaviour: trigger, animated properties, timing, easing, choreography, scroll coupling or particle/camera movement. |
| anti-references | Rejected or non-visual captures kept on record with the reason (harvest artifacts, patterns to avoid). |

Note: video items need a sub-facet that the playbook does not provide (see section 3 and friction F7). Suggested but not required: a `medium` tag (`video`, `page`, `still`) in index.md rather than a separate category.

## 2. Card mapping

Page cards

| Card | Category | Secondary tags | Summary |
| --- | --- | --- | --- |
| home/card.md | color-and-light | typography, material, density-and-layout, motion, video-backed-hero, monochrome-field | One-hue teal video hero with 130px Light headline, then white sheets on the same blue field; single easing curve. |
| platform/card.md | motion | scroll-pinning, video-crossfade, tabbed-stage-index, color-and-light | Pinned scrollytelling: 1000ms zoom-settle hero swaps and 500ms scroll-scrubbed video crossfades across six stages. |
| our-science/card.md | density-and-layout | typography, editorial-sheet, hero-band, ablation-footage | 625px hero band then a 48px-inset white sheet; label/body two-column rhythm and one accent phrase per headline. |
| publications/card.md | density-and-layout | typography, list-ledger, complementary-accent, hero-band | Dated six-row research ledger under an orange-sphere-on-blue hero. |
| pipeline/card.md | density-and-layout | typography, status-indicators, catalog-grid, photographic-hero | Eight numbered programs, each with a 4-step check tile and status line. |
| conditions/card.md | material | halftone-lattice, placeholder-states, density-and-layout, color-and-light | Dot-mesh terrain hero and 2x2 hairline cell grid with logo-mark empty states. |
| conditions-autism-spectrum-disorder/card.md | typography | long-form, light-theme-variant, pull-quote, color-and-light | Inverted near-white article theme; 56/40px Light headlines with one accent colour. |
| privacy-policy/card.md | anti-references | legal-document, skip | Redirect to a hosted PDF; nothing visual to decompose. Harvest artifact. |

Video cards (path relative to the page folder that holds the first copy)

| Card | Category | Secondary tags | Summary |
| --- | --- | --- | --- |
| home/raw/assets/404-bg-optimized-.../card.md | motion | particle-field, dof-bokeh, monochrome-blue, loop-candidate | Teal spheres gather into a ball (2-7s) and disperse (8-11s), 12.3s. |
| platform/raw/assets/mapping-section-.../card.md | motion | colour-variant, monochrome-orange, particle-field | Same choreography as 404-bg, regraded orange; proves per-section re-skinning by grade only. |
| platform/raw/assets/mapping-hero-.../card.md | motion | monochrome-orange, particle-field, dof-bokeh | Closer, denser orange sphere wall (4-7s hold), 12.3s. |
| home/raw/assets/hair-slicing-hero-.../card.md | material | macro-cgi, rack-focus, complementary-warm | Macro blade cutting a hair shaft on blurred orange ground, 15s. |
| platform/raw/assets/hair-slicing-section-.../card.md | shape-and-geometry | background-structure, macro-cgi | Same cut, background lattice in focus, 15s. |
| home/raw/assets/spectrometry-hero-.../card.md | motion | particle-stream, complementary-warm-cool, short-loop | Orange granule stream through a glass tube on blue, 3.5s. |
| home/raw/assets/spectrometry-section-.../card.md | motion | particle-stream, section-variant | Tighter crop of the same stream, 3.5s. |
| home/raw/assets/processing-selection-hero-.../card.md | shape-and-geometry | product-render, depth-of-field | Robotic arms with tweezers settle on a specimen, 7s. |
| platform/raw/assets/processing-selection-section-.../card.md | shape-and-geometry | structural-grid, section-variant | Wider view with truss frame behind the arms, 7s. |
| home/raw/assets/ablation-section-.../card.md | color-and-light | glow-bloom, particle-emission, accent-isolation | Pink-red laser beam and orange plume on desaturated grey, 20s. |
| platform/raw/assets/ablation-hero-.../card.md | color-and-light | glow-bloom, hero-variant | Hotter, wider bloom variant of the same scene, 20s. |
| platform/raw/assets/identification-hero-.../card.md | material | halftone-lattice, morphing-field, dof | Cream and slate-blue dot-lattice terrain, close, 11s. |
| conditions/raw/assets/identification-section-.../card.md | material | halftone-lattice, morphing-field, section-variant | Tilted aerial view of the same terrain on tan ground, 11s. |

## 3. Should videos be filed as their own library items?

Recommendation: yes, as separate items, linked to the parent page by a `source-page` field in index.md.

Reasons:
- The videos carry the highest transferable value in this batch (material, colour grade, particle choreography) and none of it is measurable from the page's `tokens.json`/`animations.json`. A page-level card can only mention them.
- Their primary dimension differs from the parent page (platform = motion, but ablation video = color-and-light, identification video = material). Filing them with the page would force one category on unrelated strengths.
- The same video appears on up to three pages (ablation-section on home and platform; hair-slicing, spectrometry, processing-selection on home and platform; identification-section on platform and conditions). Per-page filing would index duplicates.
- Counter-argument: hero/section pairs are crops or grades of one scene (ablation, hair-slicing, spectrometry, processing-selection, identification, mapping), and mapping-section equals 404-bg re-graded. File each pair as one library item with two variants unless a reviewer wants variants separately; the 13 cards are kept so the choice stays reversible.

## 4. Site-level read

- Palette: one dominant hue, accent #317ea6 (51 text uses on home, 81 on pipeline) over body #161616 and #ffffff; secondary colours are tightly assigned (green #31a648 only for check marks, orange #cf5e23 only as stage-ground gradient on platform). Videos are graded to those UI colours so overlays dissolve into them.
- Type: single family, SuisseIntl, weight 300 on 462 of ~530 text nodes (home) and 514 (pipeline); only 5-6 sizes with wide jumps (16 / 20 / 24-32 / 40-56 / 64 / 130px); hero 130px/156px with -1.3px tracking; labels 12-13px with +0.56px tracking. Emphasis is by accent colour on one phrase per headline, not by weight (weight 700 appears once).
- Material and light: glass is reserved for controls (blur 20px on pills, rgba(22,66,88,0.4); blur 80px with rgba(14,61,85,0.5) on nav dropdown; one shadow 0 36px 80px rgba(0,0,0,0.25)); content lives on opaque white 8px-radius sheets. Media (videos) are the only place with real depth, rendered CGI with shallow depth of field.
- Motion language: one easing, cubic-bezier(0.4, 0, 0.2, 1), nearly everywhere; durations form a small set 150 / 300 / 500 / 1000ms (platform: 28x 500ms, 12x 150ms, 6x 300ms, 6x 1000ms). Large moves are scroll-scrubbed video crossfades; small ones are hover colour/rotate transitions. No keyframe animation on the site itself (only cookie banner and swiper keyframes).
- Layout template: hero band (625px, title bottom-left at x=48) fades into the blue field, then a white sheet inset 48px; inside it a label column (x~161) and headline column (x~388); hairline separators (1px) instead of boxes; this template is shared by our-science, publications, pipeline and conditions.
- Density: very low information per screen (about 6 text blocks per 7,700px on our-science), except pipeline where repeated modules carry catalog density. Secondary text is rgba(23,23,23,0.6-0.7), so legibility is the cost of the airy look.
- Theme variance: the detail page inverts to near-white (#e4f1f7 tints, translucent white nav) while keeping the same type scale, which shows the system survives a theme flip.

## 5. Pipeline friction

F1. Duplicate videos are not de-duplicated. 19 video files were downloaded for 13 distinct clips; names differ by timestamp suffix (identification-section on conditions is `..._121846_ygln.mp4` while on platform it is `Identification-section-compressed.mp4`, same 3,067,589 bytes). Fix: hash file content (sha256) at harvest, store once in a shared `library/_inbox/<host>/_assets/<hash>/` and reference it from each page's assets.json.

F2. Frame sampling is uniform at 1 fps regardless of duration. 3.47s videos got 3 frames (the last 1.47s is unseen), and fast events (the 3.00s whip in processing-selection, droplets in hair-slicing) are under-sampled. `sceneScore` is always null so no scene-change frames were chosen. Fix: sample at max(1 fps, 12 frames per clip) with `ceil` rather than floor, include the final frame, and compute sceneScore (ffmpeg `select='gt(scene,0.2)'`).

F3. Contact sheets have a black left margin and unlabeled layout (first column appears shifted, e.g. 404-bg sheet) and only timestamps as labels. Fix: pad cells evenly, add frame index, overall duration and resolution in a header row.

F4. Several page captures are missing media assets even though the hero visibly plays video or shows a render: our-science (ablation video), publications (orange spheres), pipeline (photograph/video), conditions-ASD. `assets.json` is `saved: []` for these (188 bytes). Fix: report in assets.json `skipped` which requests were seen (mime, URL, reason: lazy, cached, same-as-other-page, canvas) and screenshot the `<video>` poster/currentTime.

F5. Library detection misses GSAP. `motion-libs.json` and `flags.gsap` say none, but the DOM has `pin-spacer` wrappers (ScrollTrigger signature) and platform runtime values show scroll-scrubbed opacities (0.3047/0.6953). Fix: detect by DOM class patterns (`pin-spacer`, `gsap-*`), `window.gsap`/`ScrollTrigger` globals, and by sampled runtime animation values.

F6. Full-page screenshots have blank regions for pinned/lazy sections (platform y~850-1050 of 8372 px; our-science video panel). The cards need to say "not observed". Fix: scroll through the page in steps before the full capture (or capture per-section viewport screenshots), and record scroll positions in meta.json.

F7. The playbook has no guidance for video items or for pairs/variants. Decomposition dimensions are written for pages (tokens.json, animations.json); video cards need fields like duration, loop point, camera move, grade. Fix: add a "Video card addendum" (required: timeline table with timestamps, palette values, loop assessment, hero/section variant link), and a `medium` tag.

F8. Animation data is noisy: `animations.json` contains cookie-banner (osano-*) transitions and Tailwind `transition: all` duplicates (hundreds of selectors with identical values), making cards hard to cite. Fix: collapse duplicates by (properties, duration, easing, delay) with counts, filter vendor widgets (osano, swiper), and flag which are hover-triggered (`group-hover`) vs scroll-driven.

F9. Trigger information is absent. CSSTransition entries do not say what triggered them (hover, scroll, load). The playbook table requires a Trigger column. Fix: record the triggering event for runtime animations (instrument pointer/scroll events, or tag by class `group-hover:`), at least heuristically.

F10. tokens.json counts DOM elements and includes computed values for hidden mobile/desktop duplicates (e.g. `hidden lg:flex` nodes), so frequency is not a measure of design emphasis, and no mapping from tokens to roles (headline vs body) exists. Fix: add role-keyed samples (h1/h2/body/nav/button: size, weight, line-height, tracking, colour) and exclude display:none nodes.

F11. Video colours cannot be cited from data. All video palette values in cards are visual estimates. Fix: have the tool extract dominant colours (k-means on frames, 5 swatches) into frames.json and note luminance per frame.

F12. Non-visual downloads (privacy-policy PDF) create a full page folder with an empty skeleton; the playbook has no skip rule. Fix: for `kind=download` generate a pre-filled minimal card and mark `skip: true` in meta.json; or mention a skip/anti-reference rule in the playbook section 5.

F13. The card format forces "Candidate Mappings: fill only when applying..." and "Anti-Reference Notes" on every card; for the first pass these are always boilerplate. Fix: allow an explicit `Not mapped` / `Not an anti-reference` default in the skeleton so analysts only change what matters.

F14. Playbook category rule is ambiguous when a card has two strong dimensions (e.g. hero video that is both colour and motion). "Primary" is unspecified for composite pages. Fix: add a tiebreaker: file by the dimension that would be lost if the reference were replaced with a generic equivalent, and require a one-sentence justification in the card.
