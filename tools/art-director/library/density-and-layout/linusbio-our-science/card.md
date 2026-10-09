---
title: LinusBio Our Science - hero band plus floating editorial sheet
id: linusbio-our-science
kind: element
category: density-and-layout
tags:
  - typography
  - editorial-sheet
  - hero-band
  - ablation-footage
medium: page
source: https://www.linusbio.com/our-science
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: Helvetica
    stack: Helvetica, Arial, "Hiragino Sans GB", STXihei, "Microsoft YaHei", "WenQuanYi Micro Hei", Hind, "MS Gothic", "Apple SD Gothic Neo", NanumBarunGothic, sans-serif
    weight: "400"
    size: 20px
  - family: SuisseIntl
    weight: "700"
    size: 24px
motion:
  - name: nav opacity
    duration: 300
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 3
    examples:
      - button.flex.items-center > span.text-\[12px\].transition-all
      - ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\] > li.group.p-\[16px\]:nth-of-type(1)
      - a.text-white.flex > span.ml-\[12px\].opacity-0:nth-of-type(2)
  - name: icon rotate
    duration: 600
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
  - name: icon rotate
    duration: 450
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
  - name: menu fade
    duration: 300
    easing: cubic-bezier(0,0,0.2,1)
    count: 1
    examples:
      - li.hidden.lg\:flex:nth-of-type(1) > ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\]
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
  - hex: "#9e8069"
    coverage: 0.2546
  - hex: "#fbfcfc"
    coverage: 0.2444
  - hex: "#463428"
    coverage: 0.1284
  - hex: "#5c6b71"
    coverage: 0.1279
  - hex: "#6e8c9d"
    coverage: 0.1277
  - hex: "#bebcb8"
    coverage: 0.1169
---
# LinusBio Our Science - hero band plus floating editorial sheet

## Summary

Short 625px video hero with title anchored bottom-left, then a white 8px-radius sheet inset 48px from the viewport that carries a two-column editorial layout with sparse numbered citations.

## Source

- URL or file: https://www.linusbio.com/our-science
- Captured: 2026-10-09T06:17:18.117Z
- Related items: linusbio-ablation
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. No video files were saved for this page (assets.json empty) although the hero visibly plays the ablation footage.

## Primary Dimension

Density and layout

## Secondary Tags

typography, editorial-sheet, hero-band, color-and-light, ablation-footage

## What Is Good

- Density and layout: hero band ends at y=625 (1440x900) and the content sheet starts there at x=48 with side margins equal to the hero title inset (48px). Inside, a narrow left label column (x~161, 16px, rgba(23,23,23,0.6) "The future of precision medicine") faces a wide headline column starting x~388; this label/body split repeats on every sub-page.
- Typography: section headline ~56px Light with one phrase in accent #317ea6 ("relentless curiosity"); body 16px/24px; small caps-less 12px labels with +0.56px tracking. Accent-phrase emphasis is the only emphasis device (no bold; weight 700 appears once in the DOM).
- Color and light: hero image fades into the blue page field with linear-gradient(0deg, #317ea6 0%, #317ea6 80%, rgba(49,126,166,0) 100%), so the hero never has a hard bottom edge.
- Information load: three numbered publication links (01-03) in large type with generous vertical space; the page has about six text blocks over 7,700px of height.

## What Not To Take

- Full-page screenshot shows empty white regions (video embed, features block) that did not render; do not infer layout of those sections.
- A bare "Watch video" pill centred in an empty panel is a placeholder state, not a design.
- Sheet-on-blue contrast jump is harsh for overlays.

## Measured Data Highlights

- Colours: #ffffff x127, #161616 x109, rgba(23,23,23,0.6) x11, #317ea6 x3, #6b6e6f x2.
- Type: 16px x208, 24px x11, 56px x6, 64px x1; weight 300 x248, 400 x7; tracking 0.56px x6, -0.64 / -0.88px on display sizes.
- Radii: 8px x11, 9999px x3. Backdrop blur(20px) x4, blur(80px) x1. Shadow rgba(0,0,0,0.25) 0 36px 80px.
- Transitions: 14x all 0.15s, 11x all 0.3s, cubic-bezier(0.4, 0, 0.2, 1); no scroll-linked runtime animation captured beyond 6 CSSTransitions.

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference.
