---
title: LinusBio Conditions - halftone-mesh hero and 2x2 hairline cell grid
id: linusbio-conditions
kind: element
category: material
tags:
  - halftone-lattice
  - placeholder-states
  - density-and-layout
  - color-and-light
medium: page
source: https://www.linusbio.com/conditions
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
    size: 12px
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
    duration: 458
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
  - hex: "#60849c"
    coverage: 0.2537
  - hex: "#fbfbfb"
    coverage: 0.2471
  - hex: "#7f97a8"
    coverage: 0.1418
  - hex: "#aab3ba"
    coverage: 0.1262
  - hex: "#b4c7d3"
    coverage: 0.1238
  - hex: "#89a7bc"
    coverage: 0.1074
---
# LinusBio Conditions - halftone-mesh hero and 2x2 hairline cell grid

## Summary

Hero of a dotted translucent mesh landscape in cream and slate-blue, then a sheet with a split intro and a 2x2 hairline-divided condition grid where unavailable items show brand-mark placeholders.

## Source

- URL or file: https://www.linusbio.com/conditions
- Captured: 2026-10-09T06:18:48.093Z
- Related items: linusbio-identification
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. One video saved: identification-section (11.03s), see its asset card.

## Primary Dimension

Material

## Secondary Tags

color-and-light, density-and-layout, halftone-lattice, placeholder-states, video-backed-hero

## What Is Good

- Material: hero reads as a fine dot-grid fabric over rolling terrain, shallow depth of field, cream highlights against blue-grey valleys; its muted desaturated palette differs from the saturated blue of the other pages while still hitting #317ea6 at the bottom fade.
- Density and layout: 2x2 cells separated by 1px hairlines, each with title (20-24px), pale tile (#f2f7fa-ish rgba(49,126,166,0.07)), and a text link; cells for conditions not yet available use the LinusBio dotted logo mark as an empty-state illustration plus "Coming soon", which keeps the grid even.
- Typography: one 88px text node (role not identified from tokens.json), 27px sub-head (x4), accent-coloured phrase inside the headline.
- Controls: a Pause control (circle with two bars, #317ea6 fill) at top right of the hero shows accessible video control.

## What Not To Take

- Empty-state tiles with the logo mark look unfinished at 3 of 4 cells.
- Embedded technician photo on this page repeats pipeline imagery.

## Measured Data Highlights

- Colours: #ffffff x141, #161616 x94, #317ea6 x9, rgba(49,126,166,0.07) x4 background tint.
- Font sizes: 16px x214, 27px x4, 56px x4, 88px x1.
- Radii: 8px x10, 9999px x10, 84px x6.
- Transitions: 23x all 0.3s, 14x all 0.15s, cubic-bezier(0.4, 0, 0.2, 1); one all 0.5s.

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference.
