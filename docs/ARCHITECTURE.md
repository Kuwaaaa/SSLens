# lumen Architecture

Date: 2026-04-26
Status: Architecture decision record for current beta

## 1. Why this doc exists

The 0.x prototype (now archived as a sibling) proved we could inject markers into real webpages. It did not prove anything about the actual product hypothesis: that an entertainment-substrate UGC layer makes long-tail web pages feel inhabited.

current beta is being rebuilt to validate that hypothesis with a small invite-only beta. This document captures the architectural decisions made before code is written, so future contributors (human or AI) do not have to re-derive them.

## 2. North star

The current beta MVP succeeds when, after ~4 weeks of free-form usage by the invited cohort:

- At least 3 invited users are still actively creating Lens (not just reacting) in week 4
- At least one allowlisted page has accumulated a Lens layer with multiple authors and at least one inter-Lens reference
- The dominant qualitative feedback is some form of "I want to keep this on"

Everything in this architecture exists to support that accumulation. Anything that does not contribute is deferred.

## 3. Stack at a glance

| Layer | Choice | One-line reason |
|---|---|---|
| Runtime (server) | Bun | Fast TS, batteries-included, less config |
| WebSocket (server) | Bun built-in (`ws.subscribe` topics) | Per-URL pub/sub primitive built in |
| DB | SQLite via `bun:sqlite` | One file, microsecond latency, fits the scale |
| TLS / proxy | Caddy 2 | Auto Let's Encrypt, 5-line config |
| Host | Hetzner CX22 | 鈧?.5/mo for 2vCPU/4GB/40GB, 20TB traffic |
| Auth | EdDSA-signed bearer token from handle/invite redemption | No accounts, no passwords |
| Backup | Litestream 鈫?R2 (planned) | Streaming SQLite replication. NOT yet implemented 鈥?see `docs/features/beta-ops-hardening.md`. Current baseline is hourly WAL-safe archives plus workstation off-box pulls; see operations for availability limits. |
| Extension framework | Vite + MV3 + React + TypeScript | Carry over from 0.x |
| WS client (extension) | partysocket | ~3KB reconnecting WS, MV3-safe |
| Anchoring | `@lumen/anchoring` (W3C selectors + `approx-string-match`) | ~250 LOC owned in-tree, three-layer restore (position 鈫?quote 鈫?fuzzy) |
| Highlight rendering | CSS Custom Highlight API | No DOM mutation, no React fights |

Estimated monthly cost for 100 users: **~$8**.

## 4. Backend

### 4.1 Process model

A single Bun process serves both HTTP (REST for Lens CRUD, history fetch, invite token mint) and WebSocket (presence, Lens broadcast, companion-session events). Caddy fronts it on port 443 and reverse-proxies. systemd keeps it alive.

### 4.2 Per-URL rooms

Each connected client is in exactly one room at a time, keyed by `room_id = SHA256(canonical_url)` where canonicalization strips:

- `utm_*`, `fbclid`, `gclid`, `ref`, `mc_eid` and other known tracking params (use the `clear-urls` rule list as source of truth)
- the URL fragment (`#section-2`)
- trailing slashes
- normalized to lowercase host

Hashing is for **privacy + fixed length**, not collision avoidance 鈥?64 hex characters give us a stable opaque key without leaking which URL the user is reading.

Bun's built-in `ws.subscribe(roomId)` / `server.publish(roomId, payload)` is the pub/sub primitive. Companion sessions get a sub-channel like `roomId:companion`. No external broker.

### 4.3 Persistence

SQLite WAL mode. Schema (initial cut):

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,           -- ulid
  handle TEXT NOT NULL UNIQUE,
  github_login TEXT,             -- optional, for badge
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
  room_id TEXT NOT NULL,         -- SHA256 of canonical URL
  url TEXT NOT NULL,             -- canonical URL itself, stored for display
  author_id TEXT NOT NULL REFERENCES users(id),
  anonymous INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL,            -- quick | fun | question | poll | knowledge | challenge | spoiler
  tags TEXT NOT NULL DEFAULT '[]',  -- json array of strings
  body TEXT NOT NULL,            -- Markdown; supports [[lens:id]] / [[url:...]]
  refs TEXT NOT NULL DEFAULT '[]',  -- json array of LensRef (extracted from body)
  anchor TEXT NOT NULL,          -- json blob of selector array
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
  reading_mode TEXT NOT NULL DEFAULT 'quiet',  -- quiet | thinking | full
  per_site_overrides TEXT NOT NULL DEFAULT '{}',  -- P1
  custom_tag_filters TEXT NOT NULL DEFAULT '[]', -- P1
  updated_at INTEGER NOT NULL
);

