# Lens Authoring 能力抽象计划

Date: 2026-10-17
Status: Implemented 2026-10-17; shared workflow, both host migrations and automated acceptance completed
Scope: Extension-side Lens authoring workflow shared by webpages, PDF, and future document surfaces

## 1. Purpose

Implementation note: Sections 1–12 preserve the approved design and its pre-migration baseline. Section 14 records the delivered boundary, verification and remaining limits.

网页和 PDF 都复用了 `Composer` 与 `LensCard`。由于 `Composer` 是共享组件，草稿保存（`Composer` 内直接读写 `chrome.storage`）、anonymous、preview、Markdown 编辑和发布错误文案（`friendlyComposerError`）已经在两个 Surface 间一致。

真正的差异集中在 Composer 外围编排：普通网页由 `Overlay`、`useLensRoom`、`useLensReferenceLookup` 和 `useAnchorRegistry` 完成；PDF 由 `PdfSession` 和 `usePdfRoom` 自行维护选区、引用、overlap、re-anchor 和交互状态。当前已确认的差异：

- PDF 传入空的 `onReferenceBodyChange`，Composer 正文中的 `[[lens:id]]` 不会被预取；PDF 另维护一个只由 `LensCard` 引用解析填充的 `knownRefs`；
- overlap Lens 在网页（`useLensRoom.draftOverlapLenses`）和 PDF（`PdfSession` 内联）分别计算；
- re-anchor 错误展示不同：网页单独映射 403，PDF 直接显示原始错误；
- PDF 发布遇到 401 时不会触发网页的 auth-rejected 流程；
- PDF 缩放或旋转调用 `clearInteraction()`，已打开的 Composer 被卸载；已保存草稿只有在重新选中同一段文字时才会恢复；
- `Composer` 的草稿保存有 450 ms debounce，卸载时只清除 timer 不 flush，最后一段输入可能丢失（网页和 PDF 共有的缺陷，PDF 因缩放/旋转卸载而更易触发）。

本计划把“创建 Lens”定义为一个独立的 extension capability：

> Lens authoring 负责把一段用户编辑内容、一个 Surface-specific 选区和一个 Lens room command 组合成可恢复、可预览、可发布的 Lens 草稿。

网页、PDF 和未来的图片/EPUB/代码文档只负责提供选区、anchor、几何和跳转能力。

策略：**先修差异，再完成必要的共享封装。** 第一阶段修复可感知的差异和数据丢失；随后根据两侧实际调用确定 model、controller 与 adapter 的最小边界。共享封装是本 feature 的交付目标，Checkpoint 用于控制粒度，不取消 Phase C/D。

## 2. Goals

- 修复第 1 节列出的网页/PDF 差异和草稿丢失缺陷；
- 让 `[[lens:id]]` 在网页和 PDF 中使用同一套 lookup 逻辑；
- 在差异修复后，让网页、PDF 和未来 Surface 共享 Composer 的状态模型、草稿保存、引用解析、预览、发布错误处理和取消行为；
- 保留网页 Range anchor 与 PDF user-space anchor 的底层差异；
- 让 Composer 不依赖网页 DOM、CSS Highlight、PDF.js 或具体 room 实现；
- 保持现有发布 API、Lens body Markdown、引用格式和 reading mode 行为；
- 每个阶段都保持网页和 PDF 功能可用。

## 3. Non-goals

- 不重写 `LensCard`、Lens rendering、Companion 或 room WebSocket 协议；
- 不改变服务器 Lens schema、PDF target schema 或网页 room identity；
- 不把网页和 PDF 的选区恢复实现强行合并；
- 不引入通用状态管理库；
- 不建立一个包含所有 Surface 分支的巨型 `Overlay` 或 `useUniversalComposer`；
- 不增加 Markdown preview 或 tags 的新产品能力（当前 `tags` 恒为 `[]`）；
- 不改变当前 PDF 的单页选择、无 OCR、pending page anchor 等约束；
- re-anchor 流程本身不迁入 authoring controller：它修改已有 Lens，不属于创建；本计划只对齐其错误展示；
- image annotation 不在本计划迁移范围：它有独立编辑器、独立发布与 dirty 确认，不使用 `Composer` 或草稿存储。

## 4. Existing boundaries (pre-migration baseline)

### 4.1 Current webpage path

```text
Overlay  (无 token 时整体渲染 NoTokenHint)
 ├─ useLensRoom            (publish / reanchor / draftOverlapLenses)
 ├─ useLensReferenceLookup (接收 composerBody)
 ├─ useAnchorRegistry
 ├─ usePageSelection       ({ range, text, rect })
 ├─ CreateButton
 ├─ Composer               (草稿存储、anonymous、preview、错误文案)
 └─ LensCard
```

