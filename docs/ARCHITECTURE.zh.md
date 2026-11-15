# lumen 架构

日期：2026-04-26
状态：当前 beta 架构决策记录

## 1. 这份文档为什么存在

0.x prototype（已作为兄弟目录归档）证明了我们能把 marker 注入真实网页。它**没有**证明产品假设里任何一项：娱乐底座 + UGC 是否能让长尾网页"感觉有人"。

当前 beta 是在小规模邀请制 beta 的前提下重新搭，专门为了验证那个假设。**这份文档记录所有动手前就要拍板的架构决定**，免得后来人（人类或 AI）重新推一遍。

## 2. North Star

当前 beta MVP 成功的定义——邀请群体经过 ~4 周自由使用之后：

- 第 4 周仍有至少 3 个邀请用户**主动创建** Lens（不只是 reaction）
- 至少有一篇白名单文章累积出多作者 Lens 层，且至少出现一处 Lens 之间互相引用
- 主流主观反馈是某种版本的"我想一直开着这个"

整套架构里所有东西都是为了**让这种累积发生**。不直接服务于这件事的，全部推迟。

## 3. 技术栈一览

| 层 | 选择 | 一句话理由 |
|---|---|---|
| 服务端 runtime | Bun | TS 跑得快，电池都自带，配置少 |
| WebSocket（服务端） | Bun 内置 (`ws.subscribe` topics) | per-URL pub/sub 内置 |
| 数据库 | SQLite via `bun:sqlite` | 一个文件，微秒级延迟，正合这个量级 |
| TLS / 反代 | Caddy 2 | 自动 Let's Encrypt，5 行配置 |
| 主机 | Hetzner CX22 | €4.5/月，2vCPU/4GB/40GB，20TB 流量 |
| 鉴权 | handle/邀请码兑换 → EdDSA 签名 bearer token | 不要账号、不要密码 |
| 备份 | Litestream → R2（计划中） | SQLite 流式复制。**尚未实现**，见 `docs/features/beta-ops-hardening.md`。当前基线为每小时 WAL 安全归档及工作站异机拉取；可用性限制见运维文档。 |
| 扩展框架 | Vite + MV3 + React + TypeScript | 沿用 0.x |
| 扩展 WS 客户端 | partysocket | ~3KB 的重连 WS 库，MV3 兼容 |
| Anchoring | `@lumen/anchoring`（W3C selectors + `approx-string-match`） | ~250 行自有代码，三层回退（position → quote → fuzzy） |
| 高亮渲染 | CSS Custom Highlight API | 不动 DOM，不和 React 打架 |

100 用户预估月成本：**~$8**。

## 4. 后端

### 4.1 进程模型

单 Bun 进程同时服务 HTTP（Lens CRUD、历史拉取、邀请 token 签发）和 WebSocket（presence、Lens 广播、companion 会话事件）。Caddy 在 443 端口反代。systemd 保活。

### 4.2 per-URL 房间

每个连接的客户端任何时候只在一个房间里，房间 key = `room_id = SHA256(canonical_url)`。规范化要做的事：

- 去掉 `utm_*`、`fbclid`、`gclid`、`ref`、`mc_eid` 等已知追踪参数（用 `clear-urls` 的规则列表当 source of truth）
- 去掉 URL fragment（`#section-2`）
- 去掉尾斜杠
- host 转小写

哈希是为了**脱敏 + 定长**，不是为了防碰撞——64 字节 hex 给我们一个稳定的不透明 key，不暴露用户在读什么。

Bun 的 `ws.subscribe(roomId)` / `server.publish(roomId, payload)` 就是 pub/sub 原语。Companion 会话走子频道 `roomId:companion`。**不引入外部 broker。**

### 4.3 持久化