-- Companion mode: ephemeral, not durable across server restart by design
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
-- Companion events (emoji + chat) are NOT persisted 鈥?they live only in the
-- WebSocket broadcast and are gone when the session ends.
```

Planned: Litestream replicates the DB file to R2/B2 every ~10s. Companion event traffic is intentionally *not* in the replicated DB 鈥?it's ephemeral by design.

> Status (2026-11-13): Litestream streaming replication remains planned. Hourly Python SQLite online backups now archive database, signing keys and Compose configuration, retaining 168 snapshots. A Windows task pulls off-box copies every 30 minutes while the workstation/user session is online. Actual restore acceptance passed; always-on offsite storage and push alerting remain open. See `docs/operations/README.md`.

### 4.4 Auth

1. Founder optionally generates an invite code via CLI: `bun scripts/issue-invite.ts --by founder`
2. User chooses a handle in the extension; if invite-only mode is enabled, the extension also POSTs the invite code to `/api/redeem`
3. Server creates a `users` row, marks the invite consumed when one was supplied, and returns a JWT-shaped bearer token (`sub=user_id`, `iat`, `exp=+365d`, signed with Ed25519/EdDSA)
4. Extension stores token in `chrome.storage.local`
5. All API and WS connections include token; server verifies the signature, expiry, and revocation cutoff, then attaches `user_id` to context

Optional GitHub OAuth (P1) is layered on top: a `users.github_login` column populated via standard OAuth flow. It is a **badge**, not a login. The bearer token remains the auth credential.

Per-Lens `anonymous: bool` flag: server records true author, client renders as "Anonymous" when set. This is **not zero-knowledge anonymity** 鈥?moderation requires us to know who said what. The privacy policy must say so plainly.

Current beta storage boundary:

- The extension stores the long-lived token in `chrome.storage.local`. This is acceptable for the small beta while the main risks are lost tokens and operator-managed abuse, but it means the token is a bearer secret: whoever obtains it can act as that user until expiry or operator revocation.
- The server does not keep per-device sessions or refresh tokens. Revocation is per user through `token_revocations`, so revoking a user invalidates all tokens whose `iat` is at or before the revocation cutoff.
- WebSocket clients send the token as a `lumen-token.<token>` subprotocol plus `lumen.v1`; the older `?token=` form remains only as a temporary beta fallback and should be removed once all clients have upgraded.
- Public Lens rooms currently have no per-room ACL. Any valid beta user may fetch Lens for a known room id. Future private chat rooms can add room membership authorization independently without changing the public page-bound Lens model.

### 4.5 Deployment

This section describes the intended small-server architecture. The current
public beta deployment details and operational gates are maintained in
[`docs/operations/README.md`](operations/README.md) and
[`docs/project-status.md`](project-status.md). Read those documents before any
release, VPS maintenance, TLS change, or WebSocket proxy change.

- Small single-host deployment with a Bun + SQLite server
- A reverse proxy terminates HTTPS and preserves WebSocket Upgrade headers
- A process supervisor or container keeps the server running
- Hourly WAL-safe recovery archives and workstation off-box pulls are installed;
  Litestream/always-on offsite storage remains planned (see operations limits)
- Fly.io is a possible graduation path if one host is no longer sufficient

The deployed host, proxy implementation, certificate paths, and restart hooks
are environment-specific. Do not infer them from this architecture section;
follow the current operations documentation.
## 5. Extension

### 5.1 Topology

```
鈹屸攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹?
鈹? Browser                                          鈹?
鈹?                                                  鈹?
鈹?  鈹屸攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹?   鈹?
鈹?  鈹?Service Worker (singleton)              鈹?   鈹?
鈹?  鈹? - 1脳 WS connection (partysocket)       鈹?   鈹?
鈹?  鈹? - room membership + presence aggregator鈹?   鈹?
鈹?  鈹? - chrome.alarms 25s heartbeat          鈹?   鈹?
鈹?  鈹斺攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹?   鈹?
鈹?       鈻?port (chrome.runtime.connect)            鈹?
鈹?       鈹?                                         鈹?
鈹?  鈹屸攢鈹€鈹€鈹€鈹粹攢鈹€鈹€鈹€鈹€鈹€鈹€鈹攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹? 鈹?
鈹?  鈹?Tab A      鈹?Tab B         鈹?Tab C        鈹? 鈹?
鈹?  鈹?content.ts 鈹?content.ts    鈹?content.ts   鈹? 鈹?
鈹?  鈹?+ overlay  鈹?+ overlay     鈹?+ overlay    鈹? 鈹?
鈹?  鈹斺攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹粹攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹粹攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹? 鈹?
鈹?                                                  鈹?
鈹斺攢鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹?
```

### 5.2 Load-bearing invariant

> **The lifecycle of a `chrome.runtime` port = the user's presence in that page's room.**

When a content script connects to the SW via `port = chrome.runtime.connect()`, the SW joins that user to the URL's room. When the tab closes (or navigates away, or is discarded), the port's `onDisconnect` fires immediately and the SW broadcasts `leave`. No `beforeunload` polling, no heartbeat-timeout dance for departure detection.

### 5.3 Service worker lifecycle survival

- Active WS traffic counts as keep-alive (Chrome 116+), so an idle room holds the SW alive via heartbeat
- 25s `chrome.alarms` ping prevents idle-suspension during conversational lulls
- On SW restart: `chrome.storage.session` retains room membership and last-seen Lens cursor; content scripts auto-reconnect their port within ~100ms via `chrome.runtime.onStartup`

### 5.4 Why not Socket.io / offscreen / content-script-WS

- **Socket.io**: client lib uses `eval`-style code paths and assumes `window`; broken in MV3 since manifest v3 launched. Unchanged in 2026.
- **Offscreen document**: needed for things requiring DOM (audio, WebRTC, clipboard) that SWs cannot do. Pure WebSocket is not one of those things; offscreen adds an IPC hop with no benefit.
- **WS in content script**: one connection per tab. 5 tabs on the same domain = 5 connections. Rejected.

## 6. Anchoring

### 6.1 Multi-selector model

Following the W3C Web Annotation Data Model. Each anchor stores three selectors and tries them in this order on restore:

1. `TextPositionSelector` 鈥?fastest when DOM is unchanged
2. `RangeSelector` 鈥?fast when only specific subtree changed
3. `TextQuoteSelector` (with prefix/suffix context) 鈥?most resilient

If all three fail, the Lens enters `orphan` state and surfaces a "lost its anchor" UI affordance.

### 6.2 Implementation

The `@lumen/anchoring` workspace package implements the W3C selectors in ~250 LOC of TypeScript we own, with `approx-string-match` (Bitap; the same primitive Hypothesis uses) as the only npm dep.

```ts
import { createAnchor, restoreAnchor } from "@lumen/anchoring";
const anchor = createAnchor(selectionRange);   // -> LensAnchor
const range  = restoreAnchor(savedAnchor);     // -> Range | null
```

Restore order: TextPosition 鈫?TextQuote (prefix/suffix tie-breaking when multiple matches) 鈫?fuzzy (bounded edit distance) 鈫?orphan.

This is a deliberate revision from the original "vendor `hypothesis/client/src/annotator/anchoring/`" proposal. On closer inspection that module pulls in hypothesis-internal utilities, type definitions, and PDF.js integration we don't need. A clean implementation following the same W3C model gives us the same algorithmic behavior (fuzzy matching uses the shared `approx-string-match` primitive) with code we own outright. Full rationale in `packages/anchoring/README.md`.

### 6.3 Highlight rendering

**No DOM mutation.** Use the CSS Custom Highlight API:

```ts
const highlight = new Highlight(...ranges);
CSS.highlights.set(`lumen-${lensId}`, highlight);
```

Style via `::highlight(lumen-{id}) { background: ... }` in injected CSS. Browser support as of 2026: Chrome 105+, Safari 17.2+, Firefox 140+ (Interop 2026 focus).

Why this matters: wrapping selected text in `<mark>` mutates the DOM. SPAs reconcile and erase the wrap. Anchoring offsets shift because *we* changed the text. Custom Highlight API skips all of that 鈥?the DOM is untouched, the highlight is purely a render-layer overlay.

### 6.4 Deferred anchoring features

- PDF anchoring (use PDF.js text layer integration; not before v3)
- Cross-iframe selections
- Shadow DOM internals
- Canvas/SVG content
- Video timestamps
- Semantic/embedding-based anchoring (no production-grade open-source option in 2026)

## 7. Cold start: async accumulation + opt-in companion mode + reading modes

The earlier instinct to manufacture concurrency (scheduled cohort co-reads + animated time-shifted danmaku) was wrong-shaped for a reading product. Reading is personal, paced, interruptible. Forcing a cohort onto the same essay at the same hour creates Twitch-chat dynamics that fight against reading; floating text across the page actively interrupts what users are there to do.

The real cold-start model is three layers, and the form is **cards, not floating UI**.

### 7.1 Async accumulation as the substrate

Lens cards are persistent, signed by handle, dated. They live on a URL forever. When a user opens a page that has accumulated 8 cards from past visitors over the last month, the page already feels inhabited 鈥?not because anyone is there now, but because people have been there before, and they left something useful or funny.

This is closer to StackOverflow's accretive model than to Twitch's concurrent model. It is long-tail compatible: even a page with one reader per week grows over time.

The first-comment problem (an empty page is a dead page) is solved by **founder + early users seeding pages they personally care about, by hand**. There is no AI seeding (see 搂10).

### 7.2 Companion mode (opt-in real-time matching)

When a user wants company while reading, they click a "Find companion" (鎼滃鍚屼即) button in the page overlay. The server matches them with anyone else on the same room (canonicalized URL) whose button is currently on. The interaction has two layers:

- **Emoji toss** (default, ambient): participants throw single emoji that briefly appear floating on the page edges. Lowest-friction, no typing.
- **Chat layer** (toggle): a small ephemeral chat panel for typed messages.

Sessions are session-scoped: closing the tab or toggling the button off ends participation. **Companion exchanges are independent of the Lens layer** 鈥?they do not auto-promote into Lens. If a particularly good exchange should become a Lens, the user creates one explicitly.

The button is always opt-in. Default state is solo reading. **A user who never clicks the button never appears in any companion match.**

Server-side: companion events flow through `roomId:companion` sub-channel. Events are not persisted (see 搂4.3).

### 7.3 Reading modes (user-controlled volume)

Each user has a current "reading mode" 鈥?a declaration of how much social signal they want right now. Three presets:

- **Quiet (default)**: minimal markers; only featured + saved + author=friend Lens render. The page reads almost like the original. This is the default for new users so first impression isn't overwhelming.
- **Thinking**: show types `{question, knowledge, challenge}`; hide pure jokes / reactions / polls. For deep reading.
- **Full**: show everything 鈥?including hot takes, jokes, polls.

The mode is per-user, persisted in `chrome.storage.local` and mirrored to the server (`user_preferences.reading_mode`). Per-site overrides and custom tag filter sets are P1.

**Filtering is client-side over the full Lens list returned by the server.** The server returns all room Lens; the extension hides what the active mode excludes. This keeps the server simple, lets users switch modes instantly with no refetch, and makes a hidden Lens count badge trivial to surface ("3 hidden by Quiet mode").

Tags are the underlying field. Modes are presets over tags + types. Conventional tag categories are documented in `packages/schema/src/index.ts`.

### 7.4 Floating danmaku 鈥?deferred, low-priority

The Niconico-style ghost comments animating in on scroll were attractive in research but interrupt reading in practice. They are deferred to **post-MVP, opt-in extension feature**, not part of the core experience. If they ever ship, they ship behind a user-explicit toggle and probably only inside `Full` reading mode. They will not be the default form of the social layer.

## 8. Identity & auth model

| Layer | Required? | Stored | Display |
|---|---|---|---|
| Invite code | Required to join | one-time, marked consumed | not displayed |
| Bearer token | Required for every request | `chrome.storage.local` | not displayed |
| Handle | Required, semi-real | `users.handle` | always |
| GitHub login | Optional (P1) | `users.github_login` | as a badge |
| Per-Lens `anonymous` flag | Optional | `lenses.anonymous` | toggles author display to "Anonymous" |

Anonymity is **moderation-aware**: the server still knows who wrote each Lens. The privacy policy must state this. Anyone wanting unlinkable anonymity is the wrong audience for current beta.

## 9. Failure modes the architecture is designed against

| Failure | Detection | Response |
|---|---|---|
| Laptop sleep / network change | App-layer ping with 5s timeout; `navigator.onLine`; `chrome.idle.onStateChanged` | Force WS close + reconnect; replay missed Lenses since cursor |
| Service worker suspended / restarted | `chrome.runtime.onStartup` + port `onDisconnect` | Re-handshake within ~100ms; re-subscribe to active tab's room |
| Server presence ghost (client died silently) | 45s heartbeat timeout server-side | Drop user from room, broadcast leave |
| Anchor unrecoverable (DOM heavily changed) | All 3 selectors fail | Mark Lens `orphan`; surface re-anchor affordance |
| Companion mode finds no one | Server returns `match: empty` | UI shows "no one else here right now, leaving the door open" with soft cancel; auto-notify if someone else opts in within next N minutes |
| Reading mode hides important Lens | Lens count badge | Show "N hidden by Quiet mode" affordance for one-tap upgrade |
| Concurrent Lens creation race | Server is single writer (SQLite) | Last-write-wins is fine; no conflict resolution needed for append-only |
| Bad actor in invite group | Token revocation table | `/admin/revoke <user>` invalidates all their tokens |
| SQLite file loss | Litestream streaming replication (planned) | Target RPO ~10s / restore from R2. Streaming replication is not implemented. Hourly online SQLite/key archives and conditional Windows off-box pulls are deployed; see `docs/operations/README.md` for recovery and availability limits. |

## 10. What current beta explicitly will NOT build

In MVP scope:

- AI auto-marker / AI explanation of paragraphs
- Visible AI-authored Lens (AI as draft assistant only, never as default visible commenter)
- **Visible floating danmaku layer** (deferred to post-MVP opt-in extension; cards are the primary form)
- **Scheduled cohort co-read events** (opt-in companion mode covers the synchronous case)
- Knowledge graph / canonical knowledge node system
- Skill tree UI (track signals in DB silently if useful, but no UI)
- Reputation system / karma / public leaderboards
- Prism modules such as Atlas / 3D showroom / Toy Project workshop
- Browser app shell
- Cross-browser packaging (Chrome only for current beta)
- Public reputation voting / "merging PRs to canonical knowledge"
- Real-time voice/video rooms
- Mobile

If a feature is here, it is **deferred until after the current beta hypothesis is validated**. A successful 4-week soak may justify some of these for v3; an unsuccessful one means the premise needs to change before any of these matter.

## 11. File layout (planned)

```
lumen/
鈹溾攢鈹€ CLAUDE.md                      onboarding for AI assistants
鈹溾攢鈹€ README.md
鈹溾攢鈹€ package.json                   workspace root
鈹溾攢鈹€ docs/
鈹?  鈹溾攢鈹€ ARCHITECTURE.md            this file
鈹?  鈹溾攢鈹€ PROJECT_OVERVIEW.md
鈹?  鈹溾攢鈹€ Chat.md                    original conception (preserved)
鈹?  鈹溾攢鈹€ product/lens-design.md
鈹?  鈹溾攢鈹€ mvp/lumen-mvp-plan.md
鈹?  鈹溾攢鈹€ research/seed-webpages.md
鈹?  鈹斺攢鈹€ technical/lens-anchoring.md
鈹溾攢鈹€ apps/
鈹?  鈹溾攢鈹€ extension/                 MV3 extension (Vite + React + TS)
鈹?  鈹斺攢鈹€ server/                    Bun backend
鈹溾攢鈹€ packages/
鈹?  鈹溾攢鈹€ schema/                    shared types (Lens, User, Anchor, etc.)
鈹?  鈹溾攢鈹€ anchoring/                 W3C selectors + `approx-string-match`
鈹?  鈹斺攢鈹€ lens-ui/                   shared React components (later, P1)
鈹溾攢鈹€ scripts/
鈹?  鈹溾攢鈹€ issue-invite.ts            CLI to mint invite codes
鈹?  鈹斺攢鈹€ canonicalize-url.ts        URL normalization (also used by extension)
鈹斺攢鈹€ infra/
    鈹溾攢鈹€ Caddyfile
    鈹溾攢鈹€ lumen.service              systemd unit
    鈹斺攢鈹€ litestream.yml