网页 anchor 由同步的 `createAnchor(range)` 在发布或 re-anchor 时生成，选区阶段只保存 Range。

### 4.2 Current PDF path

```text
PdfSession
 ├─ usePdfRoom             (publish / reanchor / lookup)
 ├─ PdfSurface / PdfPages
 ├─ draft / composing state  (clearInteraction 在 zoom/rotation 时清空)
 ├─ knownRefs               (仅由 LensCard resolveReference 填充)
 ├─ inline overlap          (同 pageIndex + textPosition 重叠)
 ├─ repairId re-anchor      (错误原样显示)
 ├─ Composer               (draftScope = pdf:<documentId>, onReferenceBodyChange 为空)
 └─ LensCard
```

文档替换时 `PdfReader` 通过 `key={session}` 重建整个 `PdfSession`。

### 4.3 Already shared

- 草稿 key、TTL、保存/清除（在 `Composer` 内）；
- anonymous、preview、format/reference panel 状态；
- 发布错误文案 `friendlyComposerError`（401/403/429/网络/兜底）；
- Kept shelf（`keptItems`，用户 Keep 的 Lens，可跨页面引用）。

### 4.4 Responsibility to move or align

对齐（Phase A/B）：

- body 驱动的 reference lookup 与 known/external/unavailable 合并；
- overlap 计算方式；
- re-anchor 错误展示与 auth-rejected 处理；
- 卸载时的草稿 flush 与 PDF 视图变化时的 Composer 行为。

抽取（Phase C，Checkpoint 确定最小边界后进行）：

- Composer 状态与草稿 persistence 从 `Composer.tsx` 移入纯 model 和 controller；
- 发布、取消和错误恢复 lifecycle。

保留在 Surface：

- 捕获浏览器选区；
- 生成和恢复 anchor；
- 计算选区与 anchor 的屏幕几何；
- 定位到 anchor；
- 判断 Surface-specific anchor 当前是 pending、resolved 还是 unresolved。

保留在 room：

- 读取 room Lens、创建 Lens、查询单个引用 Lens、re-anchor、reaction、report 和 WebSocket 更新。

## 5. Target architecture

```text
features/lens-authoring/
 ├─ types.ts
 ├─ composer-model.ts
 ├─ composer-draft.ts
 ├─ reference-lookup.ts
 ├─ useLensReferenceLookup.ts
 ├─ useLensComposer.ts
 └─ composer-model.test.ts

content/
 ├─ webpage-authoring-surface.ts
 └─ Overlay.tsx

features/pdf/
 ├─ pdf-authoring-surface.ts
 └─ PdfSession.tsx
```

目录名可在实现阶段微调，但责任边界保持不变。

### 5.1 Domain types

通用 state 不持有 `Range`、`DOMRect` 或 PDF.js 对象。Surface-specific 类型通过泛型留在 adapter 边界，不使用封闭的 `kind` 联合：

```ts
export interface ComposerState {
  body: string;
  anonymous: boolean;
  previewOpen: boolean;
  formatMenuOpen: boolean;
  referencePanelOpen: boolean;
  restored: boolean;
  busy: boolean;
  error: string | null;
}

export interface AuthoringSelection<TSelection> {
  text: string;
  value: TSelection; // 网页：Range；PDF：PDF 选区信息
}

export interface LensAuthoringSurface<TSelection, TTarget> {
  draftScope: string;
  // 编辑期间定位 Composer：基于选区，不依赖尚未生成的 target
  selectionGeometry(selection: AuthoringSelection<TSelection>): AnchorGeometry | null;
  // 创建 Lens 发布时同步生成 target；网页为 createAnchor(range)，PDF 为 makePdfAnchor()
  createTarget(selection: AuthoringSelection<TSelection>): TTarget;
  getAnchorState(lens: Lens): "pending" | "resolved" | "unresolved";
  jumpToAnchor(lens: Lens): void;
}

export interface LensPublishCommand<TTarget> {
  publish(input: { body: string; anonymous: boolean; target: TTarget }): Promise<Lens>;
}
```

`tags` 不进入 command 接口；room adapter 继续发送 `tags: []`，直到产品引入 tag 能力。`AnchorGeometry`、`Lens` 等复用现有类型，不另造平行领域模型。overlap 由 authoring/room 层用当前 Lens 集合和 Surface 提供的比较函数计算，不放入 Surface adapter。

### 5.2 Draft model

`composer-model.ts` 负责纯状态转换，不读 storage、不调用 API、不访问 DOM：

- `createInitialComposerState()`、`setBody()`、`setAnonymous()`；
- `togglePreview()`、`toggleFormatMenu()`、`toggleReferencePanel()`；
- `insertMarkdown()`、`insertReference()`、`hasComposerContent()`；
- `selectionAfterInput()` 以及现有编辑器选择恢复逻辑的纯函数部分。

