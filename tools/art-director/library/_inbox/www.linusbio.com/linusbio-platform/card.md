---
id: linusbio-platform
kind: element
title: LinusBio | Platform
lang: zh-CN
medium: page
source: https://www.linusbio.com/platform
captured: 2026-10-10
palette:
  - hex: "#f4f5f6"
    coverage: 0.8586
  - hex: "#104d80"
    coverage: 0.3179
  - hex: "#624335"
    coverage: 0.2537
  - hex: "#c9cbc9"
    coverage: 0.2493
  - hex: "#fdfdfe"
    coverage: 0.249
  - hex: "#eec3aa"
    coverage: 0.2488
type:
  - family: SuisseIntl
    stack: SuisseIntl, Arial, Helvetica, sans-serif
    weight: "300"
    size: 16px
  - family: SuisseIntl
    weight: "400"
    size: 40px
motion:
  - name: div opacity
    duration: 500
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 10
    examples:
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(1)
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(2)
      - div.absolute.top-0:nth-of-type(1) > video.w-full.h-screen:nth-of-type(3)
    trigger: scroll@4
  - name: body opacity
    duration: 1000
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 4
    examples:
      - section.relative.z-0:nth-of-type(1) > video.w-full.h-full:nth-of-type(3)
      - section.relative.z-0:nth-of-type(1) > video.w-full.h-full:nth-of-type(4)
    trigger: hover:#\33 596927b-fe6c-4ddf-9430-4a0d8bcb217e
  - name: nav opacity
    duration: 300
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 3
    examples:
      - button.flex.items-center > span.text-\[12px\].transition-all
      - ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\] > li.group.p-\[16px\]:nth-of-type(1)
      - a.text-white.flex > span.ml-\[12px\].opacity-0:nth-of-type(2)
    trigger: hover:nav.z-0.flex-wrap > ul.w-auto.lg\:flex-1 > li.hidden.lg\:flex > button.flex.items-center
  - name: icon rotate
    duration: 600
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
    trigger: hover:nav.z-0.flex-wrap > ul.lg\:px-0.pl-\[24px\] > li.py-\[16px\] > a.flex.items-center
  - name: icon rotate
    duration: 480
    easing: cubic-bezier(0.4,0,0.2,1)
    count: 1
    examples:
      - svg > path.group-hover\:rotate-\[-360deg\].transition-all:nth-of-type(11)
    trigger: hover:nav.z-0.flex-wrap > ul.w-auto.lg\:flex-1 > li.hidden.lg\:flex > button.flex.items-center
  - name: menu fade
    duration: 300
    easing: cubic-bezier(0,0,0.2,1)
    count: 1
    examples:
      - li.hidden.lg\:flex:nth-of-type(1) > ul.bg-\[\#0E3D5580\].backdrop-blur-\[80px\]
    trigger: hover:nav.z-0.flex-wrap > ul.w-auto.lg\:flex-1 > li.hidden.lg\:flex > button.flex.items-center
media:
  - path: raw/screens/1440x900-viewport.png
    kind: screenshot
    caption: 1440x900 viewport
  - path: raw/screens/1440x900-full.png
    kind: full-page
    caption: 1440x900 full page
  - path: raw/scroll.webm
    kind: video
    caption: Scripted scroll
---
# LinusBio | Platform

<!-- 正文语言：简体中文；术语、数值、选择器、色值保持原文�?-->

## 摘要

TODO：用一句话总结

## Agent 意见

- 结论: TODO (adopt / adopt-with-limits / reference-only / reject)
- 理由: TODO
- 置信�? TODO (high / medium / low)
- 需要人类决定的问题�?  - TODO

## 来源

- URL 或文�? https://www.linusbio.com/platform
- 采集时间: 2026-10-10T16:06:29.535Z
- 检测到: pinSpacer

## 主要维度

TODO

## 次要标签

TODO

## 优点

TODO：按“感知效�?�?实现机制 �?证据”书写，并在证据后引用图�?
## 插图

- �?: ![1440x900 viewport](raw/screens/1440x900-viewport.png)
- �?: ![1440x900 full page](raw/screens/1440x900-full.png)
- �?: ![Scripted scroll](raw/scroll.webm)

## 不应照搬

TODO

## 测量数据亮点

TODO

## 反面参考备�?
TODO

## 人工审核

- 审核�?
- 日期:
- 决定: TODO (approve / revise / reject)
- 备注:

