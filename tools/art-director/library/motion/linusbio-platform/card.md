---
title: LinusBio Platform - pinned scrollytelling with crossfading stage videos
id: linusbio-platform
kind: element
category: motion
tags:
  - scroll-pinning
  - video-crossfade
  - tabbed-stage-index
  - color-and-light
medium: page
source: https://www.linusbio.com/platform
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: Helvetica
    stack: Helvetica, Arial, "Hiragino Sans GB", STXihei, "Microsoft YaHei", "WenQuanYi Micro Hei", Hind, "MS Gothic", "Apple SD Gothic Neo", NanumBarunGothic, sans-serif
    weight: "400"
    size: 40px
  - family: SuisseIntl
    weight: "700"
    size: 20px
motion:
  - name: div motion
    duration: 500
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 28
    examples:
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(1)
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(2)
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(3)
  - name: element motion
    duration: 150
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 12
    examples:
      - "#block-9794"
      - main > div.bg-\[--hero-bg\].transition-colors
      - div.pin-spacer:nth-of-type(1) > div.hidden.lg\:flex
  - name: body motion
    duration: 1000
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 6
    examples:
      - section.relative.z-0:nth-of-type(1) > video.w-full.h-full:nth-of-type(1)
      - section.relative.z-0:nth-of-type(1) > video.w-full.h-full:nth-of-type(2)
  - name: nav opacity
    duration: 300
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 5
    examples:
      - button.inline-flex.gap-x-\[9px\] > div.w-\[24px\].h-\[24px\]
      - button.flex.items-center > span.text-\[12px\].transition-all
      - ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\] > li.group.p-\[16px\]:nth-of-type(1)
  - name: icon rotate
    duration: 600
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
  - name: icon rotate
    duration: 473
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
media:
  - path: raw/screens/1440x900-full.png
    kind: full-page
    caption: 1440x900-full.png
  - path: raw/screens/390x844-full.png
    kind: full-page
    caption: 390x844-full.png
  - path: raw/screens/1440x900-viewport.png
    kind: screenshot
    caption: 1440x900-viewport.png
  - path: raw/screens/390x844-viewport.png
    kind: screenshot
    caption: 390x844-viewport.png
  - path: raw/scroll.webm
    kind: video
    caption: scroll.webm
fonts:
  - raw/assets/fonts/suisseintl-light-708ecb8182.woff
  - raw/assets/fonts/suisseintl-regular-1d8ba570db.woff
palette:
  - hex: "#2d7397"
    coverage: 0.2432
  - hex: "#3381a6"
    coverage: 0.2402
  - hex: "#0c3757"
    coverage: 0.1519
  - hex: "#3988ac"
    coverage: 0.1479
  - hex: "#2d5977"
    coverage: 0.1443
  - hex: "#7099b1"
    coverage: 0.0725
---
# LinusBio Platform - pinned scrollytelling with crossfading stage videos

## Summary

Six-stage process explained through a tab bar and pinned full-screen videos that crossfade on scroll; the strongest motion reference in the batch.

## Source

- URL or file: https://www.linusbio.com/platform
- Captured: 2026-10-09T06:12:57.952Z
- Related items: linusbio-mapping, linusbio-hair-slicing, linusbio-processing-selection, linusbio-ablation, linusbio-identification, linusbio-spectrometry
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. NOTE: DOM contains pin-spacer elements (GSAP ScrollTrigger signature) yet flags.gsap is false. 12 videos downloaded (hero + section variants for six stages).

## Primary Dimension

Motion

## Secondary Tags

scroll-pinning, video-crossfade, material, color-and-light, density-and-layout, tabbed-stage-index

## What Is Good

- Motion: hero video swap is a zoom-settle. Outgoing video goes opacity 1 -> 0 with scale to 1.5, incoming goes 0 -> 1 with scale 1.5 -> 1, both 1000ms cubic-bezier(0.4, 0, 0.2, 1) around transform-origin 0px 450px (runtime entries on section:nth-of-type(1) > video 1 and 2).
- Motion: pinned section (div.pin-spacer > div.hidden.lg:flex) stacks five full-height video layers (video.w-full.h-screen); neighbours crossfade over 500ms with the same curve, and mid-values such as opacity 0.3047 / 0.6953 and 0.0222 / 0.9737 show the opacity is scroll-scrubbed at the instant of capture, not on a timer. Active step label and progress marker change colour in 150ms/300ms.
- Typography and layout: 6-label tab strip (Hair Processing, Hair Slicing, Ablation, Spectrometry, Sequencing, Identification) sits on a hairline across the hero at y~449 with a 1px vertical tick (x~119) under the active label; active label is brighter and slightly raised (y 408 vs 415). Headline 64px "Redefining how we understand biology" left aligned at x=48.
- Color and light: each stage owns a ground colour - blue (#317ea6) hero, orange overlay gradient rgb(207,94,35) -> rgba(49,126,166,0) (x5, token #cf5e23 x9) on the hair/sequencing stages. Background colour of the stage container changes via transition-colors (150ms) to rgb(128,118,110) for ablation (taupe) and back to rgb(49,126,166).
- Density: after the pinned sequence, a white sheet with three outline-icon cards (tint rgba(49,126,166,0.07)) and a CTA pill; very low information load per screen.

## What Not To Take

- Full-page capture shows large blank regions where the pinned sections should be (y~850-1050 of 8372 in the 1440 screenshot): content only exists while pinned, so static screenshots are not valid evidence for those sections.
- Tab strip is hidden below lg breakpoint (hidden lg:flex), so mobile gets none of the stage navigation.
- Do not copy the 12-video payload (~65 MB total across files); poster-frame plus lazy load would suffice.

## Measured Data Highlights

- Runtime animations: 54 entries; 28 at 500ms, 12 at 150ms, 6 at 300ms, 6 at 1000ms, all cubic-bezier(0.4, 0, 0.2, 1).
- Colours: #ffffff x204 text, #161616 x146, rgba(255,255,255,0.7) x12 and 0.5 x10 for secondary text on video, accent #317ea6, orange #cf5e23.
- Type: 16px x333, 40px x15, 64px x1; weight 300 x361; tracking 0.16 / 0.2px.
- Backdrop blur(20px) x8, blur(80px) x1. Radii 9999px x15, 8px x8.
- Video assets (ablation, hair-slicing, identification, mapping, processing-selection, spectrometry; each hero + section) are documented in their own cards.

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Pattern caution: pin-spacer scrollytelling blocks scroll length and breaks overlay-style products; usable only as a motion study.