从现有 `Composer.tsx` 和 `ReferenceAwareEditor.tsx` 中提取，保持现有行为，不重新设计编辑器。

### 5.3 Draft persistence

`composer-draft.ts` 负责 Chrome storage：

```ts
interface StoredComposerDraft {
  body: string;
  anonymous: boolean;
  at: number;
}

loadComposerDraft(scope: string, selectedText: string): Promise<StoredComposerDraft | null>
saveComposerDraft(scope: string, selectedText: string, draft: StoredComposerDraft): Promise<void>
// 示意接口：每个编辑会话持有独立 writer，绑定 key 与 generation。
interface ComposerDraftWriter {
  save(draft: StoredComposerDraft): Promise<void>;
  flush(): Promise<void>;
  clear(): Promise<void>;
}
clearComposerDraft(scope: string, selectedText: string): Promise<void>
```

key 与 scope 规则保持现状，不需要旧 key fallback：

- key：`lumen.composerDraft.<fnv1a(scope + "|" + selectedText)>`；
- 网页 scope：`window.location.href`（含 query 和 hash；不改为 canonical URL，否则已有草稿失效）；
- PDF scope：`pdf:<documentId>`；
- 未来 Surface 必须显式提供稳定 scope；
- scope 只用于本地草稿隔离，不改变 room identity；
- TTL 30 天，读取时判断，不主动清理过期项；
- 保存仍 debounce 450 ms；普通卸载要 flush，Cancel 保留现有立即保存语义并等待保存完成后关闭；
- 当前 Cancel 已调用 `saveDraft()`；本次修复重点是其他卸载路径取消 timer 却不保存，以及保存/删除的顺序保证。

#### Draft writer and lifecycle ordering

storage 读写由按 key 串行的 writer 协调；每个编辑会话捕获稳定的 key、session generation、最新 body/anonymous 快照及 terminal 状态。writer 留在 persistence 边界，纯 model 不持有 storage 或 timer。

- `loading → editing → publishing → published/discarded`：`published` 和 `discarded` 是该会话的终态；`publishing` 失败返回 `editing`，保留正文和可重试状态。
- 只有草稿读取完成，或用户明确开始编辑后，才能保存；恢复读取的迟到结果不能覆盖已输入正文，卸载不能以初始空正文覆盖已有草稿。
- 普通关闭、视图重建和 selection/scope 切换时，flush 旧会话自己的快照，完成后再让同 key 新会话读取；旧 timer/请求不能写入新 key 或覆盖新会话。
- 所有该 key 的待保存操作先于 clear 排队。成功发布或主动 Discard 时，立即阻止该会话后续保存、取消 debounce，并将删除排在已有写入之后；终态卸载不得再次 flush。成功后删除失败应显示本地清理提示，不得重发已成功的 Lens。
- 发布期间的普通卸载仍须保留未确认发布成功的草稿；成功回调即使发生在卸载后，也应完成终态清理。发布失败保留草稿，不得把“开始提交”当作清空依据。
- Cancel 必须等待保存结果；失败时保留编辑内容并允许重试。缩放/旋转需重建时先等待保存，失败时保留当前编辑会话。文档替换也要经过该保存边界。
- React cleanup 不能等待异步 storage：cleanup 同步捕获快照并提交 writer 队列；宿主可控的关闭/替换路径显式 await flush。浏览器进程强制终止不保证 cleanup 完成，本计划不承诺崩溃后零丢失。
- `clearComposerDraft(scope, selectedText)` 必须走相同队列，不能绕过 writer 直接 remove。首轮不增加跨标签页冲突协议；同 key 多标签并发仍是已有边界。

必要测试：debounce 未到即卸载、Cancel 保存失败、restore 与输入竞争、切换 key、同 key 快速重开、发布成功后卸载、发布中卸载后成功/失败、Discard 后迟到写入，以及先 set 后 remove 的顺序。

已知限制：key 不含位置，同一 scope 下相同引文（如 PDF 不同页的同一句话、同一 URL 的重复句子）共享一份草稿。本计划不改变这一点；若要改变，需要单独决定并提供兼容读取。

### 5.4 Reference lookup

现有 `useLensReferenceLookup` 输入为 `{ token, roomId, lenses, clusterableLenses, activeLens, getRange, composerBody? }`，其中 `getRange` 和 `clusterableLenses` 未被使用，唯一的网页耦合是 `activeLens`（网页 stack 类型，经 `lensesForActiveStack` 使用）。

拆为两层：

```text
reference-lookup.ts（纯逻辑）
 ├─ refsFromBody
 ├─ referenced lens IDs
 ├─ known / external / unavailable merge
 └─ request deduplication

useLensReferenceLookup（React adapter）
 ├─ token / room context
 ├─ composer body changes
 └─ state updates
```

