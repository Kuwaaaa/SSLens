# lumen Server

Bun + WebSocket + SQLite. Single process, single SQLite file.

## Operational baseline (2026-11-13)

Latest backup policy: hourly change checks create full recovery archives only when
business DB state, keys, configuration or release changes. No archive is added for
unchanged content, SQLite checkpoint activity or status-probe rows. Retain 168
changed versions; local Windows backup/public-check automation is canceled.

The active VPS release is `/opt/lumen/releases/20261113-ops-hardening`, with
`20261112-companion-audio` retained for rollback. Only `index.ts`, the new
`diagnostics.ts` and its test, and an isolated acceptance verifier changed from
the prior release. No business migration or proxy/extension/TURN change shipped.
`/api/status` commits a diagnostic row to main SQLite, returns `ok: false` when
that write fails, and reports `recentErrorCount` over `errorWindowMs: 300000`
(HTTP only, using bounded one-second buckets). `/api/health` remains liveness.
Slow HTTP requests (>=500 ms) log normalized routes and timings without credentials.

Hourly private database/key/config archives, seven-day hourly retention, host
monitoring, Windows off-box pulls, resource/log limits and rollback procedures
are in [operations](../../docs/operations/README.md#host-recovery-and-monitoring-baseline-2026-11-13).
The off-box task requires an online, logged-in workstation; no push alert channel
or always-on remote storage is configured. Three backup tests, 34 focused local
server tests, 18 VPS tests and source typechecks pass. The actual archive restores
46 Lens and passes isolated authenticated HTTP/two-user WS/restart acceptance.
Final live health/status/public routing checks pass. An initial premature Docker
health gate rolled back automatically; activation now waits for healthy.

Focused checks: `bun test apps/server/src/diagnostics.test.ts`,
`python -m unittest discover -s scripts/ops -p test_lumen_backup.py -v`, and
`bun scripts/ops/verify-lumen-server.ts` (isolated data only).

## Quick start

```bash
# from repo root
bun install
bun run keygen                          # writes data/keys.json
bun run dev:server                      # http://localhost:3000
```

By default, small-group signup only requires a handle. Existing handles cannot
be used to mint another token. Set `LUMEN_INVITES_REQUIRED=1` to restore
invite-code-only signup, then mint codes with:

```bash
bun run issue-invite -- --by founder
```

## Peer transfer configuration

Companion local audio keeps file bytes in browser memory and sends only validated
metadata/signaling over the existing authenticated WebSocket. Peer endpoints are random
IDs per joined socket. The server authorizes every signal against the current page room
and queue resource, and sends it only to the destination. Local shares omit account
attribution and original filenames; direct-link tracks keep their existing behavior.

| Variable | Purpose | Default |
| --- | --- | --- |
| `LUMEN_STUN_URLS` | Comma-separated `stun:` / `stuns:` URLs | Empty |
| `LUMEN_TURN_URLS` | Comma-separated `turn:` / `turns:` URLs | Empty |
| `LUMEN_TURN_SECRET` | TURN REST shared secret, held only on the server | Empty |

Configure the TURN service with the matching shared secret. Joined sockets receive
one-hour HMAC credentials, refreshed before expiry. Both TURN URLs and a secret are
required for relay availability; without them the extension explicitly reports
direct-only connectivity. No public relay or STUN server is implicitly selected.
Enforce relay allocation/bandwidth quotas in the TURN service to fit the server budget.
Production TURN deployment and separate-network NAT acceptance remain operational
work. The isolated browser test can verify a dedicated relay as described below.

The extension caps each file at 20 MiB, per-page cache payloads at 60 MiB and retention
at a 30-minute TTL. There is no media upload endpoint or persistent server media cache.
The original source must remain joined for new fetches; fully received listeners keep
playing while joined. See `docs/technical/companion-mode-mvp.md` for the lifecycle.

### Dedicated TURN acceptance

Set `LUMEN_TEST_TURN_URLS` and `LUMEN_TEST_TURN_SECRET` in the test process environment
for a dedicated TURN REST relay, then run `bun run test:peer:turn`. The fixture uses
an isolated in-memory Bun server to mint the actual one-hour credentials and injects
`iceTransportPolicy: "relay"` only into its temporary extension build. It fails unless
both selected candidate pairs are relay candidates and the pair carries the audio
payload; it also checks file integrity, playback and lifecycle. The shared secret is
passed only to the fixture server and checked for absence from the extension output.
The evidence output omits addresses and credentials. Normal `test:peer:browser`
continues to test direct-only transport with empty ICE configuration.

Test `turn:<host>:<port>?transport=udp` and `?transport=tcp` separately. For the
negative case, set a deliberately different test secret and run
`node scripts/test-peer-audio.mjs --turn --expect-turn-failure`; it requires an explicit
transfer error and no selected direct pair or media playback. Do not use a live relay
secret for the deliberate mismatch run.

On 2026-11-12, Windows Chromium and a temporary WSL coturn 4.5.2 relay passed UDP,
TCP and wrong-secret acceptance using a 960,044-byte WAV. This was one machine with
two extension pages and a WSL network boundary, not independent access networks or
a production deployment. The temporary coturn limits were `user-quota=4`,
`total-quota=8`, `max-bps=1048576` and `bps-capacity=4194304` (bytes/second);
they are test settings, not a measured production budget or quota-saturation result.
Before public release, size allocation and bandwidth limits for the actual budget,
validate saturation/recovery, and repeat from two independent networks, recording
the selected candidate types and relay protocol. TURN/TLS is not covered by these runs.

## HTTP routes

| Method | Path | Auth | Body / Query | Returns |
|---|---|---|---|---|
| GET | `/api/health` | none | - | `{ ok: true }` |
| GET | `/api/room` | none | `?url=<url>` | `{ url, canonical, roomId }` |
| POST | `/api/redeem` | none | `{ handle, code? }` | `{ userId, handle, token }` or `409` if handle exists |
| GET | `/api/lenses` | bearer | `?room=<sha256>` | `{ lenses: [...] }` |
| GET | `/api/lenses/:id` | bearer | - | `{ lens }` read-only reference preview or `404` |
| POST | `/api/lenses` | bearer | `{ roomId, url, pageTitle?, type, body, anchor, tags?, refs?, anonymous? }` | `{ lens }` |
| PATCH | `/api/lenses/:id/anchor` | bearer | `{ anchor }` | `{ lens }` |
| DELETE | `/api/lenses/:id` | bearer + operator | `{ note? }` (optional) | `{ lensId, deleted }` |
| POST | `/api/reactions` | bearer | `{ lensId, kind }` | `{ lensId, kind, selected, reactions, myReactions }` |
| POST | `/api/reports` | bearer | `{ lensId, reason? }` | `{ reportId, lensId }` |
| GET | `/api/admin/reports` | bearer + operator | `?status=open\|reviewed\|dismissed\|all` | `{ reports: [...] }` |
| PATCH | `/api/admin/reports/:id` | bearer + operator | `{ status, note? }` | `{ reportId, status, reviewed }` |
| GET | `/api/admin/lenses` | bearer + operator | `?q=&room=&author=&type=&anchorKind=&reported=&limit=` | `{ lenses: [...] }` |
| GET | `/api/admin/lenses/:id` | bearer + operator | - | `{ lens }` live context or retained deletion evidence |
| GET | `/api/admin/audit` | bearer + operator | `?limit=100` (max 200) | `{ actions: [...] }` newest first |
| GET | `/api/admin/pages` | bearer + operator | `?q=<title, URL or room>&limit=` | `{ pages: [...] }` |
| GET | `/api/admin/users` | bearer + operator | `?q=&limit=` | `{ users: [...] }` |
| GET | `/api/admin/analytics` | bearer + operator | `?days=30` | Lens, report, reaction, page, and event-model aggregates |
| GET | `/api/status` | bearer + operator | - | uptime, DB, WS, and error counters |
| POST | `/api/admin/revoke-user` | bearer + operator | `{ userId, note? }` | `{ userId, revokedBefore, revoked }` |

`POST /api/lenses` validates the request shape and checks that `roomId` matches
the canonical URL in `url`. `PATCH /api/lenses/:id/anchor` is limited to the
original Lens author or an operator. `DELETE /api/lenses/:id` is operator-only
and removes the public Lens and its reactions. Reports remain reviewable, with
a full operator-only snapshot of the deleted Lens (including its true author,
image vectors, and PDF target/anchor). Configure operators with
comma-separated `LUMEN_OPERATOR_USER_IDS` or `LUMEN_OPERATOR_HANDLES`.
Roadmap is intentionally not part of the lumen server. Use `bun run
dev:roadmap` for local REST CRUD and preview. Canonical feature state lives in
`docs/roadmap/features/<id>/feature.json`; `docs/roadmap.json` is a generated
overview index. Roadmap API/MCP do not use the lumen server or its database.

Write routes have a small in-memory rate limiter as beta abuse protection.
Companion chat and emoji also have per-user WebSocket throttles. These limits
are per-process and reset on server restart; use them as guardrails, not as
durable abuse systems. Unauthenticated limits do not trust `X-Forwarded-For` by
default; set `LUMEN_TRUST_PROXY=1` only when a trusted reverse proxy overwrites
forwarding headers.

## WebSocket

`ws://localhost:3000/ws`

New clients send the bearer token as a WebSocket subprotocol named
`lumen-token.<token>` plus `lumen.v1`, which avoids putting tokens in request
URLs and access logs. The server still accepts `?token=<bearer>` temporarily for
old beta clients.

Client to server messages:

- `{ type: "subscribe", roomId }` - join a room
- `{ type: "companion_join" }` - opt into companion presence for the subscribed room
- `{ type: "companion_leave" }` - leave companion presence
- `{ type: "companion_emoji", emoji, edge, y }` - toss an ephemeral emoji from the left or right edge
- `{ type: "companion_chat", body }` - send an ephemeral tiny-chat message
- `{ type: "ping" }` - keep-alive

Server to client messages:

- `{ type: "subscribed", roomId, presence: [userId...] }`
- `{ type: "presence_join", userId }`
- `{ type: "presence_leave", userId }`
- `{ type: "companion_status", occupied: boolean }` - page-room snapshot and updates; no participant details
- `{ type: "companion_presence", users: [userId...] }`
- `{ type: "companion_joined", userId, users: [userId...] }`
- `{ type: "companion_left", userId, users: [userId...] }`
- `{ type: "companion_emoji", userId, emoji, edge, y, at }`
- `{ type: "companion_chat", userId, handle, body, at }`
- `{ type: "companion_chat_history", messages: [...] }`
- `{ type: "lens_created", lens }`
- `{ type: "lens_anchor_updated", lens }`
- `{ type: "pong", at }`

Companion participant lists, emoji, and chat events are sent only to sockets that explicitly joined Companion. Other page-room subscribers receive only the occupancy flag.

## Files

- `src/index.ts` - Bun.serve entrypoint (HTTP + WS)
- `src/db.ts` - SQLite open, base schema, and additive migrations
- `src/auth.ts` - Ed25519 bearer token sign/verify (loads `data/keys.json`)
- `src/ulid.ts` - tiny ULID generator (no deps)
- `src/routes.ts` - HTTP route handlers
- `src/operator-audit.ts` - durable operator action recording and reads
- `src/ws.ts` - WebSocket handlers (subscribe, presence, companion)
- `../../packages/url/` - shared URL canonicalization and roomId helpers
- `../../scripts/canonicalize-url.ts` - CLI wrapper for URL canonicalization
- `../../scripts/issue-invite.ts` - invite-code minting CLI
- `../../scripts/keygen.ts` - generate Ed25519 key pair

## Database

SQLite at `data/lumen.db`. Schema is applied automatically on every import of
`src/db.ts`. The base schema uses `CREATE TABLE IF NOT EXISTS`, and additive
changes are tracked in `schema_migrations` so existing beta databases can be
opened safely. Migration 7 repairs missing `lenses.page_title` and `lenses.target`
on early databases where Roadmap Studio occupied migration IDs 3 and 4; historical
migration records and existing data are preserved. Migration 6 adds `deleted_lens_evidence` and `operator_audit`.
Review, dismiss, reopen, delete, and token revocation each record the operator,
target, timestamp, and optional note in the same transaction as the mutation.
Audit insert failures roll back the mutation. Existing deleted content cannot
be recovered by this migration; evidence retention has no automated expiry yet.
Drop the file to reset local development data.

## VPS deployment

Operator Console was deployed on 2026-10-25 to `tencent_a`, release
`/opt/lumen/releases/20261025143903`. The consistent pre-deployment SQLite
snapshot and routing/Compose backups are in `/opt/lumen/backups/20261025143903`.
OpenResty already strips `/lumen/` before proxying to the private server:

| Public route | Purpose |
| --- | --- |
| `https://kuwaaa3984.cloud/lumen/admin` | Operator Console (also available at `/lumen/`) |
| `/lumen/api/health` | Public health check |
| `/lumen/api/admin/*` | Authenticated operator data |
| `/lumen/api/*` | Existing extension APIs |
| `/lumen/ws` | WebSocket with bearer subprotocol authentication |
| `/lumen/privacy` | Privacy page |

The console follows the lumen LinusBio theme contract: blue navigation,
near-white sheets, fine blue rules, light system-font headings and paired Lens
cards. Navigation and tables scroll within their own regions on mobile. The
2026-10-25 visual update was published without restarting the service; previous
HTML is backed up at
`/opt/lumen/backups/20261025145542-console-style/index.html`.

The console derives its API prefix from the page URL. Operator identities must
be configured through `LUMEN_OPERATOR_HANDLES` or `LUMEN_OPERATOR_USER_IDS` in
the Compose environment. The owner authorized `Daze` as the production operator;
`LUMEN_OPERATOR_HANDLES=Daze` is configured and all six management/status APIs
were verified with a short-lived token for the existing account.
External Chromium verified HTTPS rendering, `/lumen` API prefix, public health,
and unauthenticated management API denial. Server-side checks use the local
OpenResty HTTP listener because HTTPS loopback requests time out on this host.


Validated on 2026-09-25 against the `tencent_a` SSH host. The Compose project
lives at `/root/dockerServers/lumen-server`, mounts `/opt/lumen/current` at
`/app`, and keeps the SQLite database and signing keys in `/opt/lumen/data` and
`/opt/lumen/keys`.

From the repository root on Windows:

```powershell
bun run typecheck
bun run test
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/deploy-lumen-vps.ps1 -SkipOpenResty
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-lumen-vps.ps1
```

`-SkipOpenResty` is the normal application-only deployment path when the
existing `/lumen` proxy is already healthy. Omit it only when the deployment
must create or repair that prefix. The deploy script explicitly reads
`%USERPROFILE%\.ssh\config`, excludes local environment and agent files from
the archive, installs frozen dependencies into a timestamped release, creates
a consistent SQLite snapshot with `VACUUM INTO`, backs up signing keys, switches
the current symlink, restarts the container, and rolls back the symlink on
failure.

The check script's default smoke test creates a disposable user and Lens so it
can verify registration, room resolution, Lens creation/list/lookup, and the
public WebSocket. Use `-SkipSmokeWrite` for a non-writing health, migration,
proxy, console, and rollback-artifact check.

Deployment state and rollback artifacts:

```bash
readlink -f /opt/lumen/current
ls -1 /opt/lumen/backups
cd /root/dockerServers/lumen-server && docker compose ps
```

To roll back an application release, point `/opt/lumen/current` at the prior
directory under `/opt/lumen/releases` and restart `lumen-server`. Restore a
database or key snapshot only for data recovery, not for a routine code
rollback.

### Deployment record: 2026-11-12 (Companion peer audio)

- Owner requested continuing VPS work after connectivity recovered. Codex deployed
  the scoped audio patch to `/opt/lumen/releases/20261112-companion-audio`.
- Previous release: `/opt/lumen/releases/20261026161332-region-lens`.
- Consistent SQLite snapshot (`VACUUM INTO`, `PRAGMA quick_check` = `ok`), keys and
  Compose backup: `/opt/lumen/backups/20261112T102758Z-companion-audio`.
- The candidate copies the previous release and changes only six production source
  files: server `ws.ts`, `companion-session.ts`, `peer-sessions.ts`; schema
  `companion.ts`, `peer.ts`, and one additive `index.ts` export. Five focused test
  files accompany it. Local unrelated schema/HTTP/UI changes were excluded.
- No database migration, HTTP route, OpenResty, certificate, public URL, key or
  existing Compose environment changes. Roll back the release symlink and restart
  only `lumen-server`; no database restore is required for this code rollback.
- VPS candidate: 26 focused tests, server/schema/URL source typecheck and isolated
  real server startup/authenticated signaling smoke pass. The initial candidate
  port was occupied; the final candidate uses a dynamically allocated loopback
  port and is removed after validation. The initial temporary typecheck config was
  malformed; a JSON-generated config passes and is removed before release.
- Public HTTPS verifies health, unauthenticated denial, two authenticated peer
  sessions, anonymous track metadata, destination-only routing, cross-room rejection
  and source-leave notification with short-lived credentials for existing users.
  Test rooms/queues are ephemeral; no Lens/user records are created or changed.
- External Windows Chromium with the real worker/offscreen hooks transfers a
  byte-identical 960,044-byte WAV through the production authenticated WebSocket.
  Opt-in playback, panel dismissal, cached playback after source leave and final
  cleanup pass. Both selected ICE pairs are host/host: this is direct transport
  with two pages on one workstation, not independent-network or TURN acceptance.
- The production server currently returns `relay: false`; TURN variables remain
  unset. Coturn 4.5.2 is installed on the host, with the default service masked.
  A separate temporary, 30-minute acceptance unit uses authenticated relay,
  four allocations/user, eight total, 512 KiB/s per allocation and 4 MiB/s aggregate;
  these are test limits, not an approved monthly budget. It listens on 3478 with
  UDP relay ports 49160-49179. Public TCP probes time out, no matching packets
  reach the host capture, and forced TCP relay fails with a connection timeout.
  Host INPUT defaults to ACCEPT and the security agent's chain filters SSH only.
  Cloud ingress rules for TCP/UDP 3478 and UDP 49160-49179 need owner verification
  before enabling relay credentials in the application.
- Host-local authenticated TURN allocation checks pass: four allocations for one
  username succeed and the fifth returns 486; eight distinct-user allocations
  succeed and the ninth returns 486; both recover after Refresh(lifetime=0).
  Release accounting is asynchronous, so the check allows up to five seconds for
  recovery. The initial 1 MiB/s per-allocation cap reserved the aggregate budget
  before eight allocations; the final acceptance profile uses 512 KiB/s per
  allocation under the unchanged 4 MiB/s aggregate limit. Bandwidth saturation,
  public UDP/TCP relay payloads, independent networks and TURN/TLS remain unverified.

### Deployment record: 2026-10-26

- Owner-authorized Region Lens compatibility patch: only schema `index.ts`,
  new `region.ts` and server `routes.ts` changed against the existing release.
- Current release: `/opt/lumen/releases/20261026161332-region-lens`.
- Previous release: `/opt/lumen/releases/20261025220805-activity`.
- Consistent database snapshot:
  `/opt/lumen/backups/20261026161332-region-lens-161903/data/lumen.db`.
- Isolated candidate and live reverse-proxy checks verify webpage/PDF region and
  legacy-text create/list/lookup/author repair, anonymous identity, permissions,
  cross-host and out-of-page rejection. External workstation HTTPS independently
  verifies create/read/anonymity/repair permissions using temporary author/viewer
  accounts; temporary Lens and user records are removed. Container is healthy.
- Server-to-public HTTPS loopback timed out and triggered automatic rollback
  during initial validation. Successful final checks use host-network HTTP
  through OpenResty and external-workstation HTTPS.
- Roll back by restoring the previous release symlink and restarting
  `lumen-server`; this patch requires no database migration or key changes.

### Deployment record: 2026-09-25

- Target: `tencent_a`, Compose service `lumen-server`.
- Effective command: `scripts/deploy-lumen-vps.ps1 -SkipOpenResty`.
- Release switched from `/opt/lumen/releases/20260806012725` to
  `/opt/lumen/releases/20260925152328`.
- Consistent database and key backup stored at
  `/opt/lumen/backups/20260925152328`.
- Full smoke verified registration, duplicate-handle rejection, room lookup,
  Lens create/list/id lookup, and prefixed WebSocket connectivity.
- Final `check-lumen-vps.ps1 -SkipSmokeWrite` passed container, logs,
  OpenResty, public routing, console, migration 3 (`lenses.page_title`), data,
  and rollback-artifact checks.

## Auth

Bearer tokens are JWT-shaped
(`base64url(header).base64url(payload).base64url(sig)`) with `alg: EdDSA`.
Keys live in `data/keys.json` (private + public JWKs). Tokens last 365 days.
Operators can revoke existing tokens for a user with
`POST /api/admin/revoke-user`.

The `/admin` page is the lightweight operator console. It uses the operator
read APIs above for Reports, Lenses, Pages, Users, Insights, Status, and Audit.
Report inspection includes full Lens context, reviewer metadata, image vectors,
and PDF target/quote geometry. Contextual dialogs collect optional notes and
provide pending, failure, and retry states for moderation actions. Source images
load only on an explicit click; remote pixels are not archived and may change
or become unavailable.

Lens search supports `anchorKind=text|image-annotation|pdf-document|region`; omitted
anchor kinds on legacy text anchors count as `text`. Unknown filter values return
400. Inspection summarizes stored quote, image dimensions/object count, or PDF
page/rectangle count. This describes saved data and does not measure live anchor
resolution on the source page.

Page context searches by title, URL, or room and aggregates the whole matching
room. It includes a recent nonempty page title, first/latest Lens dates, and
anonymous counts without reaction/report join fan-out. Page counts and reports
received on user rows cover live Lens; retained deletion evidence remains in
Reports and Audit. User rows also show signup and token revocation times and
reactions given. Page/author context actions open the matching view; entering a
scoped Lens list clears unrelated filters. Rapid filter changes discard stale
responses, and Clear filters starts a fresh search.

Run `bun run test:operator` for isolated backend transaction, permissions,
evidence, and persistence checks. Run `bun run test:operator:browser` for real
HTTP/Chromium acceptance, including mobile layout and restart persistence. The
browser runner uses Playwright from `tools/art-director/node_modules` and writes
screenshots to `.tmp-operator-artifacts/`. Both runners use disposable databases
and signing keys. The backend suite is also included in `bun run test`.

Signup mode:

- Default: handle-only signup for small-group use.
- Invite-only: set `LUMEN_INVITES_REQUIRED=1`; `/api/redeem` then requires a valid unused invite code.

## What is not implemented yet

- Preferences endpoints (reading mode sync)
- Litestream backup config
- Caddy / systemd configs

### Durable operator activity (2026-10-25)

`GET /api/admin/analytics?days=30` requires operator authorization and accepts
integer calendar windows from 1 to 365 days, including today in UTC. Existing
`totals` represent current inventory. `activity` contains `startedAt`, `since`,
`until`, `timezone`, `historicalBackfill: false`, action totals, and zero-filled
`daily` rows. The first collection day and today can be partial; zeros before
collection started are missing history, not measured inactivity.

Migration 8 stores only daily counts of `lens_created`, `reaction_added`,
`reaction_removed`, `lens_reported`, and `lens_deleted`. Writes are atomic with
their source mutations. Repeated reaction toggles are separate actions, not
unique readers or engagement rates. Counts persist across deletion and restart;
existing rows are not backfilled as events. No page, Lens, user identifiers or
client browsing telemetry are added to these counters. Anonymous Lens remain
anonymous in public APIs. Evidence retention is unchanged pending an explicit
policy decision.
