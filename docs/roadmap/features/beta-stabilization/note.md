# Beta Stabilization

Status: ongoing
Progress: 62
Current stage: Dogfood and operational follow-up
Last worked: 2026-11-13

## Resume Point

Continue manual dogfood and choose always-on offsite storage/alert delivery.
The deployed backup/observability baseline and its limits are recorded in
`docs/operations/README.md`; the broader ops hardening plan remains open.

## VPS baseline verification (2026-11-13)

Latest owner policy: archive only on changes. The VPS still checks hourly, compares
logical business DB state/keys/configuration/release against the verified prior
archive, and skips unchanged content, WAL/checkpoint changes and healthcheck rows.
Retain 168 changed full versions; monitor detection freshness. Six tests pass on
Windows/Linux, with two live unchanged checks producing no archive. Local automatic
pulls remain canceled; existing archives were retained.

Owner follow-up: the combined Windows backup/public-health task was stopped and
unregistered. Local automatic pulls and bundled external checks are canceled;
previously downloaded archives remain. VPS backup/monitor timers continue.

`20261113-ops-hardening` is live. Root disk use fell from 93% to about 82%; a
spinning abandoned interactive Hermes CLI was stopped, logs bounded, inactive
caches reclaimed, 1 GiB swap installed and service memory limits persisted.
Hourly private WAL-safe DB/key/config snapshots retain 168 completed archives.
Five-minute host checks and a restricted Windows off-box/public probe task are
installed. The Windows task requires an online, logged-in workstation; no push
alert or independent always-on backup destination is configured.

Main-DB committed-write diagnostics, five-minute HTTP error counts and sanitized
slow-request logs are deployed. Three backup tests on both OSes, 34 local server
tests, 187 extension tests, scoped typechecks, production-base isolated build,
18 VPS tests and actual archive restore/two-user Companion/restart acceptance
pass. All 46 Lens survive recovery. Live health/status/public probes pass. The
first activation auto-rolled back on an early Docker health check; final
activation waits for healthy. Previous release and business backups are retained.

Dependency maintenance: updated `server-api`; added `server-operations` for
archive/check ownership and inferred schema/auth/HTTP assumptions. Inspected
`server-database`, `server-auth` and `server-websocket`; no provider behavior
change or business migration. WS callback/close diagnostics and the broader
auth/abuse work remain open. Declarations remain advisory, not reviewed evidence.

## Goal

Keep the current page-bound Lens loop stable enough for small-cohort beta use.

## Scope

- Production API-base build guard.
- Canonicalization tests for query-heavy URLs.
- Companion mode retests after service-worker or WebSocket changes.
- Operator report queue review.
- Manual dogfooding of long Lens reading.
- Local/server data backup before broader use.

## Out Of Scope

- Durable companion or Lounge history.
- Atlas UI.
- Public reputation systems.
- Default floating danmaku.

## Current State

The implementation is in pre-release beta stabilization. Current status lives in
`docs/project-status.md`.

## Next Actions

- Run focused automated tests.
- Run manual smoke checklist from `docs/project-status.md`.
- Review open reports.
- Choose always-on offsite storage and an operator alert channel; continue the
  remaining scoped WS auth/abuse and error/close observability work.

## Decisions

- Solo reading remains default.
- Companion mode remains opt-in.
- Lens cards are the durable unit.

## Verification

- `cmd /c bun run typecheck`
- `cmd /c bun run test`
- `cmd /c bun run build:extension`
- Manual smoke checklist in `docs/project-status.md`

## Agent Update Protocol

Use `docs/project-status.md` as implementation truth. Update this feature only
when beta stabilization status changes materially.

## Links

- `docs/project-status.md`
- `apps/extension/README.md`
- `apps/server/README.md`
