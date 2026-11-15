# Roadmap Studio：Thread 与项目变更传播设计

更新日期：2026-10-24  
状态：实现准备稿  
适用范围：Roadmap Studio 的本地单人、AI 辅助开发工作流

## 1. 文档目的

Roadmap Studio 需要同时满足两个看似相反的要求：

1. Agent 工作必须有明确的当前目标，避免每次接手都重新理解整个项目。
2. Agent 不能被某个 Feature 的边界完全隔离，因为实际开发经常会发现共享契约、架构约束或其他 Feature 的潜在影响。

本设计定义以下概念及其关系：

```text
Project
  ├── Feature
  │     └── Iteration
  ├── Thread
  │     └── Changeset
  ├── Project Change Ledger
  └── Feature Attention
```

核心结论：

> Thread 有主要关注点，但不是某个 Feature 的封闭工作空间。Feature 是产品和交付组织单位，Thread 是 Agent 的工作上下文单位，Changeset 是实际变更单位，Project Change Ledger 是跨 Feature 传播单位。

本设计用于准备实现，不要求第一阶段构建新的版本控制系统，也不把 Roadmap 做成实时多人协作平台。

## 2. 设计原则

### 2.1 Git 负责版本真实性，Roadmap 负责语义上下文

Git 继续负责：

- 仓库整体历史；
- 文件内容恢复；
- commit、diff、branch 和 merge；
- 代码版本之间的关系。

Roadmap 负责补充 Git 不知道的信息：

- 一次修改主要服务哪个 Feature 和 Iteration；
- 当前 Thread 的工作目标是什么；
- 哪些文件是主要工作范围；
- 修改可能影响哪些其他 Feature；
- 哪些验证已经完成；
- 下一位 Agent 应从哪里继续。

Roadmap 的 Changeset 可以引用 Git commit，也可以记录尚未提交的工作区状态。它不是 Git commit 的替代品，而是 Git 变更的特性级语义包装层。

### 2.2 Thread 使用软边界

Thread 必须有清晰的主要目标，但不应该使用硬性的 Feature 或路径排除规则。

Thread 可以：

- 主要处理一个 Feature；
- 观察多个 Feature；
- 修改共享契约；
- 发现项目级问题；
- 创建供其他 Feature 处理的 Attention；
- 在交接时保留尚未展开的后续方向。

Thread 不应该把所有观察内容都计入当前 Feature 的完成进度。主要交付和额外发现需要分开记录。

### 2.3 不用 `excludePath` 表达不确定性

不采用以下设计作为主要边界机制：

```json
{
  "includedPaths": [],
  "excludedPaths": []
}
```

`excludePath` 容易制造错误安全感：Agent 可能以为被排除的文件永远与当前工作无关，而共享 schema、主题 token、路由配置和架构文档往往正是跨 Feature 影响的来源。

改用以下软范围分类：

```json
{
  "scope": {
    "primaryPaths": [],
    "observedPaths": [],
    "changedPaths": [],
    "scopeConfidence": "medium",
    "scopeNote": ""
  }
}
```

字段含义：

- `primaryPaths`：当前 Thread 最主要处理的文件或目录；
- `observedPaths`：阅读、分析或验证过程中涉及的文件；
- `changedPaths`：实际发生修改的文件；
- `scopeConfidence`：当前范围判断的可信度；
- `scopeNote`：解释为什么涉及额外路径或为什么范围仍然不确定。

如果工作区中存在无法归因到当前 Thread 的既有脏改动，应记录为 `unattributed`，而不是写成“排除路径”。

## 3. 核心领域模型

### 3.1 Thread

Thread 表示一次连续的 Agent 工作上下文。它可以跨越多个对话、多个 Changeset 和多个 handoff。