```

## 12. Library appendix (for reference)

| Tool | Repo / docs | Last verified active |
|---|---|---|
| Bun | https://bun.sh | 2026-Q1 |
| partysocket | https://github.com/partykit/partykit/tree/main/packages/partysocket | 2026-Q1 |
| approx-string-match | https://www.npmjs.com/package/approx-string-match | stable |
| hypothesis/client anchoring (reference, not vendored) | https://github.com/hypothesis/client/tree/main/src/annotator/anchoring | inspiration for `@lumen/anchoring` |

## 13. Visual identity (extension)

The product is for young developers; the visual goal is **rich when engaged, invisible when not**. Animations and geometric flourishes appear on lumen elements (cards, markers, popovers) 鈥?*never* on the article body itself.

### 13.1 Palette

| Color | Hex | Role |
|---|---|---|
| Deep purple | `#4a1a7a` | Primary chrome 鈥?borders, text, dotted underline marker |
| Purple | `#8b5cf6` | Bloom primary (~45% of shapes) |
| Deep purple variant | `#7c3aed` | Bloom secondary (~20%) |
| Amber | `#f59e0b` | Live/active accent (~35%) |

### 13.2 Forms (in increasing visual weight)

| Element | Visual | Render path |
|---|---|---|
| Marker | Dotted underline + faint tint on selected text | CSS Custom Highlight API; no DOM mutation |
| Orb | Bottom-right pill: lens count + presence dot + hidden/orphan badge | React, fixed position |
| Popovers (Card, Composer, InfoPanel, CreateButton) | White cards with soft shadow | React, fixed position, `lumen-appear` entrance |
| Bloom shapes | Small SVG primitives (circle, triangle, rotated square, plus, arc) | React, fixed position in viewport, `lumen-bloom` keyframe |

