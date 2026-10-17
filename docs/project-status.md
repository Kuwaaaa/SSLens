# lumen Project Status

Date: 2026-10-12 (shared Composer skin fix; other verification records unchanged)
Status: pre-release beta stabilization

This is the current project snapshot for humans and AI assistants. It is the
source of truth for implementation status and near-term planning. For assistant
working rules and document routing, read `AGENTS.md` first.

Deployment notes are intentionally excluded from this status document for now.
Current VPS/OpenResty/Docker drafts are archived and should not drive product or
architecture planning until deployment is revisited explicitly.

## 1. Product Center

lumen is a quiet, card-based UGC layer on real webpages. The durable unit is
the Lens card. Companion mode is an explicit, ephemeral live layer for people on
the same page. Lounge and Atlas are future ecosystem directions, but they must
not replace page-bound Lens cards as the product center.

Keep these constraints intact:

- Solo reading is the default.
- Companion mode is opt-in.
- Lens cards are persistent; companion and Lounge messages are not the durable
  memory of a page.
- No visible AI-authored content.
- No knowledge graph UI, reputation, karma, leaderboards, or default danmaku.
- Broad URL support is allowed; recommended seed/test pages are examples, not
  runtime injection gates.

## 2. Current Implementation Snapshot

### Server

Implemented:

- Bun + SQLite + WebSocket backend.
- Handle-only signup by default through `POST /api/redeem`.
- Existing handles cannot mint new tokens; lost-token recovery is currently
  operator-assisted.
- Optional invite-only mode with `LUMEN_INVITES_REQUIRED=1`.
- Long-lived JWT-shaped EdDSA bearer tokens stored by the extension in
  `chrome.storage.local`.
- Operator token revocation through `POST /api/admin/revoke-user`.
- Shared URL canonicalization through `@lumen/url` and server-side roomId
  verification on Lens creation.
- `GET /api/lenses` and `POST /api/lenses`.
- `PATCH /api/lenses/:id/anchor` for author/operator re-anchoring.
- Operator-only `DELETE /api/lenses/:id` moderation route.
- Reactions and a minimal operator report review queue.
- Basic in-memory write rate limits.
- Unauthenticated rate limits ignore proxy forwarding headers unless
  `LUMEN_TRUST_PROXY=1` is explicitly configured.
- Optimized room-level reaction aggregation for `GET /api/lenses`.
- WebSocket room subscription for Lens broadcast and presence.
- WebSocket bearer tokens use a subprotocol instead of query strings for new
  clients; the old query form remains temporarily accepted for beta transition.
- Public page-bound Lens rooms do not currently have per-room ACLs; future
  private chat rooms should add their own membership authorization separately.
- Companion-mode in-memory presence, emoji toss, chat, short chat history, and the\n  permanent page-bound listening/expressions layer (stickers, FX, and text Points).
- WebSocket presence refcounts for multi-tab stability.
- Companion chat/emoji WebSocket throttles and periodic memory pruning.
- Runtime validation for Lens create/update payloads through `@lumen/schema`.
- Additive SQLite migrations tracked in `schema_migrations`.
- Operator-only `/api/status` health details.
- Operator Console under `apps/server/public/index.html`, with reports,
  Lens search, page activity, user context, insights, and status views backed by
  operator-only read APIs.

Not implemented yet:

- Durable preferences sync endpoints.
- Durable companion or Lounge history.
- Backup automation and production observability.

### Extension

Implemented:

- Broad `http://*/*` and `https://*/*` page support.
- Popup signup with handle.
- Popup default reading mode and site-level controls.
- Inline InfoPanel reading mode control.
- Lens creation from selected text.
- W3C-style anchoring through `@lumen/anchoring`.
- CSS Custom Highlight markers.
- Reading modes.
- Anonymous Lens toggle. The server still records the true author.
- Markdown Lens body rendering with Lens and URL reference chips.
- Long Lens preview / expand / internal scroll behavior.
- Copy-ref action.
- Report action.
- Orphan re-anchor flow.
- Client-side overlap heat and progressive stack collapse.
- Service-worker API and WebSocket bridge for HTTP-only beta support.
- Companion mode with opt-in presence, edge emoji toss, tiny chat, and recent
  in-memory history for late joiners.
- Chat-focused InfoPanel collapse with motion reduction support.
- Room debug disclosure for canonical URL and room ID.
- Extension icons in `apps/extension/public/icons/`.

Not implemented yet:

- GitHub OAuth badge.
- Persistent Lounge.

### Shared Lens authoring (2026-10-17)

