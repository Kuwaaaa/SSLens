# Marker 框架重构

## Context

把页内 marker 重构为统一管线（surface adapter → MarkerModel/State/Scheduler/HitIndex → 可替换的 skin 和 painter），并换掉荧光笔式底色和在大段选区上失效的三角形：视觉成本只跟行数或端点数挂钩，分 rest / intent / active / unread 四层状态，品牌色风格做成可选主题。

## Decisions

## Verification
