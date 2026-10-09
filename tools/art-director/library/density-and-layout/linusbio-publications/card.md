---
title: LinusBio Publications - orange sphere hero and dated research ledger
id: linusbio-publications
kind: element
category: density-and-layout
tags:
  - typography
  - list-ledger
  - complementary-accent
  - hero-band
medium: page
source: https://www.linusbio.com/publications
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: Helvetica
    stack: Helvetica, Arial, "Hiragino Sans GB", STXihei, "Microsoft YaHei", "WenQuanYi Micro Hei", Hind, "MS Gothic", "Apple SD Gothic Neo", NanumBarunGothic, sans-serif
    weight: "400"
    size: 14px
  - family: SuisseIntl
    weight: "700"
    size: 20px
motion:
  - name: body motion
    duration: 300
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 4
    examples:
      - header.fixed.z-20 > nav.z-0.flex-wrap
      - button.flex.items-center > span.text-\[12px\].transition-all
      - ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\] > li.group.p-\[16px\]:nth-of-type(1)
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
  - hex: "#fafafb"
    coverage: 0.2456
  - hex: "#448bb1"
    coverage: 0.229
  - hex: "#447996"
    coverage: 0.1367
  - hex: "#8d6d5f"
    coverage: 0.1348
  - hex: "#b27855"
    coverage: 0.1284
  - hex: "#bab6b1"
    coverage: 0.1255
---
# LinusBio Publications - orange sphere hero and dated research ledger

## Summary

Orange-and-peach glass spheres on a blue field over a white sheet containing a six-row publication ledger (year column, journal/DOI line, 32px title, abstract, Read more).

## Source

- URL or file: https://www.linusbio.com/publications
- Captured: 2026-10-09T06:18:00.929Z
- Related items: none
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. No hero asset was captured (assets.json empty); the hero imagery looks like a rendered still or video not matched by the harvester.

## Primary Dimension

Density and layout

## Secondary Tags

typography, color-and-light, list-ledger, complementary-accent, hero-band

## What Is Good

- Color and light: complementary pair, warm translucent spheres (peach, tangerine, rust, white-pearl) against saturated blue (#317ea6 field). Spheres have soft shadows and slight transparency, with depth-of-field blur on the edges (1440x900 viewport).
- Density and layout: ledger rows share one grid: date in a left column (Sep 2025, Jan 2023, Dec 2022, Sep 2019, Mar 2018, Jun 2017), content column at ~x 195/394 of the scaled full page; rows separated by 1px hairlines; each row has meta line (14px, rgba(23,23,23,0.6)) -> title (32px Light, 6 uses) -> 16px abstract -> Read more arrow.
- Typography: 32px titles x6, 56px page title, strong hierarchy via size not weight (weights 300 x332 vs 400 x18).
- Accent emphasis: intro headline highlights "innovative strategies" in #317ea6.

## What Not To Take

- Date column shows year/month in 12-14px low-contrast grey; legibility is marginal.
- Closing CTA block repeats the same three-card trio used on platform and pipeline pages.

## Measured Data Highlights

- Colours: #161616 x145, #ffffff x135, rgba(23,23,23,0.6) x55 (the heaviest use of secondary text colour in the batch), #317ea6 x7.
- Font sizes: 16px x283, 14px x21, 20px x14, 24px x9, 32px x6, 56px x6, 64px x1.
- Radii 0px x323, 9999px x10, 8px x9, 84px x7.
- Transitions: 14x all 0.3s, 14x all 0.15s, 4x opacity 0.3s, all cubic-bezier(0.4, 0, 0.2, 1).

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference.