Webpage and PDF use the shared `features/lens-authoring/` model, pure text editing,
session draft repository/controller, reference lookup and Surface publish command.
`Composer` retains rendering and DOM/selection handling; storage and lifecycle
orchestration have moved behind the shared boundary. Webpage Range and PDF
user-space target/overlap logic live in their adapters. Reader, active-card,
re-anchor and marker ownership remains with the existing hosts.

Drafts flush on ordinary unmount; Cancel waits for save and retains the editor on
failure. Per-key ordering and session generations protect restore, key switching,
publish/Discard cleanup and late responses. Publishing closes after draft cleanup;
cleanup failure reports the published state and blocks duplicate submission.
Publishing/saving also lock editing, paste, anonymous and insertion controls.
References scan only Composer and active-card bodies, with manual/prefetch dedup,
unavailable/retry semantics and room/token isolation. Late 401 responses cannot
clear an already installed replacement token. PDF keeps the mounted Composer on
zoom/rotation and waits for draft flush before replacing a document.

Preserved: API/schema, draft key/shape/TTL, Markdown references, preview, anonymous,
reading modes, host geometry and unsigned-reader policy. Runtime ordering is not
cross-tab/crash persistence; identical quotes still share a draft and failed
storage deletion can expose old data after a complete runtime restart.

Verified: workspace typecheck, 129 extension tests, 14 authoring browser scenarios,
PDF frontend/backend tests, 96 Composer style states and real MV3 PDF smoke
including open-editor zoom/quarter rotations. See
`technical/lens-authoring-abstraction-plan.md` for implementation details.

### PDF Lens Surface (2026-10-12)

An independent extension-owned PDF reader MVP is implemented at
`apps/extension/src/features/pdf/`, opened explicitly from the popup. It is a
parallel feature boundary: existing Companion and webpage directories are not
migrated. Composer and LensCard retain Range support and additionally accept a
small geometry interface for PDF placement.

- Composer identity text and preview now use the stored account handle rather
  than a hardcoded sample. Webpage and PDF callers supply the same identity source
  as popup; live updates preserve drafts and anonymity.
- PDF and webpage authoring reuse the same Composer component and shared CSS
  contract. Fixed skin-independent background, font and focus-color overrides;
  Composer now consumes reading tokens directly rather than legacy paper aliases.
  Live storage-driven skin switching preserves the mounted PDF draft. Isolated
  CSS acceptance covers four skins/four widths (96 states), live switching and
  identical computed skins under both host IDs; MV3 smoke also verifies the real
  PDF storage subscription. LinusBio authoring and Companion share the same
  floating background token; Lens card backgrounds are unchanged. No
  PDF-specific Composer style fork was introduced.
- The empty reader centers its primary Open local PDF action in the available
  reading surface. Loaded/loading documents retain the header picker for replacement;
  one shared file-input handler preserves reopening and cancellation behavior.
  Isolated MV3 acceptance covers desktop/mobile centering, keyboard focus and
  recovery after invalid-file errors.
- Local and public HTTP(S) PDFs; byte-range loading and virtual pages with a two-page preload window; PDF.js first-screen loading is independent from background Lens identity preparation; no OCR.
- Versioned sampled identity and namespaced PDF rooms; webpage room hashes
  and URL requests are unchanged.
- Single-page versioned quote/context, text-offset and PDF-user-space rectangle
  anchors; lazy pages are pending rather than orphaned.
- Public Lens is enabled by default in the PDF reader: identity and authentication
  trigger automatic room loading, without enable/join/consent UI. Non-blocking
  disclosure remains; unsigned readers can read/draft but cannot publish. Quotes,
  context and comments are public after posting; files, paths and source URLs
  are not uploaded. A hash is not access control.
- Additive SQLite target migration and existing Lens/reaction/report APIs.
- Typecheck, regression/backend tests, development bundling and isolated Chromium
  MV3 smoke passed. Real-document corpus, cancellation/memory stress and live
  two-user backend acceptance remain pending; this is not a release declaration.

Loading update on 2026-10-11: local/HTTP byte-range transport and sampled
head/middle/tail identity replace complete-file input/hashing. Removed fixed
50 MiB/500-page gates; virtualized page components, indexed Lens by page and
replaced room-event full refetches with personalized single-item updates.
A synthetic 54,763,368-byte / 600-page MV3 fixture fetched 434,024 bytes to open
and seek the last page, with fewer than 10 page components mounted. No-range
hosts explicitly fall back to complete download. First/reconnect room snapshots
still fetch all Lens; summary/body pagination and real-corpus memory acceptance
remain follow-ups. Older full-byte-hash experimental rooms are not auto-migrated.

