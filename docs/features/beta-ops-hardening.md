# Beta Ops Hardening

Status: in progress
Progress: Host, backup and HTTP diagnostics baseline deployed; broader phases open
Current stage: Operational baseline verified
Last worked: 2026-11-13

## Deployed baseline (2026-11-13)

Owner follow-up: local Windows backup/public-check automation is canceled. VPS
checks hourly but archives only changed business data, signing keys, configuration
or release; WAL/checkpoints and the diagnostic healthcheck row are ignored. Keep
168 changed full snapshots (not delta chains or a fixed seven-day window). Host
monitoring checks the successful detection heartbeat. Six backup tests pass on
Windows/Linux, and two consecutive live unchanged runs skip archive creation.
The original Windows setup below is historical, not active automation.

Owner-authorized VPS work is recorded in [operations](../operations/README.md).
Hourly Python SQLite online backups include keys and Compose configuration,
integrity/hash checks and 168 completed archives. Windows pulls verified off-box
copies every 30 minutes while the owner workstation/session is available; this
does not provide an always-on independent backup destination. A real archive
restored 46 Lens and passed isolated two-user Companion/restart/token acceptance.
The current deployment script already uses WAL-safe `VACUUM INTO` snapshots.

Host improvements include bounded logs, disk reclamation, 1 GiB swap, memory
containment and removal of an orphaned spinning interactive CLI. Five-minute
checks cover resource pressure, DB integrity, backups, container/HTTP health,
OOM and certificate expiry; external Windows checks cover HTTPS/WS/served TLS.
Results remain in local JSON/journal/task status, with no push alert delivery.
The HTTP status probe now commits to main SQLite; slow HTTP logging and bounded
five-minute HTTP error counts are deployed. WS callback error/close instrumentation,
always-on offsite storage, token recovery UX and the remaining phases stay open.
Historical audit descriptions below describe the September findings, not proof
that every item remains absent from current code.
## Operational reading gate

Before implementing, reviewing, or deploying work from this feature, read the
[operations documentation index](../operations/README.md) and the
[development and operations standards](../operations/development-and-operations-standards.md).
For TLS, DNS, OpenResty, WebSocket, certificate, VPS, or outage work, also read
the [2026-10-29 expired-certificate incident](../operations/production-incident-2026-10-29.md).
Update the operations records when this feature changes a release procedure,
backup or recovery behavior, observability, or production topology.

## Goal

Close the long-term development and operations gaps that a code+docs audit
surfaced, so the current page-bound Lens beta can survive disk loss, restarts,
misconfiguration, and a growing invite cohort 鈥?without violating the beta
guardrails in `docs/technical/server-bottlenecks.md` (no Postgres, no early
pagination, no durable Companion chat, no multi-process before a shared
presence plan).

This is the actionable backing plan for the "backup/observability review"
resume point in `beta-stabilization` and the "audit logging" next-action in
`operator-console`.

## Source

Audit on 2026-09-22 against `apps/server/src`, `packages/*`, the extension
service worker, deploy scripts, and the status/architecture docs. Findings are
grouped below by phase in priority order. Every item cites the real code
location, not a doc claim.

## Guardrails (do NOT do)

- Do not migrate off SQLite/Bun. Do not add pagination to full-room fetches yet.
- Do not persist Companion chat. Do not run more than one server process until
  presence and rate-limits have a shared store.
- Do not commit secrets, `.env.*`, `data/`, or built artifacts.

---

## Phase 1 鈥?Data durability (highest risk, least product surface)

Rationale: data and identity loss is irreversible. `docs/ARCHITECTURE.md`
advertised Litestream鈫扲2 (RPO ~10s) but no Litestream config exists
(`apps/server/README.md` lists it under "not implemented"); the only backup is
a deploy-time `cp -a` of a live WAL DB in `scripts/deploy-lumen-vps.ps1` (~L148).

- [x] Correct ARCHITECTURE.md / ARCHITECTURE.zh.md to mark Litestream as
      planned, not shipped. (done 2026-09-22)
- [x] Add a scheduled, WAL-safe backup: `sqlite3 data/lumen.db ".backup <dst>"`
      or `VACUUM INTO`, run by cron/systemd timer, retained N days, copied
      off-box. Implemented via Python SQLite online backup; Windows availability
      limits off-box freshness. Never `cp` a live `-wal`/`-shm`.
- [x] Back up `data/keys.json` separately and immutably. Losing it invalidates
      every 365-day token (`auth.ts:52`) with no self-serve recovery, because a
      registered handle cannot re-redeem (`routes.ts:66-69`).
- [x] Make the deploy-time snapshot in `deploy-lumen-vps.ps1` use `.backup`
      instead of `cp -a`, or checkpoint+stop writers before copying.
- [ ] Implement the operator-assisted token recovery path promised in
      `docs/beta-hardening-plan.md` (reset CLI or one-time recovery code) before
      widening invites.

## Phase 2 鈥?CI (highest leverage, smallest change)

Rationale: `.github/` does not exist; `typecheck`/`test`/`build` only ever run
by hand. Nothing guards `main`.

