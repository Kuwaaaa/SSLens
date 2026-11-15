# Roadmap Thread Context and Impact Ledger

## Context

为 Roadmap Studio 增加 Thread、Changeset、项目变更账本、跨 Feature Attention 和 Handoff。Thread 有主要关注点，但保留项目级注意力；它不被硬绑定到单一 Feature，也不使用 `excludePath`。

## Decisions

- Feature 文件夹是特性事实来源，`docs/roadmap.json` 仍是索引投影。
- Thread、Changeset、Event、Attention、Handoff 各自存放在 `docs/roadmap/<context>/` 下。
- Git 继续作为版本锚点，Changeset 是 Git 之上的特性级语义包装。
- 影响通过路径、契约、显式依赖和手工关联匹配；无法归因的工作记录在 Handoff 的项目级发现中。
- API、MCP、CLI 共用 `createRoadmapStore`，页面只展示 Attention 摘要，完整上下文留给展开详情和 Agent 接口。

## Verification

- `bun run typecheck:roadmap`
- `bun x tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --allowImportingTsExtensions --types bun --strict --skipLibCheck scripts/roadmap-cli.ts`
- `bun test scripts/roadmap/roadmap.test.ts`
- `bun run roadmap:cli attention list`
- `bun run test:roadmap:browser` 受本机缺少 Playwright Chromium 可执行文件影响，尚未完成。

## Handoff

当前实现已经覆盖 P0。下一位 Agent 应先检查页面 Attention 的静态投影、REST/MCP revision 契约，以及真实 MCP 客户端调用；不要把 Thread 改造成 Feature 的封闭工作区，也不要引入 `excludePath`。
