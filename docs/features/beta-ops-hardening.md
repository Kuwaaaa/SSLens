# Beta Ops Hardening

Status: planned
Progress: 0
Current stage: Plan recorded
Last worked: 2026-09-22

## Goal

Close the long-term development and operations gaps that a code+docs audit
surfaced, so the current page-bound Lens beta can survive disk loss, restarts,
misconfiguration, and a growing invite cohort — without violating the beta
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

## Phase 1 — Data durability (highest risk, least product surface)

Rationale: data and identity loss is irreversible. `docs/ARCHITECTURE.md`
advertised Litestream→R2 (RPO ~10s) but no Litestream config exists
(`apps/server/README.md` lists it under "not implemented"); the only backup is
a deploy-time `cp -a` of a live WAL DB in `scripts/deploy-lumen-vps.ps1` (~L148).

- [x] Correct ARCHITECTURE.md / ARCHITECTURE.zh.md to mark Litestream as
      planned, not shipped. (done 2026-09-22)
- [ ] Add a scheduled, WAL-safe backup: `sqlite3 data/lumen.db ".backup <dst>"`
      or `VACUUM INTO`, run by cron/systemd timer, retained N days, copied
      off-box. Never `cp` a live `-wal`/`-shm`.
- [ ] Back up `data/keys.json` separately and immutably. Losing it invalidates
      every 365-day token (`auth.ts:52`) with no self-serve recovery, because a
      registered handle cannot re-redeem (`routes.ts:66-69`).
- [ ] Make the deploy-time snapshot in `deploy-lumen-vps.ps1` use `.backup`
      instead of `cp -a`, or checkpoint+stop writers before copying.
- [ ] Implement the operator-assisted token recovery path promised in
      `docs/beta-hardening-plan.md` (reset CLI or one-time recovery code) before
      widening invites.

## Phase 2 — CI (highest leverage, smallest change)

Rationale: `.github/` does not exist; `typecheck`/`test`/`build` only ever run
by hand. Nothing guards `main`.

- [ ] Add `.github/workflows/ci.yml`: `bun install --frozen-lockfile` then
      `bun run typecheck && bun run test && bun run build:extension` on push/PR.
- [ ] Ensure the workflow fails on any non-zero step (it should by default).

## Phase 3 — WebSocket auth lifecycle (封禁真正生效)

Rationale: `ws.ts:196-209` verifies the token only at upgrade; expiry and
`token_revocations` are never re-checked for the life of a socket, so a revoked
user keeps a working connection until they disconnect.

- [ ] Store the raw token (or `sub`+`iat`) on `WSData`.
- [ ] Re-run `verifyToken` + revocation check in the `pruneWsMemory` interval
      (`index.ts:174`); close sockets that fail.
- [ ] Accept the token only via the `lumen-token.` subprotocol; drop the
      `?token=` query fallback (`ws.ts:164-171`) so tokens stop leaking into
      logs/proxies.

## Phase 4 — Observability (the docs' stated #1 next bottleneck)

Rationale: `server-bottlenecks.md` §6 asks for slow-request logging and WS
counters; none exist, and `/api/status` gives false signal.

- [ ] Fix the `/api/status` writability probe (`index.ts:184-193`): it writes a
      TEMP table, which succeeds even when the main DB is read-only / disk full.
      Probe a real persistent `_healthcheck` row instead.
- [ ] Add per-request duration logging above a threshold (path + elapsed).
- [ ] Replace the monotonic never-decaying `recentErrorCount` (`index.ts:27`)
      with a windowed error rate; count async-handler and WS errors too.
- [ ] Log WS close codes in `ws.ts` `close()`.

## Phase 5 — Config fail-fast + abuse guards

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

## Phase 6 — Moderation accountability + engineering hygiene

Rationale: destructive operator actions leave no trail; no lint/format; loose
deps. Aligns with `operator-console` audit-logging next-action.

- [ ] Add a `moderation_audit` table (actor, action, target, ts) written in the
      same transaction as delete/revoke/report-review; stop hard-deleting the
      associated `reports` on lens delete (`routes.ts:695-697`) — soft-delete or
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
- For Phase 1: restore drill — take a backup, restore into a scratch dir, boot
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
