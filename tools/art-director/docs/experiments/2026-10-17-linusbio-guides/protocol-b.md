# Art Director 工作手册

## 工作流

`Brief → Harvest → System Analysis → Decompose → File → Map → Prototype → Port → Review`

### Brief（参考简报）
先写清要回答的问题、目标产品上下文（任意网页 overlay 或自有 full-bleed 页面）、来源为何 context-fit，以及预期输出。保存到 `library/_briefs/<date>-<slug>.md`，模板见 `guide/brief.template.md`。

### Harvest 与 System Analysis
使用 `capture`、`video`、`gallery` 生成可复现证据。System Analysis 是一等步骤：Transferable Rules 是主要产品，element cards 只是证据，不填写 Candidate Mappings；映射只进入 project style profile。

### Decompose
每个优点与 Transferable Rule 都按“感知效果 → 实现机制 → 证据”书写。证据要紧跟主张，可引用 `![图1](relative/path.png)` 或 `[图1]`。Measured Data Highlights 只保留支撑主张的数字，原始计数留在 JSON。

维度包括：Color and light、Material、Shape and geometry、Typography、Density and layout、Motion、Interaction-state（hover、focus、pressed、disabled、empty、loading、error、feedback latency）。Color 必须报告主要文本对的 computed contrast ratio。

Strength 只能使用：`strong`（至少两份独立来源或同一系统至少两个 distinct contexts，并有测量证据）、`local`（单一来源/上下文）、`weak`（只观察未测量或被部分反驳）。单一来源构建的库对跨系统结论最多只能是 `local`。

### Motion 与 Review
Motion 表格增加 `interruptible/reversible`、出现频率和 reduced-motion substitute。Prototype 与 Review 对 transferred rules 而非像素进行判断。每项审美测试用一句话加一张图回答：模糊后层级、3 秒首个注视点、无色相灰度、删除一个元素是否更糟、与 anti-reference 并排是否明显不同。

## 语言与审核
配置文件顶层使用 `language: zh-CN|en`，CLI 可用 `--lang <zh-CN|en>` 覆盖。生成卡包含 `lang` 和 Agent Opinion；Human Review 必须由人填写，包含 reviewer、date、decision（`approve|revise|reject`）和 notes。Agent 不得填写审核结论。

`raw/`、frames 与 media 是 gitignored 的本地缓存，可用 `capture` / `video` 重建。Agent Opinion 或 Transferable Rules 引用的 contact sheet 与 figures 必须注明重建命令。

## 卡片格式

```md
---
id: site-reference
kind: element
title: Reference title
lang: zh-CN
category: motion
source: https://example.com
captured: 2026-01-01
media: []
related: []
---
# Reference title

<!-- 正文语言：简体中文；术语、数值、选择器、色值保持原文。 -->

## 摘要
TODO：用一句话总结

## Agent 意见
- 结论: TODO (adopt / adopt-with-limits / reference-only / reject)
- 理由: TODO
- 置信度: TODO (high / medium / low)
- 需要人类决定的问题：TODO

## 来源
- URL 或文件: <source>
- 采集时间: <ISO date>
- 检测到: <facts or none>

## 优点
感知效果 → 实现机制 → 证据（含图引用）

## 插图
- 图1：![caption](relative/path.png)

## 人工审核
- 审核人:
- 日期:
- 决定: TODO (approve / revise / reject)
- 备注:
```

System card 同样包含摘要、Agent 意见、可迁移规则、插图与人工审核；关系类型仍使用英文机器值 `echo|contrast|handoff|sync|hierarchy`。


---

# Style Profile（样式配置）

`FACT` 表示来自测量文件的事实；`PROPOSED:` 表示需要 owner approval 的提案。所有基础值都是 closed vocabulary；代码中的 off-ladder 值必须被 reviewer 标记，并映射到现有阶梯或升级为 `PROPOSED:`。

每个表使用：`取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径)`。

## 颜色角色

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | surface / text primary / text secondary / accent / status | 对应角色 | |

## 字号阶梯

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | size / line-height / weight / tracking | 对应层级 | |

## 间距阶梯

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | spacing token | layout、组件 | |

## 圆角阶梯

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | radius token | surface、control | |

## 阴影/层级

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | elevation token | overlay、card | |

## 动效词汇

| 取值 | 角色/语义 | 允许位置 | 来源 (FACT 文件路径) |
| --- | --- | --- | --- |
| FACT | duration / easing / trigger / interruptible-reversible / frequency / reduced-motion substitute | 对应状态 | |

## Positive References

## Anti-References

## Rubric Additions

---

# Additional evidence and inference requirements

Apply these requirements when interpreting the preceding workflow and template.

1. Separate source observations (OBSERVED), design interpretations (INFERRED), and adaptation decisions (PROPOSED). A property already present in product code proves that implementation exists; it does not establish reference-site intent or owner approval.
2. Aggregate DOM token frequencies are discovery aids only. Do not infer visual emphasis, component rules, typography hierarchy, or a system-wide default from counts across unlike roles. Browser defaults and unpainted elements are not affirmative evidence of an authored visual choice.
3. Before specifying a component property, identify the visible component role and variant, its painted boundary or relevant styled child, and the context/state/viewport. Distinguish semantic HTML tags from visual component roles. Record the selector or source location and the applicable measured value; do not transfer a property from a wrapper to a child without evidence.
4. Express foundations by role and allowed location, including exceptions. A composition principle cannot establish an unrelated component property. A reusable rule needs supporting examples in the same role across contexts; observations from one role do not establish another role's default.
5. For each material conclusion, consider available counterexamples. Explain whether they establish variants, restrict scope, or contradict the rule. Label raw measurements, earlier analyst interpretations, and directly inspected screenshots separately. Do not describe an unavailable screenshot as inspected.
6. Evidence strength describes support for the exact claim and scope, not the presence of numbers. If role attribution, state, or visual evidence is missing, mark the value unknown or the interpretation provisional; do not fill the gap with a stylistic stereotype or invented exact token.
7. Keep the reference site's guide distinct from product adaptation. Every adaptation needs its own product reason and explicit proposed status unless a concrete approved decision is supplied. Document disagreements among source analysis, specification, and implementation instead of silently resolving them through whichever file is latest.
8. Before delivery, audit each normative instruction: does its cited evidence support this role, value, and scope; are relevant exceptions preserved; is any observation or proposal incorrectly presented as an established rule?