目标 hook：

```ts
useLensReferenceLookup({
  token,
  roomId,
  knownLenses,     // 当前 room Lens；已获取的外部 Lens 在 hook 内按 id 合并
  referenceBodies, // 需要扫描的正文：active stack/card 正文 + Composer 正文
}): {
  knownLenses,
  unavailableLensIds,
  status,
  resolveReference, // LensCard 发现的引用通过它并入同一集合
}
```

网页和 PDF 都必须把 Composer body 接入 `referenceBodies`，删除 PDF 的空 `onReferenceBodyChange` 和 `knownRefs`。

引用候选集合与预取来源必须分开：`knownLenses` 供 picker、preview 和引用解析使用，不代表扫描整个 room；网页调用方提供当前 active stack 的正文，PDF 提供当前打开卡片的正文，再加入 Composer 正文。已获取的外部 Lens 不自动触发递归扫描。`resolveReference` 发现的 Lens 按 id 合并进同一 known 集合，room 中的新版本优先，避免改变为全房间或递归预取。

请求边界：以 room/token generation 隔离结果，切换上下文后旧响应及 finally 不得修改新 generation 的状态或去重集合；同 generation、同 id 的自动预取和手动 lookup 共用 in-flight 请求。缺失/无权访问显示 unavailable，网络与 429 等临时失败保留为可重试错误，不能永久记为不存在。测试覆盖上下文切换、迟到响应、去重、手动重试，以及只扫描 active 正文而不扫描全 room。

### 5.5 Composer controller（Phase C）

`useLensComposer` 连接纯 model、draft persistence、reference lookup、surface 和 publish command：

```ts
interface UseLensComposerInput<TSelection, TTarget> {
  selection: AuthoringSelection<TSelection>;
  surface: LensAuthoringSurface<TSelection, TTarget>;
  publish: LensPublishCommand<TTarget>;
  authorHandle: string | null;
  currentRoomId: string;
  references: ReturnType<typeof useLensReferenceLookup>;
  overlapLenses: Lens[];
  keptItems: KeptItem[];
  onAuthRejected?: () => void;
  initialBody?: string;
}
```

职责：

- 初始化并恢复草稿；
- body 或 anonymous 改变时 debounce 保存，通过会话 writer 保证普通关闭 flush、发布成功/Discard 终态清理和 key 切换顺序；
- 计算 `hasContent`、组合 preview Lens；
- 发布时调用 `surface.createTarget(selection)` 再调用 publish command；
- 发布成功后清理草稿；
- 发布失败时保留 body，暴露可读错误；401 时调用 `onAuthRejected`；
- Surface geometry 改变时更新 Composer 位置，但不改变 body。

controller 不负责 active Lens、re-anchor、marker、Companion、页面滚动或渲染。未登录策略不在 controller 内判断：网页在 `Overlay` 层无 token 时不渲染；PDF 允许起草，发布时由 publish command 返回 401。

### 5.6 UI components

- 保留 `Composer.tsx` 作为组合组件；
- 先把状态和副作用移入 `useLensComposer`；
- 再按实际复用需要拆出 `ReferencePicker`、`MarkdownToolbar`、`ComposerPreview`；
- `ReferenceAwareEditor` 保持独立，不承担 room lookup 或发布逻辑。

UI 组件只接收 state/actions，不直接调用 `chrome.storage`、`fetchLensById` 或 room API。

## 6. Surface adapters（Phase C）

### 6.1 Webpage adapter

包装现有能力：

- `usePageSelection` 负责 Range 捕获；
- `createAnchor(range)` 由 `@lumen/anchoring` 同步完成，在发布或 re-anchor 时调用；
- `useAnchorRegistry` 负责 anchor restore；
- `rangeIntersectsViewport` 与 `AnchorGeometry` 提供位置；
- CSS Custom Highlight 与 marker click 不进入 authoring domain。

提供：`draftScope = window.location.href`、选区几何、Range 到 target 的转换、Range 重叠比较函数。

### 6.2 PDF adapter

包装现有 `PdfSurface`：

- `captureSelection()` 保持单页、3–4096 字符和矩形约束；
- `createTarget()` 调用 `makePdfAnchor()`，保持现有 anchor schema；
- `selectionGeometry()` 提供 Composer 位置；
- `getAnchorState()` 保持 pending/resolved/unresolved 三态；
- `jumpToAnchor()` 调用 `PdfPagesHandle.jump()`；
- 提供同页 `textPosition` 重叠比较函数；
- PDF room publish command 将 PDF target 放入 Lens create 请求。

`PdfSession` 保留 reader toolbar、页面虚拟化、zoom/rotation、PDF room 初始化、active Lens/re-anchor UI 状态及 adapter wiring；创建 controller 不接管这些宿主职责。