SQLite WAL 模式。初版 schema：

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,           -- ulid
  handle TEXT NOT NULL UNIQUE,
  github_login TEXT,             -- 可选，用作 badge
  invited_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE invite_codes (
  code TEXT PRIMARY KEY,
  issued_by TEXT REFERENCES users(id),
  consumed_by TEXT REFERENCES users(id),
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE lenses (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,         -- canonical URL 的 SHA256
  url TEXT NOT NULL,             -- canonical URL 本身，用于显示
  author_id TEXT NOT NULL REFERENCES users(id),
  anonymous INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL,            -- quick | fun | question | poll | knowledge | challenge | spoiler
  tags TEXT NOT NULL DEFAULT '[]',  -- JSON 字符串数组
  body TEXT NOT NULL,            -- Markdown，支持 [[lens:id]] / [[url:...]]
  refs TEXT NOT NULL DEFAULT '[]',  -- JSON LensRef 数组（从 body 抽出）
  anchor TEXT NOT NULL,          -- selector 数组的 json 块
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_lenses_room ON lenses(room_id, created_at);
CREATE INDEX idx_lenses_author ON lenses(author_id, created_at);

CREATE TABLE reactions (
  lens_id TEXT NOT NULL REFERENCES lenses(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,            -- lol | true | aha | nope | confused
  created_at INTEGER NOT NULL,
  PRIMARY KEY (lens_id, user_id, kind)
);

CREATE TABLE user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  reading_mode TEXT NOT NULL DEFAULT 'quiet',     -- quiet | thinking | full
  per_site_overrides TEXT NOT NULL DEFAULT '{}',  -- P1
  custom_tag_filters TEXT NOT NULL DEFAULT '[]',  -- P1
  updated_at INTEGER NOT NULL
);

-- 同伴模式：故意不跨服务器重启持久化
CREATE TABLE companion_sessions (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE TABLE companion_participants (
  session_id TEXT NOT NULL REFERENCES companion_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  PRIMARY KEY (session_id, user_id)
);
-- 同伴事件（emoji + 聊天）不入库——只在 WebSocket 广播里活，会话结束就消失
```

计划中：Litestream 每 ~10s 把 DB 文件复制到 R2/B2。同伴事件流量**故意不在**复制的 DB 里——它们设计上就是短暂的。

> 状态（2026-11-13）：Litestream 流式复制仍为计划。每小时 Python SQLite 在线备份已归档数据库、签名密钥与 Compose 配置，保留 168 份。Windows 任务在工作站开机且用户登录时每 30 分钟拉取异机副本。实际备份恢复验收通过；持续在线异地存储与主动告警仍待配置。详见 `docs/operations/README.md`。

### 4.4 鉴权

1. 创始人可选通过 CLI 生成邀请码：`bun scripts/issue-invite.ts --by founder`
2. 用户在扩展里选择 handle；如果开启 invite-only 模式，扩展也会把邀请码 POST 到 `/api/redeem`
3. 服务端创建 `users` 行、在提供邀请码时标记邀请已消费，并返回 JWT-shaped bearer token（`sub=user_id`，`iat`，`exp=+365d`，Ed25519/EdDSA 签名）
4. 扩展把 token 存进 `chrome.storage.local`
5. 后续所有 API 和 WS 连接都带 token，服务端校验签名、过期时间和撤销 cutoff 后把 `user_id` 挂到上下文

可选 GitHub OAuth（P1）叠在上面：`users.github_login` 列通过标准 OAuth 流写入。它是**徽章**，不是登录。bearer token 仍是鉴权凭据。

每条 Lens 的 `anonymous: bool` 字段：服务端记录真实作者，前端在置位时显示为 "Anonymous"。**这不是零知识匿名**——moderation 需要知道谁说了什么。隐私政策必须明说。

当前 beta 的存储边界：

- 扩展把长期 token 存在 `chrome.storage.local`。对小范围 beta 来说可以接受，因为主要风险是 token 丢失和 operator 管理滥用；但它仍然是 bearer secret：谁拿到它，谁就能在过期或 operator 撤销前以该用户身份操作。
- 服务端当前没有 per-device session 或 refresh token。撤销是按用户写入 `token_revocations`，所以撤销一个用户会让所有 `iat` 小于等于撤销 cutoff 的 token 失效。
- WebSocket 新客户端通过 `lumen-token.<token>` subprotocol 加 `lumen.v1` 传 token；旧的 `?token=` 形式只作为 beta 过渡兼容，等客户端都升级后应该移除。
- 公开 Lens 房间现在没有 per-room ACL。任何有效 beta 用户只要知道 room id，就可以拉取该房间 Lens。未来私密聊天室可以独立添加房间成员授权，不需要改变当前公开、页面绑定的 Lens 模型。

### 4.5 部署
发布、VPS 维护、TLS/DNS、证书、OpenResty 或 WebSocket 反代变更，以及生产故障排查，
必须先阅读 [docs/operations/README.md](operations/README.md) 及其链接的运维规范；
本节只记录架构意图，当前主机、证书路径和重启钩子以运维文档为准。

- Hetzner CX22 单机，Falkenstein/Helsinki 机房
- Caddyfile + systemd unit + Bun 二进制 + SQLite 文件
- Litestream 作为单独 systemd unit
-当前 beta 不上 Docker（一个进程一个文件，Docker 是这个量级上的 overhead）
- 出量后的迁移路径：Fly.io

## 5. 扩展

### 5.1 拓扑

```
┌───────────────────────────────────────────────────┐
│  浏览器                                            │
│                                                   │
│   ┌─────────────────────────────────────────┐    │
│   │ Service Worker（单例）                  │    │
│   │  - 1× WS 连接（partysocket）            │    │
│   │  - 房间成员 + presence 聚合             │    │
│   │  - chrome.alarms 25s 心跳               │    │
│   └─────────────────────────────────────────┘    │
│        ▲ port (chrome.runtime.connect)            │
│        │                                          │
│   ┌────┴───────┬───────────────┬──────────────┐  │
│   │ Tab A      │ Tab B         │ Tab C        │  │
│   │ content.ts │ content.ts    │ content.ts   │  │
│   │ + overlay  │ + overlay     │ + overlay    │  │
│   └────────────┴───────────────┴──────────────┘  │
│                                                   │
└───────────────────────────────────────────────────┘
```

### 5.2 关键不变量

> **`chrome.runtime` port 的生死 = 用户在该页面房间的 presence 状态。**

content script 通过 `port = chrome.runtime.connect()` 接到 SW 的瞬间，SW 把这个用户加入对应 URL 的房间。tab 关闭（或导航走，或被 discard）的瞬间，port 的 `onDisconnect` 立即触发，SW 广播 `leave`。**不需要 `beforeunload` 轮询，不需要心跳超时去检测离开**。

### 5.3 Service Worker 生命周期对策

- WebSocket 活跃流量被 Chrome 116+ 视为 keep-alive 信号，空闲房间靠心跳就能压住 SW 不被挂起
- 25s `chrome.alarms` ping 防止对话间隙导致 SW 被回收
- SW 重启后：`chrome.storage.session` 保留房间成员和 last-seen Lens cursor；content script 通过 `chrome.runtime.onStartup` 在 ~100ms 内自动重连 port

### 5.4 为什么不是 Socket.io / Offscreen / Content Script 起 WS

- **Socket.io**：客户端用了 eval 风格代码、假设 `window` 存在；MV3 launch 起就废了，2026 仍然废
- **Offscreen document**：是给 SW 实在做不了的事用的（DOM 解析、音频、剪贴板）。纯 WebSocket 不属于此列；offscreen 多一跳 IPC 没收益
- **WS 在 content script**：每个 tab 一个连接，用户开 5 个同站 tab 就 5 条 WS。否决

## 6. Anchoring（文本锚定）

### 6.1 多 selector 模型

跟随 W3C Web Annotation Data Model。每个 anchor 存三种 selector，恢复时按顺序尝试：

1. `TextPositionSelector` —— DOM 不变时最快
2. `RangeSelector` —— 子树局部变化时还能用
3. `TextQuoteSelector`（带 prefix/suffix 上下文）—— 抗 DOM 改动最强

三个都失败时进入 `orphan`（孤儿）状态，UI 显示"丢了锚点"的可恢复提示。

### 6.2 实现

`@lumen/anchoring` workspace 包用 ~250 行我们自有的 TypeScript 实现 W3C selector，唯一外部依赖是 `approx-string-match`（Bitap，Hypothesis 自己也用的同一原语）。

```ts
import { createAnchor, restoreAnchor } from "@lumen/anchoring";
const anchor = createAnchor(selectionRange);   // -> LensAnchor
const range  = restoreAnchor(savedAnchor);     // -> Range | null
```

恢复顺序：TextPosition → TextQuote（多候选时按 prefix/suffix 打分）→ fuzzy（有界编辑距离）→ orphan。

这是对原"vendor `hypothesis/client/src/annotator/anchoring/`"方案的有意识修订。仔细看那个模块拖进了 hypothesis 内部工具模块、类型定义、PDF.js 集成——这些我们都不需要。按同样的 W3C 模型自己写一份，算法行为一致（fuzzy 共用 `approx-string-match` 原语），代码完全自有。详细理由见 `packages/anchoring/README.md`。

### 6.3 高亮渲染

**不改 DOM**。用 CSS Custom Highlight API：

```ts
const highlight = new Highlight(...ranges);
CSS.highlights.set(`lumen-${lensId}`, highlight);
```

样式通过注入的 `::highlight(lumen-{id}) { background: ... }` 写。2026 浏览器支持：Chrome 105+、Safari 17.2+、Firefox 140+（Interop 2026 重点项）。

为什么这件事重要：把选中文字 wrap 在 `<mark>` 里会改 DOM，SPA 重 reconcile 会抹掉你的 wrap，自己存的 anchor offset 也会因为 wrap 改了文本而漂移。Custom Highlight API 完全跳过这一类——DOM 没动，高亮纯粹是渲染层的覆盖。

### 6.4 暂不做的 anchoring 特性

- PDF anchoring（要靠 PDF.js 的 text layer；v3 之前不做）
- 跨 iframe 选区
- Shadow DOM 内部
- Canvas/SVG 内容
- 视频时间戳
- 语义 / embedding 锚定（2026 没有可用的开源工业级方案）

## 7. 冷启动：异步累积 + 可选同伴模式 + 阅读模式

早期想到的"制造并发"（定时群体共读 + 时移飘动弹幕）对**阅读这件事是错的形状**。阅读是个人化的、节奏化的、可以中断的；强迫一群人在固定时间点同时打开同一篇文章会产生 Twitch 直播聊天间的动态，跟阅读冲突；满屏飘动的文字主动打扰用户来这里要做的事。

真实的冷启动模型是三层，**形态是卡片，不是飘动 UI**。

### 7.1 异步累积是底座

Lens 卡片是持久的、署名的、带时间戳的。它们永久挂在 URL 上。当一个用户打开一个过去一个月里被前面访客留下了 8 张卡片的页面时，这个页面**已经感觉有人来过**——不是因为现在有人在，而是因为以前有人来过，他们留下了有用或有趣的东西。

这更接近 StackOverflow 的累积模型，而不是 Twitch 的并发模型。**对长尾页面天然友好**：每周只有一个读者的页面，仍然会随时间长出一层。

第一条评论的问题（空页面是死页面）由 **founder + 早期用户在自己关心的页面上手工播种**解决。**没有 AI 播种**（理由见 §10）。

### 7.2 同伴模式（可选实时匹配）

用户在阅读时如果想要陪伴，**点击页面覆盖层上的"搜寻同伴"按钮**。服务端把他们和当前在同一房间（规范化 URL）且按钮也开着的其他用户配对。交互分两层：

- **扔表情**（默认、轻量）：参与者点表情按钮，单个 emoji 短暂飘到页面边缘。最低门槛，无需打字。
- **聊天层**（toggle）：可切换的小型临时聊天面板，输入文字。

**会话是 session 级的**：tab 关闭或按钮关闭即结束。**同伴交流和 Lens 层是独立的**——不会自动晋升为 Lens。如果一段交流值得变成 Lens，**用户自己显式创建**。

按钮永远是 opt-in。**默认状态是独自阅读**。从不点按钮的用户**永远不会出现在任何同伴匹配中**。

服务端：同伴事件走 `roomId:companion` 子频道。事件**不入库**（见 §4.3）。

### 7.3 阅读模式（用户控制的"音量"）

每个用户都有一个当前的"阅读模式"——对自己当下想要多少社交信号的声明。三档预设：

- **安静（默认）**：标记最少；只有 featured + saved + author=friend 的 Lens 会出现。**页面读起来几乎和原版一样**。新用户默认这个，避免第一印象被淹没。
- **思考**：显示 `{question, knowledge, challenge}` 类型；隐藏纯笑话/反应/投票。**深读时用**。
- **火力全开**：显示所有——包括热评、笑话、投票。

模式按用户存，落在 `chrome.storage.local`，同步到服务端 `user_preferences.reading_mode`。**按站点 override 和自定义 tag 过滤集都是 P1**。

**过滤是客户端在服务端返回的完整 Lens 列表上做的**。服务端返回房间所有 Lens；扩展隐藏当前模式排除掉的。这让服务端简单、用户切模式无需重新拉、也能轻易做"被 Quiet 模式隐藏了 3 条"的 badge。

Tag 是底层字段，模式是 tag + type 上的预设。常用 tag 类别在 `packages/schema/src/index.ts` 文档里。

### 7.4 飘动弹幕——推迟、低优先级

Niconico 风格的滚动飘进的 ghost 评论在调研里很有吸引力，但实践中**打扰阅读**。它推迟到 **MVP 后的 opt-in 扩展功能**，不是核心体验。**如果上线，必须放在用户显式开关后面**，且大概率只在"火力全开"模式里出现。**它永远不会成为社交层的默认形式**。

## 8. 身份与鉴权模型

| 层 | 必填？ | 存储 | 显示 |
|---|---|---|---|
| 邀请码 | 加入时必填 | 一次性，标记已消费 | 不显示 |
| Bearer token | 每次请求必带 | `chrome.storage.local` | 不显示 |
| Handle | 必填，半实名 | `users.handle` | 永远显示 |
| GitHub 关联 | 可选（P1） | `users.github_login` | 作为徽章显示 |
| 单条 Lens 的 `anonymous` flag | 可选 | `lenses.anonymous` | 置位时作者显示为 "Anonymous" |

匿名是 **moderation-aware**：服务端仍然知道每条 Lens 是谁写的。隐私政策必须写明这件事。**想要不可关联匿名的人不是当前 beta 的目标用户。**

## 9. 架构对抗的失败模式

| 失败 | 检测 | 应对 |
|---|---|---|
| 笔记本休眠 / 网络切换 | 应用层 5s 超时 ping、`navigator.onLine`、`chrome.idle.onStateChanged` | 强关 WS + 重连；按 cursor 补传遗漏 Lens |
| Service Worker 被挂起/重启 | `chrome.runtime.onStartup` + port `onDisconnect` | ~100ms 内重新握手；为活跃 tab 重新订阅房间 |
| 服务端 presence 鬼影（客户端静默死亡） | 服务端 45s 心跳超时 | 把用户从房间踢出，广播 leave |
| Anchor 完全找不回（DOM 大改） | 三种 selector 全失败 | Lens 标记为 `orphan`，提示用户重新锚定 |
| 同伴模式没人匹配 | 服务端返回 `match: empty` | UI 显示"现在没别人在，但门留着"，软取消；可选：之后 N 分钟内有人开门时自动通知 |
| 阅读模式隐藏了重要 Lens | 隐藏数量 badge | 提示"被 Quiet 模式隐藏了 N 条"，一键升级模式 |
| Lens 创建竞态 | 服务端是单写者（SQLite） | append-only 不需要冲突解决，last-write-wins 即可 |
| 邀请群里出现坏人 | token 撤销表 | `/admin/revoke <user>` 把对应所有 token 作废 |
| SQLite 文件丢失 | Litestream 流式复制（计划中） | 目标 RPO ~10s，从 R2 恢复。流式复制尚未实现。每小时 SQLite/密钥在线归档及有条件的 Windows 异机拉取已部署；恢复流程与可用性限制见 `docs/operations/README.md`。 |

## 10.当前 beta 明确**不**做

MVP 范围内：

- AI 自动 marker / AI 自动解释段落
- 可见的 AI 作者 Lens（AI 只能作为用户主动调用的 draft 助手）
- **可见的飘动弹幕层**（推迟到 MVP 后的 opt-in 扩展功能；卡片才是主形态）
- **定时群体共读活动**（opt-in 同伴模式覆盖了同步用例）
- 知识图谱 / canonical 知识节点系统
- Skill tree UI（可以悄悄记信号到 DB，**不要任何用户可见的界面**）
- 声誉系统 / karma / 公开榜单
- Prism 中的 Atlas / 3D 展厅 / Toy Project 工坊等模块
- 浏览器 app shell
- 跨浏览器打包（当前 beta 只支持 Chrome）
- 公开声誉投票 / "merge PR 进 canonical 知识"
- 实时音视频房间
- Mobile

**这上面任何一项出现在这份清单里，就意味着"在当前 beta 假设被验证之前都不做"。** 4 周浸泡成功了或许给 v3 留出余地，失败了说明前提需要先改，那时候做这些也没意义。

## 11. 文件布局（计划）

```
lumen/
├── CLAUDE.md                      给 AI 助手的入门
├── README.md
├── package.json                   workspace 根
├── docs/
│   ├── ARCHITECTURE.md            本文档
│   ├── PROJECT_OVERVIEW.md
│   ├── Chat.md                    原始构想（保留）
│   ├── product/lens-design.md
│   ├── mvp/lumen-mvp-plan.md
│   ├── research/seed-webpages.md
│   └── technical/lens-anchoring.md
├── apps/
│   ├── extension/                 MV3 扩展（Vite + React + TS）
│   └── server/                    Bun 后端
├── packages/
│   ├── schema/                    共享类型（Lens、User 等）
│   ├── anchoring/                 W3C selectors + `approx-string-match`
│   └── lens-ui/                   共享 React 组件（P1 后期）
├── scripts/
│   ├── issue-invite.ts            生成邀请码的 CLI
│   └── canonicalize-url.ts        URL 规范化（扩展也用同一份）
└── infra/
    ├── Caddyfile
    ├── lumen.service              systemd unit
    └── litestream.yml
```

## 12. 库引用附录

| 工具 | 仓库 / 文档 | 最近活跃确认 |
|---|---|---|
| Bun | https://bun.sh | 2026-Q1 |
| partysocket | https://github.com/partykit/partykit/tree/main/packages/partysocket | 2026-Q1 |
| approx-string-match | https://www.npmjs.com/package/approx-string-match | stable |
| hypothesis/client anchoring（参考，未 vendor） | https://github.com/hypothesis/client/tree/main/src/annotator/anchoring | `@lumen/anchoring` 的灵感来源 |

## 13. 视觉识别（扩展）

产品面向年轻开发者，视觉目标是 **被注视时丰富，未被注视时隐形**。动画和几何点缀只出现在 lumen 自己的元素上（卡片、marker、浮层）——**绝不出现在文章正文里**。

### 13.1 调色

| 颜色 | Hex | 角色 |
|---|---|---|
| 深紫 | `#4a1a7a` | 主体 chrome——边框、文字、虚线下划线 marker |
| 紫 | `#8b5cf6` | Bloom 主色（约 45% 的色块） |
| 深紫变体 | `#7c3aed` | Bloom 次色（约 20%） |
| 琥珀 | `#f59e0b` | live / active 重点色（约 35%） |

### 13.2 形态（视觉重量从低到高）

| 元素 | 视觉 | 实现 |
|---|---|---|
| Marker | 选中文字下方的虚线下划线 + 极淡背景 | CSS Custom Highlight API；不动 DOM |
| Orb | 右下圆角 pill：lens 数 + presence dot + hidden/orphan 角标 | React，fixed 定位 |
| Popovers（Card、Composer、InfoPanel、CreateButton） | 白色卡片 + 柔阴影 | React，fixed 定位，`lumen-appear` 入场 |
| Bloom 色块 | SVG 原语（圆、三角、旋转方块、十字、弧） | React，fixed 在视口里，`lumen-bloom` 关键帧 |

### 13.3 动画语言

- **Popover 入场**：`lumen-appear` —— 4px 上滑 + 淡入，180ms，`cubic-bezier(0.2, 0.8, 0.2, 1)`
- **Bloom**：`lumen-bloom` —— 720ms，`cubic-bezier(0.16, 1, 0.3, 1)`（先冲后缓）
- **所有关键帧动画都被** `@media (prefers-reduced-motion: reduce)` **关闭**——不可妥协
- **z-index 纪律**：bloom 层比 popover 低 1，让色块看起来"从卡片背面冒出来"

### 13.4 Bloom 触发点（仅在以下两处）

- **card-open**：`LensCard` mount 时 → `makeBloomSpec(rect, "card-open")` 从卡片轮廓的 ~12 个随机点位发射。从顶边开始、按 top → right → bottom → left 顺时针流过去，总跨度 ~190ms。每个色块的 kind / color / fill / size / rotation 都是 per-emission 随机的，每次打开视觉都不一样。
- **marker**：WebSocket 的 `lens_created` 到达 + `restoreAnchor` 成功 → 4 个小色块从 marker 顶边弹出，~140ms 内完成。

考虑过但 MVP 不做的触发点：
- *publish 确认* —— 自己 publish 后的 WS 回声会触发 marker bloom，相当于已经覆盖。
- *scroll-into-view* —— 一个页面 10–20 个 marker 时太吵；以后可以加 rate limit 重新考虑。

### 13.5 可调旋钮

在 `apps/extension/src/shapes.tsx`：
- `SPREAD`（默认 55）—— 每个色块从发射点飞行的基础像素
- `TOP_N` / `BOTTOM_N` / `SIDE_N` —— 各边发射点数量
- `makeBloomSpec` 内的 delay 常量 —— 控制 stagger 节奏
- `pickColor` / `pickOutlined` 概率 —— 色彩和实心/线框混合比例

在 `apps/extension/src/styles.css`：
- `lumen-bloom` 时长（默认 720ms）
- `lumen-appear` 时长（默认 180ms）
- 缓动函数

CSS 通过 `?inline` 被打入 content script bundle —— **改 CSS 需要重新打包**，不是单纯刷样式表。开 dev server（`bun run dev:extension`）会自动重打，tab F5 即可生效。

### 13.6 暂未实现的视觉方向

- **边框描绘**（"B 方案"）—— 卡片打开时通过 SVG `stroke-dashoffset` 把边框画一遍，~450ms。更建筑感，粒子运动量更少。
- **常态微动**（"C 方案"）—— 卡片打开后 2–3 个色块在卡片周围低频缓慢漂移（20s 周期）；限制在 Full 阅读模式以保持"克制"。
- **等宽数字字体** —— orb 数字、type pill、ref chip 的 lens id 用 `JetBrains Mono` 之类。body 内容保持 sans（是用户写的话，不是 UI）。
| Caddy | https://caddyserver.com | 2026-Q1 |
| Litestream | https://litestream.io | 2026-Q1 |
| CSS Custom Highlight API（MDN） | https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API | Interop 2026 |
| W3C Web Annotation Data Model | https://www.w3.org/TR/annotation-model/ | 2017 起为 REC |
| ClearURLs 规则（URL 规范化） | https://github.com/ClearURLs/Rules | 活跃 |


## 14. 深模块与纵向职责归属

lumen 采用以领域为中心的深模块，避免在整个项目中堆叠浅层技术分层。深模块拥有明确的领域边界，
包括数据模型、不变量、校验、用例和测试，并向调用方暴露小而稳定的接口。目录结构是职责归属的结果，
模块应隐藏实现选择，让调用方依赖稳定契约；不要创建仅转发调用的 manager、service 或 adapter。

### 模块规则

- 每个领域模块拥有自己的领域数据和不变量。
- HTTP、MCP、CLI 和 React 组件是适配层，不重复领域规则，也不写入其他模块的私有状态。
- 跨模块调用通过公开入口，不依赖内部文件路径。
- 共享包保持小巧、依赖轻量；不是每个辅助函数都需要独立模块。
- 按领域和变化频率纵向组织功能代码，不只按 controller/service/repository 类型分层。
- 优先生成索引和投影，避免重复维护可变状态。
- 公开契约仍然有效时，模块内部更换持久化、渲染或传输方式不应要求调用方同步修改。

### 数据密集型模块

对于包含独立实体、笔记、历史记录或资源的集合，可采用索引加实体目录的布局：

```text
module/
  index.json                  # 生成的概览与位置索引
  entities/<id>/
    entity.json               # 实体的权威结构化数据
    note.md                   # 按需保留的人类可读上下文
    assets/                   # 实体拥有的辅助资源
  repository.ts               # 存储边界
  export.ts                   # 生成投影
```

索引用于浏览与导航，不是完整的事实来源；实体文件拥有结构化事实。调用方通过 repository 或领域 API 访问，
使 JSON、SQLite 等持久化选择的变化不会泄漏到应用其他部分。完整模块的职责归属不意味着在同一文件混合领域逻辑、
IO、UI 与传输；这种布局只适用于需要它的数据实体，不是全项目的目录规范，也不应据此迁移无关功能。

### Roadmap 参考实现

```text
docs/roadmap.json                       # 生成的概览索引
docs/roadmap/features/<id>/feature.json # 功能的权威数据源
docs/roadmap/features/<id>/note.md      # 深入上下文
```

本地 REST 与 MCP 共用同一 roadmap 数据层，可以读写功能，但不各自维护规则，也不手工同步索引。
roadmap.md 是供 agent 阅读的生成投影，HTML 页面是渲染投影。
领域逻辑独立于 IO、UI 和传输，完整的职责归属不要求把这些实现混在同一文件。

Roadmap 的 model 负责校验，store 负责写入与锁，projection 负责格式化，
HTTP/MCP 负责协议。既有 ID、功能上下文和本地预览入口保持不变，概览改为生成投影。
剩余权衡是文件系统的简单性与事务持久性：功能文件原子写入，
但索引和 Markdown 的重建依靠可恢复性，并非跨文件事务。

### 边界检验

引入模块前先问：

1. 它是否拥有真实的领域不变量或数据边界？
2. 它能否暴露小而稳定的公开接口？
3. 它是否隐藏了原本会扩散到多个调用方的变化？
4. 它能否独立测试？
5. 它是否降低耦合，而不是增加转发层？

如果多数答案是否定的，先把代码留在本地，直到出现有意义的边界。