- [ ] Add `.github/workflows/ci.yml`: `bun install --frozen-lockfile` then
      `bun run typecheck && bun run test && bun run build:extension` on push/PR.
- [ ] Ensure the workflow fails on any non-zero step (it should by default).

## Phase 3 鈥?WebSocket auth lifecycle (灏佺鐪熸鐢熸晥)

Rationale: `ws.ts:196-209` verifies the token only at upgrade; expiry and
`token_revocations` are never re-checked for the life of a socket, so a revoked
user keeps a working connection until they disconnect.

- [ ] Store the raw token (or `sub`+`iat`) on `WSData`.
- [ ] Re-run `verifyToken` + revocation check in the `pruneWsMemory` interval
      (`index.ts:174`); close sockets that fail.
- [ ] Accept the token only via the `lumen-token.` subprotocol; drop the
      `?token=` query fallback (`ws.ts:164-171`) so tokens stop leaking into
      logs/proxies.

## Phase 4 鈥?Observability (the docs' stated #1 next bottleneck)

Rationale: `server-bottlenecks.md` 搂6 asks for slow-request logging and WS
counters; none exist, and `/api/status` gives false signal.

- [x] Fix the `/api/status` writability probe (`index.ts:184-193`): it writes a
      TEMP table, which succeeds even when the main DB is read-only / disk full.
      Probe a real persistent `_healthcheck` row instead.
- [x] Add per-request duration logging above a threshold (path + elapsed).
- [ ] Replace the monotonic never-decaying `recentErrorCount` (`index.ts:27`)
      with a windowed error rate; count async-handler and WS errors too.
- [ ] Log WS close codes in `ws.ts` `close()`.

## Phase 5 鈥?Config fail-fast + abuse guards

Rationale: several silent-insecure defaults and missing input caps.

- [ ] Fail-fast / loud warning at boot when no operator identity is configured
      (`routes.ts:155-174` silently 403s everyone otherwise).
- [ ] Validate numeric env (`PORT` becomes `NaN`, `index.ts:25`); exit clearly.
- [ ] Default `LUMEN_INVITES_REQUIRED` on in production (`routes.ts:27`), and
      plan retirement of the committed HTTP-beta base (`apps/extension/.env.development`).
- [ ] Set `maxRequestBodySize` (~256 KB) on `Bun.serve` (`index.ts:41`) so large
      payloads are not fully parsed before the 4 KB validation caps apply.
- [ ] Fix rate-limit IP attribution (`rate-limit.ts:26-33`): with proxy trust
      off, all requests share one `"direct"` bucket, so a tripped `/api/redeem`
      limit blocks all new signups; with it on, leftmost `x-forwarded-for` is
      spoofable. Use `server.requestIP()` + a trusted-hop count.
- [ ] Add coarse per-connection WS message-rate limit + `subscribe` cooldown +
      per-user socket cap (`ws.ts:217-339`); wrap the message handler in
      try/catch and register process-level `unhandledRejection`/`uncaughtException`.

## Phase 6 鈥?Moderation accountability + engineering hygiene

Rationale: destructive operator actions leave no trail; no lint/format; loose
deps. Aligns with `operator-console` audit-logging next-action.

- [ ] Add a `moderation_audit` table (actor, action, target, ts) written in the
      same transaction as delete/revoke/report-review; stop hard-deleting the
      associated `reports` on lens delete (`routes.ts:695-697`) 鈥?soft-delete or
      archive to preserve evidence.
- [ ] Add Biome (lint+format), a `lint`/`format` script, and run `biome ci` in
      the Phase 2 workflow.
- [ ] Pin `@crxjs/vite-plugin` to an exact version (a caret on a beta plugin can
      break the extension build); align TypeScript ranges across workspaces
      (root `^5.4` vs extension `^5.6`).
- [ ] Enable `noUncheckedIndexedAccess` in `tsconfig.base.json` and fix fallout
      (mostly `auth.ts`/anchoring).
- [ ] Add server tests (`test:server`): `verifyToken` (tampered/expired/revoked),
      WS upgrade token extraction, rate-limit windows. Add a service-worker
      bridge test (port re-establish on worker restart).
- [ ] Add `apps/extension/.env.development` to `.gitignore` (currently
      untracked, matched by no ignore rule).

## Verification

Run after each phase where it applies:

- `bun run typecheck`
- `bun run test` (and `test:server` once added)
- `bun run build:extension`
- For Phase 1: restore drill 鈥?take a backup, restore into a scratch dir, boot
  the server against it, confirm lenses + a redeemed token still work.
- For Phase 3: revoke a user, confirm their live socket is closed within one
  prune interval.
- For Phase 4: hit `/api/status` with the DB mount read-only; confirm it now
  reports not-writable.

## Links

- `docs/technical/server-bottlenecks.md` (guardrails + recommended next work)
- `docs/project-status.md` (implementation truth)
- `docs/features/beta-stabilization.md` (parent status feature)
- `docs/beta-hardening-plan.md` (token recovery)
- `apps/server/README.md`