## 7. Migration sequence

### Phase 0: Characterization

- 为网页和 PDF Composer 补充行为清单：未登录、空正文、恢复草稿、发布失败、引用缺失、引用跨房间、缩放/旋转、文档替换；
- 记录第 1 节差异的当前表现，作为对齐的验收基线；
- 确认现有 Composer 和 PDF 测试基线通过。

Exit criteria：已有行为被测试或记录。

### Phase A: Reference lookup and draft-loss fixes

- 抽出 `reference-lookup.ts` 纯逻辑，删除 `useLensReferenceLookup` 未使用的 `getRange`、`clusterableLenses`，把 `activeLens` 合并移到网页调用方；
- 网页切换到新 hook 并完成引用回归；
- PDF 接入同一 hook，删除空 `onReferenceBodyChange` 和 `knownRefs`；
- 实现 §5.3 会话 writer：普通卸载 flush，Cancel 等待保存，成功发布/Discard 阻止迟到保存并有序 clear（同时影响网页和 PDF）；
- 决定并实现 PDF zoom/rotation 时的 Composer 行为：优先保持已挂载 Composer 和正文；若必须卸载，视图恢复后自动以原选区重新打开并恢复正文。

Exit criteria：网页和 PDF 都能从正文发现外部 `[[lens:id]]`，缺失引用状态一致；缩放、旋转和快速卸载后无无提示草稿丢失；发布 payload 不变。

### Phase B: Behavior alignment

- overlap 计算统一为“authoring/room 层 + Surface 比较函数”；
- PDF re-anchor 错误改用与网页一致的可读映射（含 403）；
- PDF 发布 401 接入 auth-rejected 流程；
- 保留网页和 PDF 各自的服务器权限检查。

Exit criteria：两种 Surface 的 overlap、发布错误、re-anchor 错误和 401 行为一致。

### Checkpoint

Phase A/B 完成后审视网页/PDF 的实际调用，确定 Phase C 的最小封装边界。必须交付共享 Composer model、会话 draft writer、reference lookup 与 publish lifecycle；允许减少文件拆分或保留少量宿主 wiring，不为未来 Surface 引入未使用的接口。随后进入 Phase C/D，不把新 Surface 的排期作为封装前提。

退出条件：记录各共享模块的调用方、输入/输出、依赖方向和保留在宿主的状态；确认 controller 不接管 active Lens、re-anchor 或 reader lifecycle。

### Phase C: Extract model, controller and adapters

- 从 `Composer.tsx` 提取纯 model 与 `composer-draft.ts`，保持 key、TTL 和 `Composer` 对外 props 不变；
- 引入 `useLensComposer`，让 `Composer` 成为 controller + view 的组合组件；
- 定义最小 `LensAuthoringSurface` 与 `LensPublishCommand`；不新增 `LensReanchorCommand`，re-anchor 继续通过已有 room hook，只复用错误映射；
- 先实现 webpage adapter 并切换 `Overlay`，再实现 PDF adapter 并切换 `PdfSession`；
- `Composer` 是共享组件，本阶段每一步都必须同时回归网页和 PDF。

Exit criteria：两种 Surface 使用同一 controller；controller 不判断 Range 或 PDF anchor；每一步都有两侧回归证据。

### Phase D: Remove duplicate orchestration

- 删除迁移期兼容 props 和 `PdfSession`、`Overlay` 中已迁移的 Composer 状态；
- 保留 `PdfSession` 的 reader state；保留 `Overlay` 的 marker、Companion、image annotation 和 tab visibility state；
- 更新 project-status 和 PDF feature note。

Exit criteria：authoring 行为共享同一组 controller/model 测试，专属差异只存在于 Surface adapter。

## 8. Compatibility rules

- `Composer` 现有 public props 在迁移期间保持兼容，直到网页和 PDF 都切换完成；
- `LensAnchor`、`Lens`、`LensPublishInput` 和服务端 API 不变；
- `[[lens:id]]` 和 `[[url:...]]` 语法不变；
- 草稿 key、scope（网页 `location.href`、PDF `pdf:<documentId>`）和 TTL 不变；
- reading mode 不由 authoring controller 修改，它只决定 room 提供的可见 Lens 集合；
- 未登录行为保持当前产品约定：网页无 token 时不渲染 overlay（显示 `NoTokenHint`），PDF 可以起草本地草稿但发布前需要登录；是否统一应作为单独产品决定；
- PDF pending anchor 不得被误报为 orphan，Surface adapter 必须保留三态；
- PDF zoom、rotation 和文档替换后不得出现无提示的草稿丢失。

## 9. Testing plan

### Pure tests

