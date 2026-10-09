---
title: LinusBio Home - blue-graded particle video hero with ultra-light display type
id: linusbio-home
kind: element
category: color-and-light
tags:
  - typography
  - material
  - density-and-layout
  - motion
  - video-backed-hero
  - monochrome-field
medium: page
source: https://www.linusbio.com/
captured: 2026-10-09
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: SuisseIntl
    weight: "400"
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
  - hex: "#4186aa"
    coverage: 0.2441
  - hex: "#327da5"
    coverage: 0.241
  - hex: "#276585"
    coverage: 0.1824
  - hex: "#6099b8"
    coverage: 0.1179
  - hex: "#94b9cd"
    coverage: 0.1099
  - hex: "#2e769c"
    coverage: 0.1047
---
# LinusBio Home - blue-graded particle video hero with ultra-light display type

## Summary

Full-bleed teal-blue particle video under a 130px Light grotesque headline, then a white card sheet over the same blue field; one hue, one weight, one easing curve.

## Source

- URL or file: https://www.linusbio.com/
- Captured: 2026-10-09T06:10:34.951Z
- Related items: linusbio-404-bg, linusbio-hair-slicing, linusbio-spectrometry, linusbio-processing-selection, linusbio-ablation
- Detected: No motion libraries, WebGL or shaders detected (motion-libs.json and shaders.json are empty). Keyframes are only osano-load-scale (cookie banner), swiper-preloader-spin and delay-overflow. Page was built with Tailwind-style utility classes. Six distinct background videos downloaded (404-bg, hair-slicing, spectrometry x2, processing-selection, ablation-section).

## Primary Dimension

Color and light

## Secondary Tags

typography, material, density-and-layout, motion, video-backed-hero, monochrome-field

## What Is Good

- Color and light: the whole viewport is one hue. The hero video is graded to the same teal as the UI accent token #317ea6; headline and nav are pure #ffffff over it. Text sits on soft, out-of-focus sphere bokeh, so there is no hard-edged competing detail behind the type (1440x900 viewport).
- Typography: SuisseIntl Light (weight 300 on 462 of ~530 text nodes), headline 130px / 156px line-height (1.2) with -1.3px tracking; body 16px / 24px; labels 12-13px with +0.56px tracking. Scale jumps are large (16 -> 56 -> 130px) with almost nothing in between, which gives the display type its authority. Mobile hero drops to 56px / 67.2px.
- Density and layout: after the hero the page switches to white rounded sheets (8px radius) floating on the blue background, so the video world and the reading world are separated by a clean edge. Right column of the first sheet is sticky (top-[140px]) while three stacked media tiles scroll on the left.
- Material: translucent pills with backdrop-filter blur(20px) on rgba(22,66,88,0.4) for Contact us and Discover more; nav dropdown is rgba(14,61,85,0.5) with blur(80px) and a 0 36px 80px rgba(0,0,0,0.25) shadow. Glass is used only on controls, never on content.
- Motion: one easing everywhere, cubic-bezier(0.4, 0, 0.2, 1) (Tailwind ease-in-out). Nav chevron rotates 180deg in 300ms; dropdown fades 0 -> 1 in 300ms with cubic-bezier(0, 0, 0.2, 1); dropdown rows get rgba(255,255,255,0.1) fill in 300ms; arrow glyph in nav spins -360deg in 600ms on hover. Video swaps use opacity 0.5s.

## What Not To Take

- Light 300 weight at 16px for long body copy on tinted/white is low-contrast (text is rgba(23,23,23,0.6) in 36 places); reading comfort suffers.
- Cookie consent (Osano) overlay is third-party noise; ignore osano-* selectors in animations.json.
- Repeated stacked media with identical video-in-card treatment is page-specific content structure.

## Measured Data Highlights

- Colors (tokens.json): #161616 x236 text, #ffffff x188, accent #317ea6 x51, secondary green #31a648 x12 (pipeline check-marks), rgba(23,23,23,0.6) x36 for secondary text, tint #ecf4f7.
- Gradients: linear-gradient(0deg, #317ea6 0%, rgba(49,126,166,0) 100%) used to melt video into the blue field (x5); 20% hold variant exists.
- Radii: 9999px (pills) x25, 8px (cards) x15, 84px x14, 0px x451.
- Font sizes: 16px x447, 20px x20, 56px x11, 64px x2, 130px x1; weights 300 x462 / 400 x66 / 700 x1.
- Transition durations observed: 0.15s (color), 0.3s (all, controls), 0.5s (video opacity), 0.7s (overlay fade), 0.6s (arrow spin).
- Video backgrounds: see asset cards for 404-bg-optimized (12.29s, 1728x1080) and hair-slicing, spectrometry, processing-selection, ablation-section.

## Candidate Mappings

Not mapped - no project profile applied yet.

## Anti-Reference Notes

Not an anti-reference. Caution only on weight-300 body text contrast.
