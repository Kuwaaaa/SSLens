# Marker 框架重构计划

日期：2026-11-01
状态：计划已登记，尚未实施；默认常驻层等视觉决定仍待 owner 拍板
Roadmap：`marker-framework`

本文是页内 marker（文字高亮）重构的计划和交接文档。视觉探索在两个原型页里，读本文前先打开它们：

- `docs/highlight-geek-explorations.html`：视觉方向原型（Signal、Brush 及其变体、Bounds、Diagnostic、Hatch、Phosphor、Sketch），可切换宿主背景、中英文、颜色和覆盖率。
- `docs/highlight-refactor-options.html`：第一轮方案，包含统一管线的架构图。

本计划依据的是项目文档和原型，**没有核对过当前 marker 代码**。第 0 阶段就是为了补上这一步，后面各阶段的边界以审计结果为准。

## 1. 为什么要重构

lumen 的目标人群是年轻极客，marker 需要让他们一眼被吸引。现状有两个问题：

1. **纯色底色像荧光笔，显得低幼。** 它表达的是“这里重要”，不是“这里有人来过”，也没有形态上的识别度。
2. **三角形几何在大段选区上失效。** 三角形铺满区域，视觉成本跟选区面积成正比，选三行就是三倍的噪声。减少三角形数量只是稀释，成本仍然跟面积挂钩。

由此得出本次重构的核心原则：

> **标记的视觉成本只跟行数或端点数挂钩，不跟面积挂钩。** 选一个词和选一整段应该一样克制。

另外，`docs/technical/overlap-lens-ux-archive.md` 里的 `ClusterHeatOverlay` 仍是紫 → 琥珀旧配色，`lens-surface-refresh` 也把“marker 形状与 active-passage 配色”留给了单独一轮。本计划就是那一轮。

## 2. 已有约束（不变）

来自 `docs/product/ui-design-language.md` 和 AGENTS.md：

- 不改宿主 DOM，不模糊宿主页面。
- 页内图层默认只用宿主的 `currentColor`（§3.1）。品牌色只能作为可选主题，并且需要回退（见 4.4）。
- 数量表达成质感，不能是计数：靠疏密“相变”，不用透明度、圆点阵或规则点阵（§3.2）。
- `::highlight()` 画不了纹理，纹理必须逐 client rect 出元素，随机量由 rect 位置做种子（§7.1）。
- 覆盖正文的标记必须保住 4.5:1 对比度，用两次渲染相减的方法测量，中文和 Latin 分开测（§3.5）。
- reading mode 和无障碍设置优先于主题个性（theme-system-design 的优先级链）。

## 3. 视觉方案（截至 2026-11-01 的决定）

### 3.1 分层状态

marker 分为几个状态层，每层用不同的视觉，彼此不抢：

| 状态 | 含义 | 视觉 | 成本 |
| --- | --- | --- | --- |
| rest | 这里有人来过 | **Signal 或 Brush**（待定，见 7.1） | ∝ 行数 |
| intent | 你正在看它（悬停、键盘焦点） | **Phosphor**：`::highlight()` 的同色 `text-shadow` 辉光，同时加亮 rest 层 | 0 DOM |
| active | 你选中或打开了它 | **Bounds**：选区轮廓四个角标 | 固定 4 个 |
| unread | 你还没看过 | 暖色强调：Signal 用段尾暖色光标；Brush 让暖色从飞白缝隙透出 | 极小 |
| orphan | 锚点丢失 | 沿用现有 re-anchor 流程，本计划不改 | — |

- **Signal**：每行下方一条连续、不规则的信号线，跨行时相位接续；数量体现为信号能量（1 条平静、7 条两条交织的高频线）。1 条时线要足够实，避免 Kindle 热门划线那种“看不见”的下场。
- **Brush**：每行一笔快速刷过的笔触，由多根“笔毛”组成，起笔有墨点，收笔变尖上挑；飞白随干湿变化，数量用干湿表达（1 条干、7 条湿）。
- 状态切换直接切换，不做淡入淡出（参考 Nothing / Teenage Engineering 的“干脆而不流畅”）；遵守 reduced motion。
- 暖色只用于 unread，是页面上唯一的“颜色事件”。