- body、anonymous、preview 和 panel state transitions；
- Markdown insertion 和 caret selection；
- draft scope、restore、expiry、clear、普通 unmount flush，以及 §5.3 的保存/删除并发用例；
- `[[lens:id]]` 提取、去重、known/external/unavailable 合并；扫描正文与候选集合隔离、room/token generation 隔离与临时失败重试；
- publish success、401、403、429、network failure；
- 发布失败后 body 和草稿仍然存在。

### Webpage integration tests

- 选区打开 Composer；新选区不覆盖有内容的 Composer；
- 网页 anchor publish payload 不变；
- 外部 Lens reference 在 Composer 中自动加载；
- re-anchor 和 existing marker 行为不变；
- 快速关闭 Composer 后重新选中同一段文字，最后输入不丢失。

### PDF integration tests

- 单页选区生成 PDF anchor；
- PDF 正文输入 `[[lens:id]]` 自动触发 lookup；
- pending page 不被当作 unresolved；
- zoom/rotation 时 Composer 与正文保持或自动恢复（按 Phase A 的决定验收）；
- 文档替换后重新打开同一文档，草稿可恢复；
- PDF publish payload 保持 target 和 PDF anchor；
- PDF re-anchor 仍受 author/operator 权限限制，403 显示可读错误；
- 未登录起草后发布触发 auth-rejected 并保留草稿。

### Browser acceptance

- webpage / PDF 四种主题和桌面、移动宽度；
- 未登录、已登录、匿名发布；
- 恢复草稿、发布失败后恢复；
- reference picker、preview、Markdown toolbar；
- PDF zoom、rotation、virtual page loading；
- Composer focus、Escape、Cancel 和 keyboard navigation。

## 10. Risks and decisions

### Risk: controller 变成新的大杂烩

controller 只连接 model、draft persistence、lookup 和 commands；不处理 active Lens、re-anchor、marker、Companion、页面滚动或渲染。超出边界就拆成独立 hook。

### Risk: 抽象成本高于收益

先完成 Phase A/B，再在 Checkpoint 收窄 Phase C 的接口与文件拆分。共享封装仍需交付；不为尚未接入的 Surface 增加运行时框架。

### Risk: 共享组件改动波及另一 Surface

`Composer` 被网页和 PDF 共用，任何涉及它的改动（包括 Phase A 的 flush）都必须同时回归两侧。

### Risk: webpage 和 PDF 的错误行为被错误统一

统一错误分类和展示，但权限与 payload 交给 command adapter。未登录进入 Composer 的产品差异保留在宿主层，不进入 controller。

## 11. Definition of done

Phase A/B：

- PDF 不再维护独立 `knownRefs` 与空 `onReferenceBodyChange`；
- Composer 正文引用在网页和 PDF 中使用同一套 lookup；
- 普通卸载/取消保存草稿，发布成功/Discard 后不复活草稿，PDF 缩放/旋转无无提示草稿丢失；
- overlap、re-anchor 错误和 401 行为在两侧一致。

Phase C/D（完整交付必须完成）：

- 网页和 PDF 使用同一 authoring controller/model；
- `Composer.tsx` 不再直接负责 storage；
- Surface-specific 逻辑只存在于 webpage/PDF adapter；
- 现有发布、预览、匿名、草稿、引用、re-anchor 行为通过测试。

始终：

- `docs/project-status.md` 和 PDF feature note 记录真实状态；
- 不引入新的服务端 schema 或 API 兼容风险。

## 12. Suggested implementation order

1. Phase 0 行为清单与基线；
2. `reference-lookup.ts` 与网页回归；
3. PDF 接入 lookup，删除 `knownRefs`；
4. 会话 draft writer、普通卸载 flush、Cancel 保存和发布/Discard 清理顺序；
5. PDF zoom/rotation Composer 行为；
6. overlap、re-anchor 错误与 401 对齐；
7. Checkpoint 评估；
8. `composer-model.ts`、`composer-draft.ts`、`useLensComposer`，复用 Phase A 已建立的 writer 与引用边界；
9. 最小 Surface 与 publish command adapter，网页先、PDF 后；
10. 删除重复 orchestration，保留宿主的 active Lens、re-anchor 与 reader 状态；
11. 浏览器验收、更新状态文档和 roadmap feature。

完成 Phase C 后，新增 Surface 的主要工作应是实现 selection/anchor/geometry/jump adapter，而不是复制 Composer、引用和发布流程。

## 13. Review record

2026-10-17：由子 agent Hilbert 独立评审本计划。评审确认“共享 authoring workflow + Surface adapter”的方向可行，并要求修正以下边界，已纳入本文：

