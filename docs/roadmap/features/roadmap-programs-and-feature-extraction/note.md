# Roadmap 总纲、关联特性与迭代拆分

## 交付结果

第一版已完成。总纲组织方向与共同约束，Feature 独立交付，轻量迭代继续留在 Feature 内；复杂迭代可以拆成新的独立 Feature。开发计划与完整执行记录见 [中文计划](../../../technical/roadmap-programs-plan.zh-CN.md)。

## 入口与关键约定

首页 New program；总纲详情 New feature；Feature 详情 Program/Save membership；Iterations 中 Extract ... to a feature。拆出后旧迭代及证据只读，在 Extracted history 中保留历史查看与新目标跳转。

kind 缺省 feature，programId 为单个同项目总纲或 null；origin 是创建时固定的来源，和总纲归属互相独立。新 Feature 不复制通过证据，原目标归档不会解除来源冻结。Thread 保持软边界，不引入目录排除规则。总纲使用实时计数，不对独立交付计算平均进度。

## 真实项目

FishMan 资源总纲已接入 element-field-stage1。实时状态仍显示该特性未完成验收；总纲原有叙述没有自动改写。SSLens 的 Roadmap Studio 结构重整总纲已关联本次交付。

## 验证与下一位 Agent

36 项应用测试、23 项兼容测试、类型检查和三组浏览器检查通过；实际 4177 服务验证了 FishMan/SSLens 项目隔离、关联跳转和实时需关注状态。证据登记在 feature.json；截图见 assets/fishman-program-desktop.png。

后续先读中文计划、relations.ts、programs.test.ts、programs-mcp.test.ts，再查看 thread-roadmap-programs-v1 和 handoff-roadmap-programs-v1。没有提交 Git。工作树同时存在用户的其他修改，不应整体重置或提交。

尚不支持总纲嵌套、多主要归属、自动共享决策失效和跨文件事务；已有 MCP 连接需重连发现新工具。UI 仍在现有 HTML shell 内，进一步拆分由结构重整总纲推进。
