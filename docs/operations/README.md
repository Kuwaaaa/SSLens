# Operations Documentation

This directory is the operational source of truth for the current lumen beta.
It records production incidents, release gates, and the recurring development and
operations rules needed to keep the extension, Bun server, WebSocket path, and
VPS deployment aligned.

## Required reading

Read the documents below before the corresponding work begins:

| Situation | Required documents |
| --- | --- |
| Preparing or reviewing a production release | [Development and Operations Standards](./development-and-operations-standards.md), [Project Status](../project-status.md), and the relevant server or extension README |
| Changing the server, WebSocket bridge, service worker, public API base, OpenResty, TLS, or deployment scripts | [Development and Operations Standards](./development-and-operations-standards.md) and [Architecture](../ARCHITECTURE.md) |
| Renewing or replacing certificates, changing DNS, or changing reverse-proxy routes | [Development and Operations Standards](./development-and-operations-standards.md) and [Incident: expired production certificate](./production-incident-2026-10-29.md) |
| Restarting or maintaining the VPS | [Development and Operations Standards](./development-and-operations-standards.md) and the current deployment notes in [Project Status](../project-status.md) |
| Investigating a production outage or degraded Companion | [Incident: expired production certificate](./production-incident-2026-10-29.md), then [Development and Operations Standards](./development-and-operations-standards.md) |
| Planning backups, observability, or recovery work | [Beta Ops Hardening](../features/beta-ops-hardening.md) and [Development and Operations Standards](./development-and-operations-standards.md) |

A change is not operationally complete until the applicable verification steps
have been run and the result has been recorded in the relevant status or change
record. Do not use this directory as a substitute for secrets, shell history,
or an unreviewed deployment draft.

## Current production shape

As of 2026-11-13, the public beta uses:

- Extension production API base: `https://kuwaaa3984.cloud/lumen`.
- Public HTTPS and WebSocket entry: `https://kuwaaa3984.cloud/lumen/` and
  `wss://kuwaaa3984.cloud/lumen/ws`.
- OpenResty on the VPS, proxying `/lumen/` to the Bun server on
  `127.0.0.1:3000`.
- The Bun server running in the `lumen-server` container.
- Active application release: `/opt/lumen/releases/20261113-ops-hardening`;
  release/backup/rollback evidence is in the dated server README deployment record.
- Companion peer audio signaling is deployed; traversal is currently direct-only.
  TURN application credentials remain unset pending cloud ingress validation.
  The installed default coturn service is masked; relay trials use a separate
  expiring acceptance unit, not an enabled production relay.
- Let's Encrypt certificate files under `/etc/letsencrypt/live/kuwaaa3984.cloud/`,
  copied into the OpenResty certificate directory by a deploy hook.

If the running deployment differs from this description, update this directory
and `docs/project-status.md` in the same change. A deployment that works but is
not documented is operational drift.

## Host, recovery and monitoring baseline (2026-11-13)

Current backup policy (owner follow-up, 2026-11-13): the hourly timer checks for
changes but publishes an archive only when logical business SQLite state, signing
keys, backed-up Compose configuration or the active release changes. It compares
against the last verified archive, including archives created before this policy.
SQLite WAL/checkpoint changes and the operational `lumen_healthcheck` table are
excluded from change detection. A temporary consistent SQLite snapshot is used
for comparison and removed after the check; unchanged runs create no retained
backup and do not advance/prune the archive pointer. Each changed backup remains
a complete, independently restorable archive, not a delta chain. Retention is 168
changed versions, not a guaranteed seven-day time window. Existing archives stay.
`last-check.json` records successful created/unchanged decisions; host monitoring
checks that detection ran within two hours rather than requiring a new archive.
Six backup tests pass on Windows/Linux; two live unchanged runs both skipped.

Owner follow-up on 2026-11-13: the Windows **lumen VPS backup and public health**
task was stopped and unregistered at the owner's request. Automatic workstation
backup pulls and its bundled external health checks are no longer active.
Previously downloaded private archives were retained. VPS hourly backups and
five-minute host monitoring remain active. The Windows installation description
below records the earlier setup and available manual tooling, not current automation.

The owner authorized this maintenance after the November 12 health investigation.
Codex operated the existing VPS; no proxy route, certificate, extension deployment
or media relay configuration changed. The prior application release
`20261112-companion-audio` remains available for rollback.

- Root disk use fell from 93% to approximately 82% (about 6.8 GiB available after
  keeping the new candidate). Journald is bounded to 512 MiB / 14 days, with 2 GiB
  kept free. One unused, untagged June Docker image and inactive npm/pip caches were
  removed. Existing containers, tagged images, application releases and business
  backups were retained. OpenResty logs rotate daily/at 20 MiB with seven copies;
  copy-truncate preserves running workers but can lose a small concurrent log window.
