---
title: LinusBio Website Art Guide
language: en
source: Existing local LinusBio captures
analysis_date: 2026-10-17
---

# LinusBio Website Art Guide

## Scope and evidence language

This guide describes LinusBio's website, without adapting it to another product. **OBSERVED** identifies raw measurements, archived markup, or directly inspected images; **INFERRED** identifies interpretation; **PROPOSED** identifies an implementation recommendation without established source behavior. Strength is **strong** for measured support in at least two distinct site contexts, **local** for one context, and **weak** for incomplete or conflicting support. Nothing here establishes a cross-site design law or human approval.

The directly inspected images are the [home desktop viewport][HD], [home mobile viewport][HM], [home desktop full page][HF], and [Publications desktop viewport][PD]. Raw captures and earlier analyst cards are distinguished below. The [home metadata][META] dates that capture to October 10, 2026; the [system card][SYS] summarizes an earlier October 9 collection. Differences between them remain evidence differences, not silently merged defaults.

## Overall composition

**INFERRED — strong within these contexts.** The defining relationship is cinematic scientific imagery surrounding calm editorial reading surfaces. Home starts with an expansive blue sphere scene and oversized white lettering, then introduces white sheets containing explanations, process imagery, pipeline information, partnerships, and news. Publications pairs warm spheres with the same blue environment and a white research sheet. The effect is continuity with a clear change of reading material, rather than a collection of isolated floating cards. Mechanism: a persistent colored ground, full-width media, and inset opaque sections. Evidence: [HD], [HF], [PD], with measured color support in [home tokens][T] and [Publications tokens][PT].

This does not imply every section needs imagery or every component needs rounding. The dense publication ledger described by the [earlier Publications analysis][PC] is a counterexample to treating the whole site as a card grid.

## Color and light

| Observed value | Role and allowed location | Evidence and strength |
| --- | --- | --- |
| `#317ea6` | Blue interface accent and surrounding page field; accent phrases on white | [T], [PT], [HD], [PD]; strong |
| `#ffffff` | Opaque reading sheets and reversed hero/navigation lettering | [T], [PT], [HD], [PD]; strong |
| `#161616` | Dark reading text on light surfaces | [T], [PT], [PD]; strong |
| `rgba(23,23,23,0.6)` | Secondary text candidate on opaque white, not a universal body default | [T], [PT], role attribution partly from [PC]; local |
| `rgba(255,255,255,0.6)` | Home hero supporting copy over video | `.body-m.text-white/60` in [archived home][HTML], [HD], [HM]; local |
| `#cf5e23`, `#31a648` | Stage grounds and pipeline checks respectively; scoped accent candidates | Earlier [Platform][PL] and [system][SYS] analyses; weak until role measurements are independently checked |

**OBSERVED — local calculation.** Using sRGB relative luminance on the recorded solid colors gives `#161616` on white **18.10:1**, blue on white and white on blue **4.50:1** rounded. Secondary black at 60% over white composites to approximately `#747474`, giving **4.67:1**. These are calculated pairs, not measured contrast against moving imagery. For the home hero's white/60 copy, compositing over a hypothetical flat `#317ea6` gives approximately **2.65:1**; actual frame contrast is unknown. Source inputs: [T], [HTML]. Do not turn that flat-field estimate into a video-wide accessibility claim.

**INFERRED — strong.** Blue grades link interface and media, while blurred highlights make the imagery feel illuminated from within. Publications' orange and pearl spheres are an important exception to a monochrome-only rule: warm imagery remains compatible with the blue ground [HD], [PD]. Preserve this relationship when reconstructing the site; exact lighting rigs, shader parameters, and filmic grading settings are unknown.

## Materials and elevation

**OBSERVED — local.** The home header's Contact us link has the painted outer boundary `a.bg-[#16425866].backdrop-blur-[20px]`: translucent dark blue, `20px` backdrop blur, and full rounding. Its white icon disc is a separate child. Discover more uses a painted inner `div.group.inline-flex.rounded-[84px]`, also blurred, rather than relying on its enclosing link for shape [HTML]. This produces a restrained glass control over media, visible in [HD] and [HM].