### 3.2 自动降级

一屏 marker 段数超过阈值（初值约 12 段，需实测）时，这一屏的 rest 层自动降到最轻的形态，intent 时再恢复。这条规则写在 MarkerState 的“强度 = f(视口密度, reading mode, 无障碍)”里，不做成用户设置。reading mode 以后恢复 UI 时走同一条路径。

### 3.3 主题

owner 于 2026-11-01 同意：**默认 marker 仍取宿主文字色；品牌色风格做成可选主题。**

- **Brush 品牌色主题**：参考一张高速刷笔字 logo（只借手法，不借字形和配色）。取样结果：墨色 #0B88BC（色相 198°，与 lumen 194 几乎重合），亮线 #E3FCAF（色相 79°，纯亮线约 0.3% 面积）。可调参数为覆盖率（0–100%，覆盖越高墨越淡）、亮线数量和颜色（留白镂空 / 暖色 / 黄绿 / 自定义）、飞沫数量、墨浓度。五个预设：托底、压脚、半扫、满扫、泼墨。
- **候选主题**：Diagnostic（编译器 `^~~~`，有梗但带“报错”联想）、Hatch（雕版排线阶梯）、Sketch（Excalidraw 手绘，有低幼风险）。是否保留由 owner 看原型后决定。
- 三角形不再作为默认，是否保留为主题待定。

## 4. 架构

### 4.1 管线

```text
Surface adapters            Marker core                         Painters
WebText  Range -> rects  ->  MarkerModel  (segments, depth)  ->  HighlightPainter  (::highlight, 0 DOM)
PDF      user-space      ->  MarkerState  (rest/intent/...)  ->  SvgRectPainter    (per-rect SVG/DOM)
Region   element frac    ->  Scheduler    (viewport +-1 screen, rAF batch)
Image    drawn region    ->  HitIndex     (own geometry; shortest range wins)
```

- **Surface adapter** 只负责把各自的锚点变成视口坐标的 rect 列表和裁剪信息。
- **MarkerModel**：`segment = { rect, lensIds[], depth, script, clip }`，按行合并并计算重叠深度。script（CJK / Latin）用于选参数集。
- **MarkerState**：每条 Lens 的状态和强度。
- **Scheduler**：只处理视口上下各一屏，用 rAF 批处理；滚动和布局变化时增量更新。
- **HitIndex**：点击和悬停命中不再依赖 Highlight API，用自己的几何索引；多条重叠时优先最短区间（沿用现有行为）。
- **Painter**：HighlightPainter 负责 Phosphor 等零 DOM 效果；SvgRectPainter 负责 Signal、Brush、Bounds 等。CanvasPainter 暂不做，等真实高密度页面出现性能问题再评估。

### 4.2 Skin

视觉风格抽象为 **MarkerSkin**：输入 segment 列表、状态、参数（数量、script、颜色来源），输出绘制指令。Signal、Brush、Bounds、Diagnostic、Hatch、Sketch 都是 skin。主题只选择 skin 并提供参数，不改管线。

### 4.3 主题 token

在 theme-system 现有契约上扩展，名称以实现时为准：

- `--lumen-marker-ink`：默认 `currentColor`，品牌主题可覆盖。
- `--lumen-marker-accent`：unread 暖色或主题亮线色。
- `--lumen-marker-opacity`：已存在，按 `[data-lumen-theme][data-lumen-mode]` 配对。
- skin 选择和 skin 参数（覆盖率、亮线、飞沫等）。

### 4.4 品牌色回退