- An orphaned interactive Hermes CLI with a deleted terminal was terminated after
  capturing process/strace evidence; CPU subsequently sampled near 100% idle.
  The November 12 OOM kernel record was retained privately before journal cleanup.
  The OOM victim was not lumen; the originating workload remains unconfirmed.
- `/swapfile` provides 1 GiB with swappiness 10. Live and Compose-persisted limits
  are 512 MiB RAM / 768 MiB RAM+swap for lumen, and 1 GiB / 1.5 GiB each for NapCat
  and AstrBot. DrugManager web has MemoryHigh=512 MiB / MemoryMax=1 GiB. These
  are containment limits, not measured peak-capacity guarantees.
- Compose log limits are 10 MiB x 3 files. They are active for the recreated lumen
  container; existing NapCat/AstrBot containers adopt logging changes on their next
  recreation. Those unrelated services were not restarted.

`scripts/ops/install-lumen-ops.sh` installs the following reviewed host procedures:

- `lumen-backup.timer`: hourly change detection with Python SQLite online backup, integrity check, signing
  keys and Compose configuration in a private atomic archive. Completed archives
  live in `/opt/lumen/backups/scheduled/`, with `latest.tar.gz` pointing to the last
  successful archive. Keep 168 changed snapshots; a failed run preserves the last
  good pointer and does not prune it. Changes are checked hourly, not by streaming
  replication. Manually run `systemctl start lumen-backup.service` before maintenance.
- `lumen-monitor.timer`: every five minutes checks disk, available memory, load,
  HTTP liveness, SQLite quick-check, backup freshness, container health, recent
  kernel OOM and certificate expiry within 30 days. Results are private JSON at
  `/var/lib/lumen-ops/health.json` and journald; failures make the unit fail.
- `scripts/ops/install-lumen-client-task.ps1` installs the Windows task **lumen VPS
  backup and public health** every 30 minutes. It pulls completed archives to
  `%LOCALAPPDATA%/lumen/vps-backups`, checks SHA-256 on first download, retains 168
  copies and checks public HTTPS health, unauthenticated WS 401 and the served TLS
  certificate. Script/data ACLs restrict access to the current user and SYSTEM.
  It requires this workstation to be online with that Windows user logged in.
  Latest external results are `health.json` there and the task's LastTaskResult.

There is no independent always-on backup destination or push notification channel.
Journald/task failures require review; they are not proof that an operator received
an alert. Rebuild recovery requires reinstalling the units from `scripts/ops/`.

Recovery validation: verify the private archive's `manifest.json` checksums, extract
into a fresh mode-0700 scratch directory, then run `scripts/ops/verify-lumen-server.ts`
with `LUMEN_ACCEPTANCE_DB` and `LUMEN_ACCEPTANCE_KEYS` pointing at the restored files.
The verifier makes further scratch copies; it never boots against the live database.
The actual VPS archive passed this drill with all 46 Lens preserved, authenticated
two-user Companion, socket cleanup, token verification after restart and reconnect.

Operator `/api/status` now commits a bounded diagnostic row in main SQLite,
reports five-minute HTTP error counts and retains WS counters. HTTP requests slower
than 500 ms log method, normalized route, response status and duration, excluding
query strings, bearer tokens and dynamic IDs. `/api/health` remains liveness only;
WS callback errors/close-code instrumentation and independent alert delivery remain
follow-up. The additive `lumen_healthcheck` table is ignored by the previous release.

Private change/rollback records are under `/opt/lumen/backups/host-hardening-*` and
`ops-release-*`. Restore saved configuration to undo host limits; remove the installed
units/timers to undo automation. Do not disable swap without checking available RAM.
For application rollback, switch `/opt/lumen/current` to the prior release and run
`docker compose up -d --no-deps --force-recreate --wait --wait-timeout 90 lumen-server`
from `/root/dockerServers/lumen-server`, then verify public health and WS entry.
The first activation was automatically reverted because the gate checked Docker's
health before its first successful probe. The corrected activation waits for healthy;
do not bypass the health gate to avoid this startup race.

## Maintenance rules for this directory

- Keep incident records factual, dated, and tied to observed evidence.
- Record the user-visible impact, detection path, root cause, repair, validation,
  and prevention work for every production incident.
- Update the standards when a release or incident exposes a new recurring risk.
- Link new operational procedures from this README and from the relevant index
  page; do not leave procedures discoverable only through search.
- Never put tokens, private keys, database copies, or private host details into
  tracked documentation.
- Prefer commands that are safe to rerun and include a verification step.
- When a procedure changes production state, record the date, operator, target,
  and rollback or recovery path.