Implementation plan and remaining acceptance:
`docs/features/pdf-lens-surface.md`. Reload the unpacked extension once for the
manifest CSP change, then continue the normal `bun run dev:extension` loop.

## 3. Recent Important Changes

### Broad Page Support

The extension manifest matches normal HTTP(S) pages. The old allowlist is only a
recommended seed/test list.

### HTTP-Only Beta Compromise

During no-domain/no-SSL beta testing, content scripts on HTTPS pages cannot fetch
or connect directly to insecure HTTP/WS resources without Mixed Content blocks.
The current compromise is:

- API requests go through the extension service worker.
- The real WebSocket is owned by the extension service worker.
- Content scripts communicate with the worker through extension ports/messages.
- Production builds must set `VITE_LUMEN_API_BASE` to the public server URL.

Once a real HTTPS domain exists, keep the bridge or point it at `https://...`;
`WS_BASE` should derive `wss://...` automatically.
Production extension builds require an HTTPS API base by default. Temporary HTTP
beta builds require `LUMEN_ALLOW_HTTP_BETA=1`.
Content scripts re-resolve the canonical room after SPA `pushState`,
`replaceState`, `popstate`, or hash navigation, then remount the page overlay
for the new room.

### URL Canonicalization

Room identity uses a conservative canonicalization pipeline:

1. Read same-origin or same-host document canonical candidates from
   `link[rel~=canonical]`, `og:url`, and `twitter:url`.
2. Drop common tracking/share query parameters.
3. Sort remaining query parameters.
4. Apply small declarative site rules only where stable content identity is
   obvious.

Current site-specific rule:

- Bilibili video URLs become `https://www.bilibili.com/video/<BV-or-av-id>`.

Do not add ad hoc handling for one site unless it represents a general identity
problem that cannot be solved by canonical candidates or tracking cleanup.

### Lens Reading

Lens bodies now render a lightweight Markdown subset while preserving
`[[lens:id]]` and `[[url:...]]` refs. Long Lens cards default to a clipped
preview with `Read more`, then expand in place with an internal scroll boundary.

Design doc: `docs/product/lens-reading-design.md`.

### Companion Emoji Layer

Emoji tosses render above the companion panel with `pointer-events: none`, so
the animation can float over panel UI without blocking clicks.

### Release Docs And Icons

The repo contains a simple GitHub Pages docs site:

- `docs/index.html`
- `docs/roadmap.html`
- `docs/roadmap.json`
- `docs/roadmap.md`
- `docs/privacy.html`

Roadmap is intentionally not part of the lumen cloud server. Canonical feature
state lives in `docs/roadmap/features/<id>/feature.json` with feature-owned notes.
`docs/roadmap.json` is a generated compact index; `docs/roadmap.md` is the agent
projection. `bun run dev:roadmap` starts a loopback-only REST CRUD/preview server,
and stdio MCP uses the same storage rules. DELETE archives reversibly. Writes
validate input, serialize across processes and rebuild projections; optional
If-Match prevents stale REST edits. The page uses aligned compact cards and lazy
ID-based details, with static HTTP fallback. Scoped storage/API and browser
checks passed on 2026-10-12. No operator edit form or remote editing is included.

The extension manifest includes generated PNG icons.

## 4. Verification Checklist

Run TypeScript checks after code changes:

```bash
cmd /c bun run typecheck
```

Run the focused unit tests currently in the repo:

```bash
cmd /c bun run test
```

Extension release build:

```bash
cmd /c bun run build:extension
```

Note: Vite/esbuild may fail inside the Codex sandbox with `spawn EPERM`. If that
happens, ask the user to run the build locally or request escalation only when
build verification is essential.

Manual smoke tests:

- Fresh user can register with handle only.
- Re-registering an existing handle returns 409 and does not mint a token.
- A Lens created by user A is visible to user B on the same canonical page.
- A Lens create request with mismatched `url` / `roomId` is rejected.
- Markdown Lens content renders paragraphs, lists, links, refs, and code blocks.
- `[[url:...]]` refs only become links for HTTP(S) URLs.
- Long Lens content shows preview, fade, `Read more`, and expanded scrolling.
- Room debug shows the expected canonical URL and room ID.
- Query-heavy URLs for the same content share one room.
- Companion mode is invisible before opt-in.
- Two opted-in users see companion presence.
- Emoji toss renders above the panel and does not block clicks.
- Tiny chat receives recent in-memory history when a second user joins later.
- Content script WebSocket bridge reconnects after worker/port disconnect.
- HTTPS pages do not show Mixed Content failures for API or WebSocket calls.
- A production build uses HTTPS unless `LUMEN_ALLOW_HTTP_BETA=1` is set.

