# Roadmap 总纲、关联特性与迭代拆分开发计划

日期：2026-10-29
状态：第一版已实现并通过回归

## 产品决定

总纲组织长期方向、共同约束、候选主题与阶段决策；Feature 承载独立交付；Iteration 保留轻量多轮改进。迭代变复杂后可拆为独立 Feature。它们不强制统一为任意深度树。继续使用平铺特性目录与生成索引，Thread 仍是跨特性的软边界。

## 第一版范围与契约

- 可选 kind 为 feature/program，缺省 feature，旧记录无需重写。
- Feature 可选 programId 指向同项目总纲；null 表示移出。一个主要归属，不嵌套总纲。来源 origin 独立记录 featureId 和可选 iterationId，创建后不可修改。
- 总纲不计算平均百分比；展示当前决策、实时关联列表、进行中/已交付/待验收或阻塞等信号。候选方向继续写在总纲文档中，不强制建卡。
- 投影包含关系与派生汇总，首页子项继续独立显示，详情提供总纲/来源/关联特性跳转。支持创建总纲和归属编辑。
- REST/MCP 使用相同领域规则，Agent brief 和生成 Markdown 包含组织上下文。总纲文档中的历史陈述不自动重写；实时状态独立显示并提示以当前特性记录为准。
- POST features/:id/iterations/:iterationId/extract 接收新特性 id/title、summary 和可选 programId；检查源 Feature revision，重复拆分拒绝。拆分写入新资产及 origin；源迭代不被删除、证据不被复制为新验证结论。
- origin 是拆分事实来源，从它派生旧迭代的跳转和只读状态，不需要同时写父子双份链接。原验证仅作为历史保留；新特性验收项重置为待验收，新进度从 0 开始。
- 拆出后的旧迭代和旧证据禁止继续修改，防止双重事实源；归档新特性不会解除这一约束。旧记录仍可读取。写入时保持原资产原子保存与既有投影失败诊断，不承诺跨文件事务。

## 实施顺序

1. 注册本计划；新增独立关系领域模块，扩展模型、存储验证、派生摘要和拆分操作。
2. REST 与 MCP 接入关系、拆分和上下文读取，保持旧入口兼容。
3. UI 增加总纲创建、归属编辑、派生总览、相关卡片跳转和迭代拆分表单，遵循当前蓝/珊瑚色、紧凑卡片与覆盖工作台。
4. 为合法关系、错误目标、来源、重复拆分、revision 冲突、旧迭代冻结、证据保护、动态汇总和跨项目隔离补测试；执行类型、领域和浏览器回归。
5. 将 FishMan 的 resource-system-program 显式标为总纲，将明确对应的 element-field-stage1 关联进去；不修改其验收状态和人工历史结论。新计划本身作为真实总纲关联示例。
6. 回写执行记录、验证、限制与下一位 Agent 入口。

## 暂缓

任意深度总纲树、多父级归属、自动加权进度、自动修改决策、依赖图编辑器、通用决策失效引擎、删除资产、批量迁移旧迭代。后续可按真实使用反馈扩展。

## 验收与恢复入口

原有项目不变更即可读取。总纲没有误导性进度条，关联 Feature 不会从首页消失。总纲实时显示子项当前状态，且与旧叙述明确区分。拆分后只有新特性接受后续工作更新；历史和证据可追溯且不会冒充新特性的已验证结果。运行 typecheck:roadmap:studio、apps/roadmap-studio/test 以及针对性浏览器检查。

下一位 Agent 先读本计划、roadmap-programs-and-feature-extraction 记录及 apps/roadmap-studio/src/roadmap/relations.ts。任何未实现范围必须如实记录，不以计划登记代替产品完成。
## 第一版执行记录（2026-10-29）

已完成关系模型、领域约束、原子创建目标 Feature 的拆分操作、REST/MCP、Agent brief/生成 Markdown、首页与详情 UI。关系规则集中在 `apps/roadmap-studio/src/roadmap/relations.ts`，存储层负责锁与持久化，投影层负责派生状态；HTTP、MCP 与页面复用同一规则，保留旧特性记录和公开接口。

页面操作：

1. 首页 `New program` 创建总纲。
2. 总纲详情查看实时成员与需关注数量，`New feature` 创建独立交付并自动归属。
3. Feature 详情 `Program` 选择主要归属，`Save membership` 保存；选择 `Independent feature` 移出。
4. Feature 详情 `Iterations` 中用 `Extract ... to a feature` 拆分迭代。拆出后通过 `Extracted history` 跳转；展开 `Historical goal and evidence` 查看原目标、验收和证据。静态页面只提供查看。

拆分只新增目标 canonical 文件，通过不可变 origin 派生旧入口冻结，不双写来源与目标。旧入口的迭代和证据写入被拒绝；来源 Feature 的其他工作仍可更新。新 Feature 从 planned、0%、待验证的验收条件开始，不继承历史通过证据。目标归档也不会让旧迭代重新成为正在执行的迭代。来源旧证据仍可读，但不计入当前来源验收汇总。归属编辑与拆分表单发送加载时的 ETag，冲突需重新读取。

真实接入：

- FishMan 的 `resource-system-program` 已标为 program，`element-field-stage1` 归属该总纲。汇总显示 1 个进行中、1 个需关注；未修改 Stage1 的 90% 进度、验收失败、证据及历史说明。没有擅自把其他资源相关工作批量归属。
- SSLens 的 `roadmap-studio-refactoring` 作为总纲，本次 `roadmap-programs-and-feature-extraction` 作为独立交付关联其中。
- 本地 4177 服务已重启并验证多项目切换、总纲详情、关联跳转；新 MCP 工具需要已有客户端重连后发现。

验证：

- `bun run typecheck:roadmap:studio` 通过。
- `bun test apps/roadmap-studio/test`：36 项通过。
- `bun run test:roadmap`：23 项兼容测试通过。
- `bun run test:roadmap:browser`、`bun run test:roadmap:multi:browser`、`bun run test:roadmap:programs:browser` 通过，覆盖 API/静态模式、紧凑卡片、项目隔离、创建/归属/拆分/历史跳转及移动视口。
- 实际本地服务通过 FishMan 需关注状态、Stage1 关联跳转及 SSLens 切换检查。截图位于本特性的 `assets/fishman-program-desktop.png`。

限制与交接：第一版只支持一个主要总纲、无总纲嵌套；共同约束变更不会自动使所有成员决策或证据失效。API/MCP 写入检查关系，直接手改文件仍需维护引用有效性。canonical 写入和索引重建不是跨文件事务；若返回 projection_failed，先 reindex 再检查已有拆分目标，不盲目重试。UI 仍在现有 HTML shell 内，本次没有把它重构成独立前端模块。后续结构重整按 `roadmap-studio-refactoring` 计划推进。

下一位 Agent 先读本计划、本特性 note.md、Feature 记录的 resumePoint，再读关系模块及 programs 测试。恢复上下文还应查看 `thread-roadmap-programs-v1` 与 `handoff-roadmap-programs-v1`；保留工作树中其他未提交修改。