```json
{
  "schemaVersion": 1,
  "id": "thread-reader-review-20261024",
  "status": "active",
  "primaryFocus": {
    "featureId": "lens-reading",
    "iterationId": "iteration-03",
    "objective": "完善 Lens Reader 的窄屏布局并完成视觉回归"
  },
  "relatedFeatures": [
    {
      "featureId": "companion-mode",
      "relation": "potential-impact",
      "reason": "共享 lens-schema-v2"
    }
  ],
  "scope": {
    "primaryPaths": [
      "apps/extension/src/lens/Reader.tsx",
      "apps/extension/src/lens/Reader.css"
    ],
    "observedPaths": [
      "packages/schema/src/lens.ts",
      "apps/extension/src/reading-mode/ReadingMode.ts"
    ],
    "changedPaths": [
      "apps/extension/src/lens/Reader.tsx",
      "apps/extension/src/lens/Reader.css",
      "packages/schema/src/lens.ts"
    ],
    "scopeConfidence": "medium",
    "scopeNote": "Reader 工作暴露了共享 Lens schema 的兼容性问题"
  },
  "createdAt": "2026-10-24T12:30:00+08:00",
  "updatedAt": "2026-10-24T15:10:00+08:00"
}
```

`primaryFocus` 可以为空。没有明确 Feature 归属的架构调查、项目初始化或跨 Feature 修复仍然可以创建 Thread，但必须提供 `objective`。

### 3.2 Changeset

Changeset 描述一次有明确边界的实际工作单元。它可以关联一个或多个 Git commit，也可以只关联当前工作区的差异摘要。

```json
{
  "schemaVersion": 1,
  "id": "changeset-reader-schema-20261024",
  "threadId": "thread-reader-review-20261024",
  "source": {
    "featureId": "lens-reading",
    "iterationId": "iteration-03"
  },
  "repository": {
    "baseCommit": "a13f7c2",
    "relatedCommits": ["b28d91e"],
    "workingTree": "dirty-related"
  },
  "scope": {
    "primaryPaths": [
      "apps/extension/src/lens/Reader.tsx",
      "apps/extension/src/lens/Reader.css"
    ],
    "observedPaths": ["packages/schema/src/lens.ts"],
    "changedPaths": [
      "apps/extension/src/lens/Reader.tsx",
      "packages/schema/src/lens.ts"
    ],
    "changedContracts": ["lens-schema-v2"]
  },
  "summary": "调整 Reader 布局并暴露 Lens schema 的兼容性问题",
  "status": "verified",
  "verificationIds": ["verification-reader-20261024"],
  "createdAt": "2026-10-24T15:00:00+08:00"
}
```

Changeset 状态：

```text
draft       已记录工作范围，可能尚未提交或验证
verified    已完成声明的验证，有可靠的代码或工作区锚点
superseded  已被后续 Changeset 替代，历史仍然保留
```

未提交的代码不能被描述为已交付。可以描述为“已实现但未提交”或“待验证”。

### 3.3 Project Change Ledger

Project Change Ledger 是项目级的追加式变更事实记录。它不直接存放全部代码差异，而是保存 Changeset 产生的变更事件及其影响线索。

```json
{
  "schemaVersion": 1,
  "eventId": "change-20261024-001",
  "type": "feature.changeset.created",
  "source": {
    "threadId": "thread-reader-review-20261024",
    "changesetId": "changeset-reader-schema-20261024",
    "featureId": "lens-reading",
    "iterationId": "iteration-03"
  },
  "scope": {
    "changedPaths": [
      "packages/schema/src/lens.ts",
      "apps/extension/src/lens/Reader.tsx"
    ],
    "changedContracts": ["lens-schema-v2"]
  },
  "summary": "Lens schema v2 发生兼容性变化",
  "impactPolicy": "review-dependent-features",
  "createdAt": "2026-10-24T15:00:00+08:00"
}
```

第一阶段只需要追加和读取事件，不需要实时进程间通信。事件来源优先是 Roadmap API、MCP 或本地 CLI 创建的 Changeset。

事件类型初始集合：

```text
feature.changeset.created
feature.contract.changed
feature.verification.failed
feature.handoff.updated
project.architecture.changed
```

### 3.4 Feature Attention

Feature Attention 是面向某个 Feature 的待处理提醒。它是从 Project Change Ledger 推导出的工作投影，不是新的事实来源。