### 13.3 Animation language

- **Popover entrance**: `lumen-appear` 鈥?4px slide-up + fade, 180ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`
- **Bloom**: `lumen-bloom` 鈥?720ms, `cubic-bezier(0.16, 1, 0.3, 1)` (peak quickly, decay gently)
- **All keyframe animations gated by** `@media (prefers-reduced-motion: reduce)` 鈥?non-negotiable
- **Z-index discipline**: bloom layer sits one below popovers so shapes appear to "emerge from behind" cards

### 13.4 Bloom triggers (the only places blooms fire)

- **card-open**: `LensCard` mounts 鈫?`makeBloomSpec(rect, "card-open")` emits ~12 shapes from random points along the card outline. Stagger flows clockwise from the top edge: top 鈫?right 鈫?bottom 鈫?left over ~190ms. Each shape's kind, color, fill/outline, size, and rotation are randomized per emission so no two openings look identical.
- **marker**: WebSocket `lens_created` arrives and `restoreAnchor` finds a Range 鈫?4 small shapes pop along the marker's top edge, ~140ms stagger.

Other triggers were considered and rejected for MVP:
- *publish confirmation* 鈥?covered by the WS echo of one's own publish (which fires the marker bloom).
- *scroll-into-view* 鈥?judged too noisy at 10鈥?0 markers per page; could revisit with rate-limiting later.

### 13.5 Tunable knobs

In `apps/extension/src/shapes.tsx`:
- `SPREAD` (default 55) 鈥?base pixels each shape travels from its emission point
- `TOP_N` / `BOTTOM_N` / `SIDE_N` 鈥?emission counts per card edge
- Delay constants inside `makeBloomSpec` 鈥?control stagger rhythm
- `pickColor` / `pickOutlined` probabilities 鈥?color and fill mix

In `apps/extension/src/styles.css`:
- `lumen-bloom` duration (default 720ms)
- `lumen-appear` duration (default 180ms)
- Easing functions

CSS is imported as `?inline` into the content script bundle 鈥?**changes require rebuild**, not just a stylesheet swap. The dev server (`bun run dev:extension`) auto-rebuilds; tab F5 picks up the new bundle.

### 13.6 Future visual directions (not yet implemented)

- **Outline trace** ("B option") 鈥?card border drawn via SVG `stroke-dashoffset` on open, ~450ms. More architectural, less particle motion.
- **Continuous micro-motion** ("C option") 鈥?2鈥? shapes drift slowly near an open card (20s cycle); restricted to Full reading mode to stay within the "restraint" rule.
- **Numeric typography** 鈥?swap `JetBrains Mono` (or similar) for the orb count, type pills, and ref-chip lens IDs. Body content stays sans (it's user-authored, not UI).
| Caddy | https://caddyserver.com | 2026-Q1 |
| Litestream | https://litestream.io | 2026-Q1 |
| CSS Custom Highlight API (MDN) | https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API | Interop 2026 |
| W3C Web Annotation Data Model | https://www.w3.org/TR/annotation-model/ | REC since 2017 |
| ClearURLs rules (URL canonicalization) | https://github.com/ClearURLs/Rules | active |

## 14. Deep modules and vertical ownership

lumen uses domain-centered deep modules rather than a project-wide collection of
shallow technical layers. A deep module owns a meaningful domain boundary,
including its data model, invariants, validation, use cases, and tests, while
exposing a small public surface to its callers.

The directory shape is a consequence of ownership, not the architecture itself.
A folder is a useful module when it can hide implementation choices and callers
can depend on a stable contract. Do not create managers, services, or adapters
that only forward calls.

### Module rules

- Each domain module owns its domain data and invariants.
- HTTP routes, MCP handlers, CLIs, and React components are adapters; they do
  not duplicate domain rules or write another module's private state.
- Cross-module imports must use the module's public entry point, not internal
  file paths.
- Shared packages stay small and dependency-light; not every helper deserves a
  new module.
- Organize feature code vertically by domain and rate of change, not only by
  controller/service/repository type.
- Prefer generated indexes and projections over duplicated mutable state.
- When a module changes persistence, rendering, or transport, callers should not
  need to change if its public contract remains valid.

### Data-heavy modules

For a collection with independent entities, notes, history, or assets, use an
index-plus-entity-directory layout:

```text
module/
鈹溾攢鈹€ index.json                  # generated overview and locations
鈹溾攢鈹€ entities/<id>/
鈹?  鈹溾攢鈹€ entity.json             # canonical structured entity data
鈹?  鈹溾攢鈹€ note.md                 # human-readable context, when needed
鈹?  鈹斺攢鈹€ assets/                 # entity-owned supporting material
鈹溾攢鈹€ repository.ts               # storage boundary
鈹斺攢鈹€ export.ts                   # generated projections
```

The index is a projection for scanning and navigation, not the full source of
truth. The entity file owns the entity's structured facts. Callers go through
the repository or domain API so that JSON, SQLite, or another persistence
choice can change without leaking into the rest of the application.

### Roadmap as the reference implementation

Roadmap follows this pattern:

```text
docs/roadmap.json                       # generated overview index
docs/roadmap/features/<id>/feature.json # feature source of truth
docs/roadmap/features/<id>/note.md      # deep context
```

The local Roadmap API and MCP server share the same roadmap data layer. They may
read or update a feature, but they do not maintain separate rules or manually
synchronize the index. `docs/roadmap.md` and the public HTML page are generated
or rendered projections.

### Boundary test

Before introducing a module, ask:

1. Does it own a real domain invariant or data boundary?
2. Can it expose a small, stable public interface?
3. Does it hide a change that would otherwise spread across callers?
4. Can it be tested independently?
5. Does it reduce coupling rather than add a forwarding layer?

If most answers are no, keep the code local until a meaningful boundary appears.

Domain logic stays independent of IO, UI and transport; ownership of a complete
module does not mean mixing those responsibilities in one file. The example
layout is optional for data-heavy entities, not a project-wide filesystem rule.
Do not migrate unrelated features merely to make their directories match.

In Roadmap, model owns validation, store owns writes/locking, projection owns
formatting, and HTTP/MCP own protocols. Existing IDs, feature context and local
preview entry points are preserved; the overview is now a generated projection.
The remaining tradeoff is filesystem simplicity versus transactional durability:
feature writes are atomic, but index/Markdown rebuilds are recoverable, not a
multi-file transaction.
