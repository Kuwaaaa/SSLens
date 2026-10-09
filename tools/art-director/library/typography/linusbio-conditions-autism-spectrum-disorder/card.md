---
title: LinusBio Condition Detail (ASD) - inverted white theme long-form article
id: linusbio-conditions-autism-spectrum-disorder
kind: element
category: typography
tags:
  - long-form
  - light-theme-variant
  - pull-quote
  - color-and-light
medium: page
source: https://www.linusbio.com/conditions/autism-spectrum-disorder
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: SuisseIntl
    weight: "400"
    size: 20px
  - family: Helvetica
    stack: Helvetica, Arial, "Hiragino Sans GB", STXihei, "Microsoft YaHei", "WenQuanYi Micro Hei", Hind, "MS Gothic", "Apple SD Gothic Neo", NanumBarunGothic, sans-serif
    weight: "700"
    size: 12px
motion:
  - name: article scale
    duration: 300
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 5
    examples:
      - picture > img.aspect-\[327\/216\].group-hover\:scale-110
      - button.flex.items-center > span.text-\[12px\].transition-all
      - ul.bg-\[\#ffffff12\].backdrop-blur-\[80px\] > li.group.p-\[16px\]:nth-of-type(1)
  - name: icon rotate
    duration: 600
    easing: cubic-bezier(0,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
  - name: icon rotate
    duration: 485
    easing: cubic-bezier(0,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
  - name: menu fade
    duration: 300
    easing: cubic-bezier(0,0,0.2,1)
    count: 1
    examples:
      - li.hidden.lg\:flex:nth-of-type(1) > ul.bg-\[\#ffffff12\].backdrop-blur-\[80px\]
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
  - hex: "#fbfcfc"
    coverage: 0.4937
  - hex: "#f1f6f9"
    coverage: 0.2446
  - hex: "#dae3e7"
    coverage: 0.0693
  - hex: "#b1b4b6"
    coverage: 0.0691
  - hex: "#c3cdd3"
    coverage: 0.0654
  - hex: "#f0f3f4"
    coverage: 0.0579
---
# LinusBio Condition Detail (ASD) - inverted white theme long-form article

## Summary

Detail page flips the site to a near-white theme (dark #161616 text, translucent white nav, pale blue-grey #f2f7fa article sheet), with 40-56px Light headlines and a single slate pull-quote card.

## Source

- URL or file: https://www.linusbio.com/conditions/autism-spectrum-disorder
- Captured: 2026-10-09T06:19:23.803Z
- Related items: none
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. No assets saved.

## Primary Dimension

Typography

## Secondary Tags

long-form, light-theme-variant, color-and-light, density-and-layout, pull-quote

## What Is Good

- Typography: intro statement at ~56px/Light on a pale sheet with accent-coloured phrase "neurobiological developmental condition" in #317ea6; 40px section titles (x7); 16px body at rgba(23,23,23,0.6) (x27). Hierarchy relies on size and one accent colour; no bold used.
- Color and light: theme is inverted - nav text dark, Contact pill becomes outlined with white fill and blue arrow disc; hero is a white frosted mesh fading to white via linear-gradient(white 0%, rgba(255,255,255,0) 100%). Background tint #e4f1f7 (x3) and #e6e6e6 for hairlines.
- Density and layout: label/body two-column rhythm persists (left small label, right content); pull-quote is the only dark block (slate #5b6f78 estimate) with large quote glyph; numbered facts 1-3 laid in a 3-column row.
- Navigation: Back to all posts link with circular arrow button above title.

## What Not To Take

- Very long single scroll (8,250px) with thin text in grey; reading fatigue.
- The pull-quote slate colour does not appear in tokens and is not part of the main palette (estimate only).

## Measured Data Highlights

- Colours: #161616 x230, rgba(23,23,23,0.6) x27, #ffffff x12, #317ea6 x7; backgrounds #e6e6e6 x6, #e4f1f7 x3.
- Font sizes: 16px x232, 20px x18, 40px x7, 56px x3, 64px x2; weight 300 x273 vs 400 x3.
- Backdrop blur(20px) x5, blur(40px) x1, blur(80px) x1.
- Radii: 9999px x9, 8px x8, side-rounded 8px on one tab.
- Transitions: 16x all 0.3s, 14x all 0.15s, last entry all 0.6s cubic-bezier(0, 0, 0.2, 1).

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference.