```json
{
  "schemaVersion": 1,
  "attentionId": "attention-20261024-007",
  "eventId": "change-20261024-001",
  "targetFeatureId": "companion-mode",
  "reason": {
    "kind": "contract",
    "matched": "lens-schema-v2",
    "confidence": "high"
  },
  "status": "open",
  "requiredAction": "检查 Companion 的 Lens 渲染兼容性",
  "createdAt": "2026-10-24T15:01:00+08:00"
}
```

Attention 状态：

```text
open          尚未处理
acknowledged  已看到提醒
reviewing     正在确认影响
resolved      已完成适配或确认无需修改
dismissed     明确确认与当前 Feature 无关
stale         来源变更已被后续内容替代
```

自动匹配只能产生“可能受到影响”，不能直接把 Feature 标记为阻塞，也不能自动改变 Feature 或 Iteration 的完成状态。

## 4. Feature 的关注声明

Feature 可以在 `feature.json` 中声明自己的关注范围和依赖，但这些声明用于影响推断，不用于限制 Thread。

```json
{
  "ownership": {
    "paths": [
      "apps/extension/src/lens/reader/**"
    ],
    "contracts": [
      "lens-body-markdown"
    ]
  },
  "dependencies": [
    "lens-schema-v2",
    "reading-mode-contract"
  ],
  "watch": {
    "paths": [
      "packages/schema/src/lens.ts",
      "apps/extension/src/reading-mode/**"
    ],
    "contracts": [
      "lens-body-markdown",
      "reading-mode-contract"
    ]
  }
}
```

字段含义：

- `ownership.paths`：Feature 主要维护或交付的路径；
- `ownership.contracts`：Feature 主要负责的共享契约；
- `dependencies`：Feature 使用但不一定负责维护的依赖；
- `watch.paths`：发生变化时应生成 Attention 的路径；
- `watch.contracts`：发生变化时应生成 Attention 的契约。

这些声明可以缺省。缺省时，系统仍然允许手工创建关联和项目级提醒。

第一阶段的影响匹配顺序：

1. 精确或 glob 路径命中；
2. 契约 ID 命中；
3. 显式 Feature 依赖命中；
4. Thread 或 Agent 手工广播；
5. 后续再考虑 import 图和测试覆盖推断。

## 5. Handoff 结构

Handoff 不再只描述“某个 Feature 做到了什么”，而是交代当前 Thread 的主要交付、项目级发现和未处理影响。

```json
{
  "schemaVersion": 1,
  "threadId": "thread-reader-review-20261024",
  "primaryFocus": {
    "featureId": "lens-reading",
    "iterationId": "iteration-03"
  },
  "repository": {
    "baseCommit": "a13f7c2",
    "relatedCommits": ["b28d91e"],
    "workingTree": "dirty-related"
  },
  "completedForPrimaryFocus": [
    "修复 Reader 在窄屏下的布局溢出",
    "保留 Quiet mode 的阅读控制",
    "完成 Reader 视觉回归"
  ],
  "discoveredOutsidePrimaryFocus": [
    "lens-schema-v2 的 Markdown block 缺少稳定 block ID",
    "Companion mode 使用同一个 schema，可能需要兼容性审阅"
  ],
  "projectAttention": [
    {
      "attentionId": "attention-20261024-007",
      "targetFeatureId": "companion-mode",
      "status": "open"
    }
  ],
  "continueFrom": [
    "先检查 schema 变更对 Companion 渲染的影响",
    "然后决定是否创建独立的 schema 兼容性 Thread"
  ],
  "decisionsToPreserve": [
    "Markdown 继续作为源格式",
    "Reader 不得覆盖用户阅读模式"
  ],
  "verification": [
    {
      "command": "bun test apps/extension/src/lens/Reader.test.tsx",
      "status": "passed",
      "exitCode": 0
    }
  ],
  "blockers": []
}
```

Handoff 至少要回答以下问题：

1. 当前 Thread 的主要交付目标是什么？
2. 主要目标已经完成了什么？
3. 工作过程中发现了哪些项目级问题？
4. 哪些其他 Feature 可能受到影响？
5. 工作区和 Git 的真实状态是什么？
6. 下一位 Agent 应从哪里开始？
7. 哪些决策必须保留？
8. 验证命令和结果是什么？