The navigation dropdown is another material variant: `ul.bg-[#0E3D5580].backdrop-blur-[80px]` appears in [interaction records][I] and [animations][A]. The [earlier home card][HC] reports a `0 36px 80px rgba(0,0,0,0.25)` shadow; treat that exact shadow as provisional analyst evidence. It is not a reusable shadow for every surface.

**INFERRED — strong for the inspected surfaces.** Opaque white sheets separate reading from visual spectacle; transparency belongs to selected controls and navigation. This is scoped to the observed pages, not proof that no transparent content surface exists anywhere. Soft sphere shading is a media material, not evidence for CSS glass on editorial panels [HF], [PD].

## Geometry and components

| Role, context, and painted boundary | Observed geometry | Interpretation and scope |
| --- | --- | --- |
| Contact us, desktop header, outer anchor | Full rounding; padding `8px 8px 8px 16px`; `8px` gap | Local control variant, [HTML], [HD] |
| Discover more, home hero, styled inner container | `84px` radius; horizontal padding `18px/8px`, vertical `8px`; `16px` gap | Local pill variant, [HTML], [HM] |
| Discover more arrow disc, child of that container | `32 × 32px`, full rounding, `6px` padding | Disc dimensions do not establish the outer control radius, [HTML] |
| Reading sheet, Publications desktop | Visible rounded white boundary at `x=48`, top `y=625`, extending to `x=1392` | Local image geometry; earlier [PC] reports `8px` corners, not independently remeasured |
| Research ledger rows | Earlier analysis reports `1px` separators and six entries | Local analyst evidence, [PC]; not every row is a card |

**INFERRED — local.** Circular arrow discs and compact pill silhouettes contrast with broad, gently rounded reading sheets. A semantic `button` or `a` does not determine the visual boundary. Neither aggregate `0px` counts nor a rounded ancestor establishes that all controls are square or pill-shaped. Follow the specific painted element and variant.

## Typography

**OBSERVED — local, role-specific.** Archived `@font-face` rules declare SuisseIntl Light `300` and Regular `400`; their existence alone does not prove usage everywhere. The home headline explicitly combines `.h1` with `text-[56px] lg:text-[130px]`. The archived `.h1` rule contributes weight `300`, tracking `-0.01em`, and line-height `1.2`; the explicit size utilities explain the unusually large desktop title. This yields a home display specification of **130/156px, -1.3px tracking** on desktop and **56/67.2px** on mobile, supported by [HTML], [HD], [HM], and [HC].

Home supporting copy uses `.body-m`: `1.6rem`, weight `300`, tracking `0.01em`, line-height `1.6` [HTML]. At the capture's reported `16px` size, that implies **25.6px** line-height; the earlier home card's **24px** summary is inconsistent and should not override the archived role rule without a computed-style check. Contact us and Discover more explicitly carry `font-normal`, so display lightness does not establish control weight [HTML].

**INFERRED — strong visually, limited numerically.** Scale and open space provide hierarchy across home and Publications [HD], [PD]. The earlier Publications card reports **32px** ledger titles and **14px** metadata [PC]; these are useful provisional role values, not an approved global type ladder. A generic “56px page title” would be unsafe: the inspected Publications hero is visibly a different display scale, and its exact computed size was not sampled. Archived IBM Plex Serif declarations do not establish a serif editorial role.

## Density, layout, and responsive behavior

**OBSERVED — strong for composition.** Home alternates sparse media chapters with denser white reading sections. The inspected full-page image shows paired explanation/media columns, pipeline content, a partnership split, three news columns, and a multi-column footer [HF]. Publications aligns its hero title and sheet to a **48px** desktop outer inset [PD]. This repeated alignment is more reliable than inventing a universal spacing scale from token frequency.

Home desktop navigation is horizontal; mobile replaces it with Menu, increases headline wrapping, and moves the supporting paragraph below a substantial breathing interval [HD], [HM]. Archived markup records hero-copy margin `157px` at the base variant and `70px` for `mdw`, with CTA margins `16px` and `40px` for its responsive variants [HTML]. These are role-specific values, not spacing tokens for unrelated components. Exact breakpoint widths are not inferred from utility names.