- 通用 Composer model 不持有 `Range`、`DOMRect` 或其他 DOM renderer 对象；Surface-specific selection 只停留在 adapter boundary。
- 发布 command 不假设所有 Surface 预先拥有同一种 anchor；网页和 PDF 在各自 adapter 中创建 target，再交给共享 publish lifecycle。
- 草稿 key 保留 `hash(draftScope + "|" + selectedText)` 语义。
- overlap 判断保留在 authoring/room 编排层。
- 网页先迁移并回归，PDF 后迁移。
- PDF zoom、rotation 和 reader 生命周期变化的 Composer 行为必须明确验收。

评审保留的主要约束是：不引入全局 store，不把 marker、CSS Highlight、PDF.js 虚拟页面或 Companion 放入 authoring controller，不改变服务端 schema/API。

2026-10-17（代码核对后修订）：

- 现状描述更正：草稿存储、anonymous/preview 与发布错误文案已在共享 `Composer` 中，两侧真实差异为引用 lookup、overlap、re-anchor 错误、401 处理和 PDF 视图变化；
- 新增已知缺陷：草稿 debounce 在卸载时不 flush；PDF zoom/rotation 卸载 Composer；
- 迁移顺序改为“先修差异（Phase A/B），Checkpoint 评估，再抽象（Phase C/D）”；
- 接口修正：Surface 改为泛型，编辑期几何基于 selection，target 仅在发布/re-anchor 时同步生成，controller 输入去掉重复的 target，command 去掉恒为空的 `tags`；
- 网页 draft scope 明确为 `location.href`，不改为 canonical URL；补充同 scope 相同引文共享草稿的已知限制；
- re-anchor 流程与 image annotation 明确移出 controller 范围；
- 合并重复的 command 定义阶段，统一 §7 与 §12 的顺序。


2026-10-17（评审后重新整理）：

- 封装是完整交付目标；Checkpoint 仅决定粒度，取代前一版“Phase C/D 可不进行”的决定。
- 补齐按 key 串行的会话 writer、恢复竞争、Cancel 失败、key 切换、发布/Discard 终态及迟到写入规则。
- reference lookup 区分 known 候选集合与 referenceBodies 扫描来源，保留 active stack/card 按需预取，补充上下文隔离和重试语义。
- 不增加 LensReanchorCommand；宿主继续拥有 active Lens/re-anchor 状态。
- roadmap 阶段与本文 Phase 0/A/B、Checkpoint、C/D 和最终验收同步；当前仅完成规划，尚未实现。


2026-10-17（实现评审）：Hilbert 发现 busy 状态下仍可通过原生编辑操作修改正文，以及旧请求迟到的 401 可能清除较新的登录。现已锁定 DOM editor、控件与 imperative editor 操作，并将认证拒绝处理绑定到请求使用的 token，由 storage listener 更新本地身份。复审未发现阻塞问题。

## 14. Implementation record (2026-10-17)

Phase 0–D 已完成。网页和 PDF 继续复用 `Composer` 与 DOM editor，共享的状态、编辑、草稿、引用和发布编排位于 `apps/extension/src/features/lens-authoring/`。

| Module | Delivered responsibility |
| --- | --- |
| `model.ts` | 不依赖 DOM 的正文、匿名、preview、panel 状态转换，兼容旧草稿 key，构造发布 payload，映射发布与 re-anchor 错误。 |
| `editing.ts` | 引用 tokenization、Markdown/reference 插入与 source caret 计算。 |
| `drafts.ts` | 按 key 串行的 storage repository，会话 snapshot/generation、450 ms debounce、restore/flush/terminal clear 与发布等待。 |
| `useComposerController.ts` | 连接状态与会话草稿，处理 restore/save、Cancel/Discard、发布锁定、失败保留与成功清理。 |
| `references.ts` / `useLensReferenceLookup.ts` | 显式正文来源扫描，manual/prefetch 请求去重，合并 known/external/unavailable，隔离 room/token generation。 |
| `surface.ts` | 开放的 selection/target 契约，在发布边界同步生成 target，并转发认证拒绝。 |
| `content/surface/webpage-authoring.ts` | 网页 `Range` target，排除 orphan/image 的 overlap，沿用 `location.href` 草稿 scope。 |
| `features/pdf/authoring.ts` | PDF 选区到 user-space target、同页文本区间 overlap，沿用 `pdf:<documentId>` 草稿 scope。 |

Checkpoint 选择了共享 model、controller、reference lookup 与最小 surface command 边界；未将 geometry、jump、restore、active Lens 或 reader 状态移入 controller。宿主继续负责选区与视图，surface adapter 只提供 target 与 overlap。DOM editor 保留独立的 DOM/source 映射、Selection 和 IME 职责，避免将不同变化原因混入通用运行时。

### Delivered behavior