## 6. 存储和投影

建议采用以下目录结构：

```text
docs/roadmap/
├── project.json
├── events/
│   ├── 2026-10-24-change-001.json
│   └── 2026-10-24-change-002.json
├── features/
│   └── <feature-id>/
│       ├── feature.json
│       ├── note.md
│       ├── iterations/
│       │   └── <iteration-id>/
│       │       ├── iteration.json
│       │       ├── threads/
│       │       ├── changesets/
│       │       ├── handoffs/
│       │       └── verification/
│       └── assets/
├── roadmap.json
└── roadmap.md
```

规范：

- Feature、Iteration、Thread、Changeset、Handoff 和 Event 的具体内容存放在各自目录或事件文件中；
- `roadmap.json` 继续作为生成索引，不作为唯一数据源；
- Project Change Ledger 是事件事实来源；
- Feature Attention 是从事件和 Feature 声明计算出的投影；
- `roadmap.md` 和页面摘要只显示重要概览，不承载完整事件历史；
- 详细历史在 Feature 页面或 Thread 页面展开查看。

第一阶段可以不为每个 Feature 生成独立的 `inbox/` 文件。优先从事件账本计算 Attention，避免同一事件复制到多个目录后产生不一致。

## 7. API 和 MCP 准备

REST 和 MCP 必须共享同一组领域操作，不应分别实现影响匹配规则。

建议的领域操作：

```text
createThread
updateThread
createChangeset
recordProjectEvent
listFeatureAttentions
acknowledgeAttention
resolveAttention
createHandoff
reindexRoadmap
```

第一阶段接口形态可以是：

```text
POST /api/roadmap/threads
POST /api/roadmap/changesets
GET  /api/roadmap/events
GET  /api/roadmap/features/:id/attentions
POST /api/roadmap/attentions/:id/acknowledge
POST /api/roadmap/attentions/:id/resolve
POST /api/roadmap/handoffs
```

所有写操作必须使用 revision 或 expected snapshot 进行冲突检查。一个旧 Thread 不得静默覆盖另一个 Agent 或 UI 已经写入的 Handoff、Attention 状态或 Feature 关系。

推荐的模块责任：

```text
scripts/roadmap/model.ts
  Thread、Changeset、Event、Attention、Handoff 的类型和校验

scripts/roadmap/store.ts
  canonical 文件读写、锁、revision 和原子更新

scripts/roadmap/impact.ts
  根据路径、契约、依赖和手工关系计算影响

scripts/roadmap/projection.ts
  roadmap.json、roadmap.md、摘要和 Attention 视图

scripts/roadmap-http.ts
  REST 请求解析和响应

scripts/roadmap-mcp.ts
  MCP 工具和资源适配
```

`impact.ts` 不应读取 HTTP 请求，也不应直接渲染 Markdown。它只接收领域对象并返回影响结果。

## 8. 页面和 Agent 交接体验

Feature 页面和 Agent 投影需要将内容按以下顺序显示：

```text
Feature 总览
当前 Iteration
当前 Thread 主要关注点
已完成的主要交付
未处理的项目级 Attention
最近 Changeset
验证结果
下一步
```

示例：

```text
lens-reading

首次交付：已完成
当前迭代：窄屏阅读体验优化 · 进行中
当前 Thread：Reader review

项目变更待审阅：2 条
- lens-schema-v2 发生变化，Companion mode 可能受影响
- reading-mode contract 更新，需要重新检查 Reader 行为

下一步：先完成 schema 兼容性确认，再继续视觉调整
```

页面不应该把所有 Thread 的完整日志直接铺开。默认显示当前 Thread 的摘要和待处理 Attention，详细记录通过展开查看。

## 9. 第一阶段实现范围

### P0：局部上下文与变更账本

实现：

- Thread schema；
- Changeset schema；
- Handoff 的 primary focus、项目级发现和 Attention 字段；
- Project Change Ledger 的追加式存储；
- Feature 的 ownership、dependencies 和 watch 声明；
- 路径、契约和显式依赖的基础影响匹配；
- Attention 的查询、确认和解决；
- roadmap reindex 和生成投影；
- REST 与 MCP 使用同一套领域操作；
- 最小的 revision / expected snapshot 冲突检查。