品牌色墨在蓝色宿主上会消失（§3.1 实测）。品牌主题下，按段落采样宿主背景，墨色与背景对比度低于阈值时退回 `currentColor`。阈值和采样方式在第 3 阶段定。

## 5. 阶段

| 阶段 | 内容 | 退出条件 |
| --- | --- | --- |
| P0 审计 | 梳理当前 marker 代码路径：网页文字 Highlight、`ClusterHeatOverlay`、region、图片、PDF；记录归属、命中测试、重叠逻辑和与 authoring 边界的关系 | 审计笔记写入本文第 9 节，并修正第 4、5 节中与现状不符的部分 |
| P1 核心 | 网页文字接入 MarkerModel / State / Scheduler / HitIndex，视觉保持现状（行为不变的重构） | 现有 marker 测试和点击优先级行为不变；长页面滚动无退化 |
| P2 默认视觉 | 实现选定的 rest skin + Phosphor + Bounds + unread，替换旧紫琥珀配色；自动降级 | 第 6 节视觉验收通过；owner 在真实页面上确认 |
| P3 主题 | Brush 品牌色主题和回退；其余主题视 owner 决定 | 品牌色在三种宿主上可见或正确回退 |
| P4 其他 surface | PDF、region、图片接入 adapter | 各 surface 的未读、悬停、激活、重叠表现一致 |

## 6. 验收

- **对比度**：按 §3.5 的相减法测量，覆盖纸面、深色、蓝色渐变三种宿主，中文和 Latin 两种文字，1 / 3 / 7 条三档数量；正文对比度不低于 4.5:1。
- **大段文字**：选整段（3 行以上）时的视觉重量与短语相当，由 owner 主观确认，并附截图。
- **性能**：长页面（数百段）加高密度场景下，滚动无明显掉帧；记录视口内 DOM 节点数。
- **兼容**：Phosphor 用 `@supports selector(::highlight(x))` 门控；Firefox 149 以下退回只加亮 rest 层。
- **动效**：reduced motion 下没有任何动画。
- **不回归**：不修改宿主 DOM；不出现数字角标；重叠的 Lens 不被合并掉。

## 7. 待决定

1. **默认 rest 层用 Signal 还是 Brush。** Signal 冷静、像仪器；Brush 有能量、偏二次元。阻塞 P2。
2. Signal 是否已经脱离普通下划线的廉价感。
3. 候选主题去留：Diagnostic、Hatch、Sketch、三角形。
4. Brush 品牌色主题的默认预设（覆盖率档位）和亮线颜色。
5. unread 的定义：“你没看过”（需要本地已读记录）还是“近 48 小时新写的”。倾向前者，因为它对新访客总是成立，更适合冷启动。
6. 自动降级的阈值。
7. P4 的范围和顺序。

## 8. 参考

- 原型：`docs/highlight-geek-explorations.html`、`docs/highlight-refactor-options.html`。
- 设计语言：`docs/product/ui-design-language.md`（§3 页内图层、§7 实现约束、§8 已否决方案）。
- 现状归档：`docs/technical/overlap-lens-ux-archive.md`、`docs/technical/lens-anchoring.md`。
- 主题契约：`docs/technical/theme-system-design.md`。
- 外部参考（2026-11-01 搜索）：Kindle 热门划线是“太安静、无识别度”的反例；Hypothesis、Glasp 等社交标注工具在 marker 形态上没有识别度；Glasp 研究显示划线附带笔记的比例中位数约 0%；Rough.js / Excalidraw 是开发者熟悉的手绘语言；抖动风已成流行套路，有过气风险；Nothing / Teenage Engineering 的“颜色是事件”“干脆而不流畅”。

## 9. 进度记录

- 2026-11-01：完成两轮视觉探索和原型；owner 确认重构目的（吸引年轻极客、摆脱荧光笔感、解决大段选区）；owner 同意默认用宿主文字色、品牌色风格做成主题；计划登记到 roadmap。尚未审计代码，尚未实施。
