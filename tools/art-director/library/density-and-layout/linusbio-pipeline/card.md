---
title: LinusBio Pipeline - photographic hero and status-chip project catalog
id: linusbio-pipeline
kind: element
category: density-and-layout
tags:
  - typography
  - status-indicators
  - catalog-grid
  - photographic-hero
medium: page
source: https://www.linusbio.com/pipeline
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: Helvetica
    stack: Helvetica, Arial, "Hiragino Sans GB", STXihei, "Microsoft YaHei", "WenQuanYi Micro Hei", Hind, "MS Gothic", "Apple SD Gothic Neo", NanumBarunGothic, sans-serif
    weight: "400"
    size: 13px
  - family: SuisseIntl
    weight: "700"
    size: 20px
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
    duration: 441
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
  - hex: "#b9c6c6"
    coverage: 0.2493
  - hex: "#fafcfc"
    coverage: 0.248
  - hex: "#6b95a7"
    coverage: 0.1331
  - hex: "#45555a"
    coverage: 0.1274
  - hex: "#7c807d"
    coverage: 0.1272
  - hex: "#99acaf"
    coverage: 0.115
---
# LinusBio Pipeline - photographic hero and status-chip project catalog

## Summary

Lab photograph hero followed by a catalog of eight numbered programs, each with a four-step checklist tile (Patient quantified, Clinical studies, Pathway characterization, Commercially available) and a status line.

## Source

- URL or file: https://www.linusbio.com/pipeline
- Captured: 2026-10-09T06:18:22.554Z
- Related items: none
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. Hero is a photograph or video of a technician beside a branded instrument; no asset saved.

## Primary Dimension

Density and layout

## Secondary Tags

typography, status-indicators, catalog-grid, color-and-light, photographic-hero

## What Is Good

- Density and layout: repeated row module (icon + code/title left, 4-cell check tile right, status text below) holds high information load at readable pace; vertical rhythm roughly 230px per program in the 1440 full-page capture; content area width is narrower than hero.
- Color and light: second accent #31a648 (x12) is reserved for check-marks; tile ground is #ecf4f7 (x13) and rgba(49,126,166,0.07-0.09) (x17); text #161616 with rgba(23,23,23,0.7) body (x44).
- Typography: 13px labels x36 inside tiles; 32px program titles x9; weights 300 x514. Program codes (1001, 10012 ...) are a lightweight way to create catalog order.
- Hero: the photo bottom fades into #317ea6 and the white sheet overlaps it at y=625, same template as our-science/publications/conditions.

## What Not To Take

- Status text ("Status: Enrolment ongoing", etc.) is small and mid-grey; the check tile alone does not communicate stage progress without reading labels.
- Photo hero with person and branded machine is content-specific.

## Measured Data Highlights

- Colours: #161616 x256, #ffffff x137, #317ea6 x81 (more accent than other pages: links inside body copy), #31a648 x12.
- Radii: 0px x458, 0px 0px 8px 8px x37 (tiles with bottom rounding), 8px x23, 9999px x14.
- Font sizes: 16px x444, 13px x36, 32px x9, 56px x4.
- Transitions: 14x all 0.3s, 14x all 0.15s, same single curve.

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference.