暂不实现：

- 实时 WebSocket 总线；
- 多人协作和权限；
- 完整 Git 替代品；
- 自动 import 图分析；
- 自动修改受影响 Feature；
- 复杂的 Agent Run 监控面板；
- Feature Package 的跨项目导入导出。

### P1：影响确认和审阅增强

- Attention 与人类批注关联；
- 影响确认记录；
- stale Attention 检测；
- Changeset 的 diff 和验证证据预览；
- 从项目变更生成建议后续 Thread；
- 更明确的跨契约影响图。

### P2：更强的项目理解

- 可选的 import 图和测试覆盖推断；
- 变更影响的时间线；
- Thread 间的关系视图；
- 特性资产的安全导出和迁移。

## 10. 验收标准

第一阶段完成后，必须能够验证以下场景：

1. Agent 以 `lens-reading` 为主要关注点创建 Thread。
2. Thread 修改 Reader 和共享 schema 两类文件。
3. Changeset 记录主要路径、观察路径、实际变更路径和 Git 锚点。
4. 系统根据共享契约为 `companion-mode` 生成 Attention。
5. `lens-reading` 的主要完成状态不被 `companion-mode` 的潜在影响自动改变。
6. 下一位 Agent 打开 Handoff 时能看到主要交付、项目级发现和待处理 Attention。
7. Agent 可以确认“已看到”或“已解决”某条 Attention。
8. 旧版本 Thread 使用错误 revision 写入时被拒绝，而不是静默覆盖新数据。
9. `roadmap.json` 和 `roadmap.md` 只作为生成投影，不会成为第二个事实来源。
10. 影响匹配逻辑可在不启动 HTTP 服务的情况下被单元测试。

## 11. 架构取舍

本设计移动了以下责任：

- Git 继续负责仓库版本和恢复；
- Changeset 负责一次工作单元的语义包装；
- Thread 负责 Agent 工作上下文；
- Project Change Ledger 负责跨 Feature 的变更事实；
- Attention 负责面向 Feature 的待处理视图；
- Handoff 负责下一位 Agent 的恢复入口。

边界变清楚的地方是：

- Thread 不再等同于 Feature；
- Feature 不再承担所有项目级发现；
- Git commit 不再被迫表达特性语义；
- Attention 不再作为事实来源；
- 影响匹配从 REST、MCP 和 UI 中抽离到领域模块。

保留的行为：

- Feature 文件夹仍然是特性内容的 canonical storage；
- `roadmap.json` 仍然是概览索引；
- Markdown 仍然是人类和 Agent 的源格式；
- Git 仍然是代码版本锚点；
- Roadmap 仍然是本地单人开发工具，而不是通用任务管理系统。

剩余 trade-off：

- 软边界会保留一定不确定性，因此 Attention 必须显示匹配原因和置信度；
- 事件账本会持续增长，需要后续归档和压缩策略；
- 跨 Feature 的关系需要 Agent 或人类补充，不能完全依赖路径匹配；
- 同一个共享文件可能被多个 Thread 修改，必须依靠 revision 检查和清晰的 Changeset 归因。

## 12. 实现前检查

开始编码前需要确认：

- 当前 `feature.json` 的状态和目录结构是否允许新增 `ownership`、`dependencies` 和 `watch`；
- 是否将 Thread、Changeset、Event、Attention、Handoff 分成独立 schema 文件；
- 事件文件的命名、排序和归档策略；
- REST 与 MCP 的公共操作名称；
- `revision` 如何覆盖事件追加和 Attention 状态变化；
- 现有 `roadmap:reindex` 是否需要扩展为事件和影响索引重建；
- 页面默认显示的 Attention 数量和排序；
- 如何对未提交工作区生成稳定而不过度昂贵的摘要。

在上述契约确定后，先实现 P0 的领域模型、文件存储和纯影响匹配，再接入 REST、MCP 和页面投影。