**INFERRED — local.** Preserve narrative order while allowing columns to collapse. Do not reproduce the overlapping footer lettering in [HF] as intentional typography: it is a capture artifact candidate. Likewise, [PL] warns that pinned content leaves misleading blank areas in full-page screenshots. The earlier card describes desktop-only stage navigation; mobile parity is unverified.

## Motion and interaction states

| Role and trigger | Recorded behavior | Interruptibility / frequency | Reduced-motion status |
| --- | --- | --- | --- |
| Navigation chevron, hover | `180deg`, `300ms`, `cubic-bezier(0.4,0,0.2,1)` | One iteration per recorded trigger; reversal not directly tested | Unknown |
| Dropdown opening, hover | Opacity `0 → 1`, `300ms`, `cubic-bezier(0,0,0.2,1)` | One recorded transition; dismissal not fully verified | Unknown |
| Dropdown row, hover | Transparent to white at `0.1` alpha, `300ms`, standard curve | Per hover; repeat cadence user-dependent | Unknown |
| Logo path, pointer transitions | `-360deg`, `600ms`; interrupted return captured at about `486ms` | Runtime evidence supports reversal from an intermediate angle | Unknown |
| Platform media stages | Earlier card reports `500ms` opacity crossfades; hero swaps `1000ms` with scale `1.5 → 1` | Scroll relationship inferred by earlier analyst; scrubbing and interruption not independently verified | Unknown |

First four rows: raw [A], including selectors `span.text-[12px].transition-all`, dropdown `ul`, row `li.group.p-[16px]`, and SVG `path.group-hover:rotate-[-360deg]`. Final row: [PL]. The dropdown's different easing is a counterexample to the earlier system card's “one curve everywhere.”

**OBSERVED — local source rule.** Discover more's hover classes invert its container to white with blue text, invert the child disc to blue/white, and rotate that disc `-45deg` over `300ms` [HTML]. This is archived authored styling, not an independently exercised hover capture. The mobile screenshot also visibly includes a pause control [HM]; its actual playback response was not tested.

**PROPOSED — implementation safeguards, not source facts.** Offer still media and immediate stage changes under reduced motion; retain clear active labels. Define keyboard focus, pressed, disabled, empty, loading, error, and submission feedback before implementation: this evidence set does not establish their appearance or latency. The mobile hover attempt in [I] timed out because its target was invisible; it proves neither a working mobile menu nor a broken one.

## Evidence coverage and limits

Representative evidence covers four directly inspected screenshots, home archived HTML/CSS, raw token and hover/runtime records, and earlier system, home, Publications, and Platform analyses. No fresh crawl, prototype, product stylesheet, or adaptation profile was used. Local screenshot evidence exists despite gitignore; no unavailable image is claimed as inspected. Full-page capture artifacts, dynamic-video contrast, exact publication-title metrics, reusable spacing/shadow ladders, mobile expanded navigation, form states, latency, and reduced-motion behavior remain unresolved. Earlier cards supply provisional support where stated, not independent visual verification. No generated figures or contact sheets are used, so no reconstruction command is required. Normative statements are scoped to their cited role and context; proposed safeguards remain proposals.

## Human Review

- Reviewer:
- Date:
- Decision:
- Notes:

[HD]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/screens/1440x900-viewport.png
[HM]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/screens/390x844-viewport.png
[HF]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/screens/1440x900-full.png
[PD]: ../../../library/_inbox/www.linusbio.com/linusbio-publications/raw/screens/1440x900-viewport.png
[META]: ../../../library/_inbox/www.linusbio.com/linusbio-home/meta.json
[T]: ../../../library/_inbox/www.linusbio.com/linusbio-home/tokens.json
[PT]: ../../../library/density-and-layout/linusbio-publications/tokens.json
[HTML]: ../../../library/_inbox/www.linusbio.com/linusbio-home/raw/page.mhtml
[I]: ../../../library/_inbox/www.linusbio.com/linusbio-home/interactions.json
[A]: ../../../library/_inbox/www.linusbio.com/linusbio-home/animations.json
[SYS]: ../../../library/systems/linusbio/card.md
[HC]: ../../../library/color-and-light/linusbio-home/card.md
[PC]: ../../../library/density-and-layout/linusbio-publications/card.md
[PL]: ../../../library/motion/linusbio-platform/card.md