### Image annotations (2026-10-11 implementation update)

- Webpage image Lens authoring supports vector pointer strokes and freely placed
  text objects; individual draft objects can be moved, rotated, resized, deleted,
  and undone/redone. Published image Lens annotations cannot be edited.
- Image identity and normalized vector content are stored separately. SQLite
  migration 5 adds nullable `image_annotation`; no bitmap or image copy is uploaded.
- One fixed-size corner entrance groups author messages for each image. Each
  annotation layer is independently opt-in, can overlap other enabled layers,
  and starts hidden, including immediately after publishing. Visibility is not
  persisted across page reloads. Reading-mode filters still apply.
- Text anchor restoration does not search image Lens labels. Missing image
  targets keep their messages accessible without offering text re-anchoring.
- First-pass targets are HTTP(S) HTML images, with source/occurrence matching and
  fill/contain/cover geometry. CSS backgrounds, canvas, inline SVG, transformed
  images with rotation/skew, and images smaller than 48px are not supported.
  Reordered repeated sources and changed crops remain recovery limitations.
- Image annotation UI follows the LinusBio art-direction index in `AGENTS.md`: light
  typography, near-white sheets, blue hairline rules, and a restrained glass entry.
  Existing theme selection and vector persistence contracts are unchanged.
- Typechecking, schema/vector/geometry tests, and server storage/immutability
  integration tests pass. `bun run test:image:browser` adds isolated Chromium
  component acceptance using locally installed art-director Playwright and Vite:
  fixed-size entrances, independent default-off layers, pointer authoring/movement,
  rotation, undo/redo, immutable publish output, mobile layout, and Escape.
  Desktop/mobile screenshots were visually reviewed; live extension real-page
  and operator moderation acceptance remain pending.
- Before release, verify small/large image entrances, independent overlapping
  toggles, reload-to-hidden behavior, drawing/moving/rotation, responsive crops,
  keyboard focus, and existing text/PDF Lens flows on real pages. Operator visual
  review of reported annotation geometry also remains a release follow-up.

## 5. Near-Term Plan

### Phase A: Stabilize Current Beta

- Keep the production API-base build guard working.
- Keep canonicalization tests passing for common query-heavy URLs.
- Re-test companion mode after every service-worker or WebSocket change.
- Review open reports through the operator queue before inviting more users.
- Dogfood long Lens reading on real pages.
- Back up local/server data before inviting more users.

### Phase B: Product Quality Pass

- Tune InfoPanel density and motion if it feels cramped.
- Improve composer ergonomics for Markdown and references.
- Decide whether Markdown preview is needed before release.
- Keep page companion page-bound and opt-in.

### Phase C: Future Planning, Not Immediate Build

- Lounge remains deferred until the current page-bound MVP is stable.
- Atlas remains a system-level roadmap, not a current beta UI surface.
- Do not add visible knowledge graph UI, public reputation, or durable Lounge
  chat without product review.

## 6. Common Reading Routes

- Assistant entry and rules: `AGENTS.md`.
- Product overview: `docs/PROJECT_OVERVIEW.md`.
- Architecture: `docs/ARCHITECTURE.md`.
- Original Chinese conception: `docs/Chat.md`.
- Lens product design: `docs/product/lens-design.md`.
- Lens reading design: `docs/product/lens-reading-design.md`.
- Ecosystem roadmap: `docs/product/ecosystem-roadmap.md`.
- Companion mode: `docs/technical/companion-mode-mvp.md`.
- Lounge design: `docs/product/persistent-lounge-design.md`.
- Anchoring: `docs/technical/lens-anchoring.md`.
- Server scaling: `docs/technical/server-bottlenecks.md`.
- Public roadmap page and feature-stage progress source:
  `docs/roadmap.html` and `docs/roadmap.json`.
- Agent-readable generated roadmap and feature notebooks:
  `docs/roadmap.md` and `docs/roadmap/features/` (legacy `docs/features/` links retained).
- Roadmap Studio architecture and API plan:
  `docs/technical/roadmap-studio-design.md`.
- Reusable Agent Roadmap product and architecture direction:
  `docs/technical/agent-roadmap-design.md`.
- Roadmap agent operating procedure:
  `docs/technical/roadmap-studio-design.md` section 6.
- Theme system design and roadmap feedback contract:
  `docs/technical/theme-system-design.md`.