- 两个宿主都将 Composer 正文接入引用 lookup；扫描当前 active stack/card 与 Composer 的显式正文，不扫描整个 room，也不递归预取外部 Lens。旧 room/token 响应与 finally 不得污染新上下文。
- 普通关闭与 key 切换按原 key flush；Cancel 等待保存，失败时保留编辑器。重新打开同 key 时等待旧写入与发布完成，迟到恢复不覆盖新输入。
- 发布成功后执行终态清理，再调用 `onPublished`；清理失败提示已发布并阻止重复提交。Discard 串行删除，终态会话的清理不会复活旧草稿。
- 发布、Cancel 与 Discard 等待期间锁定正文、匿名、格式和引用操作，同时覆盖原生 DOM 编辑与 imperative editor 路径。
- PDF 缩放和旋转保持 Composer 与正文；文档替换先等待发布与 flush，失败时取消替换并保留当前文档，展示保存失败原因。
- PDF 允许未登录起草；无 token 发布提示从扩展 popup 登录并保留草稿。真实服务端 401 显示会话过期，认证清理绑定到请求 token，由 storage listener 更新身份；较新的、已写入 storage 的 token 不被旧请求清除。
- 网页与 PDF 共用的 Lens create 请求使用 30 秒 AbortController 超时，覆盖 fetch 与响应体读取；超时通过现有错误映射提示，失败保留草稿并释放同 key 的发布等待。
- 保存错误与发布错误分别记录，后续 debounce 保存成功清除保存错误，不清除发布错误。移除无调用的网页发布包装与多余 tags 字段，共享认证拒绝 hook，并恢复 overlap memoization 与 active stack 结果复用。
- 服务端 API/schema、Markdown/reference 语法、preview、reading modes、网页 Range 与 PDF target、pending/resolved/unresolved 三态保持不变；网页无 token 仍显示 `NoTokenHint`。

### Verification

初次实现的验证记录：

- `bun run typecheck`：所有工作区 TypeScript 项目通过。
- `bun run test:extension`：129 个测试通过，包含 23 个 authoring model、草稿并发与引用测试。
- `bun run test:authoring:browser`：14 个隔离 React/browser 场景通过，包含真实 Composer 发布/Cancel 锁定与迟到 token 拒绝。
- `bun run test:pdf`：12 个前端 PDF 测试与 3 个后端测试通过。
- `bun run test:styles:browser`：96 个 Composer 主题/视口状态、实时切换与网页/PDF computed skin 一致性通过。
- `bun run test:pdf:browser`：实际 MV3 PDF 入口通过，包含 Composer 缩放/四分之一周旋转保留，以及 anchor/publish、未登录草稿/登录、range loading、受限 DOM 和事件/删除竞争。

2026-10-17 修复复验：恢复选区提示、Unicode 兼容用例与损坏的中文记录，移除三个 PDF 文件的 BOM；补充 30 秒发布超时、未登录提示、保存错误恢复及文档替换失败保护，清理死代码并复用认证拒绝处理与 active stack。草稿 key/hash、未登录产品策略与宿主职责保持不变；认证清理仍有无 compare-and-swap 的读删间隙。

- `bun run typecheck`：schema、url、anchoring、extension、server 五个 TypeScript 项目全部通过。
- `bun run test`：canonicalize 7 例、anchoring core、schema validation 通过；schema 4、extension 132、roadmap 21 个测试通过，0 失败。扩展测试包含 fetch 和响应体超时后保留草稿、释放同 key 等待的回归用例。
- `bun run test:pdf`：前端 12、后端 3 个测试通过，0 失败。
- `bun run test:authoring:browser`：16 个场景通过，新增保存恢复后清除保存错误、保留无关发布错误。
- `bun run test:pdf:browser`：17 组 MV3 smoke 断言通过，新增未登录提示和文档替换保存失败时保留原文档/正文；大文档末页跳转仅传输 434024 / 54763368 字节。
- `bun run test:styles:browser`：96 个主题/视口状态及实时切换、草稿保留、网页/PDF 样式一致性通过。

### Remaining limits and tradeoffs

草稿 key、`{ body, anonymous, at }` storage 记录与 30 天 TTL 不变；同一 scope 的相同 quote 仍共用旧 key。generation 与按 key 排序仅保证当前运行时的会话顺序，不提供跨 tab 原子冲突解决或崩溃持久性。发布超时不能证明服务端未完成写入，重试前仍需留意已出现的 Lens。

`logoutIfCurrent` 保留先读 token、再移除身份的简单保护。Chrome storage 没有 compare-and-swap；若新登录恰好发生在读取和删除之间，仍可能被清除。已在代码中注明此限制，未引入额外锁或协议。

本次不改 image annotation、re-anchor 流程、marker、Companion 或 PDF reader 的职责边界；真实 PDF 语料、线上后端和长文档滚动的发布验收仍由 PDF feature 跟踪。
