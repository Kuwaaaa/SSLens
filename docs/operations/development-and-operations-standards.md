# Development and Operations Standards

Status: active for the pre-release beta
Last reviewed: 2026-10-29
Owner: lumen maintainers and the authorized production operator

This document is the gate for changes that can affect the public extension,
Bun server, WebSocket sessions, OpenResty, TLS, the VPS, or production data.
It complements `AGENTS.md`, `docs/project-status.md`, and
`docs/features/beta-ops-hardening.md`.

## 1. Read-before-work rule

Read this document before any of the following:

- publishing or rebuilding the production extension;
- deploying or restarting the server;
- changing `VITE_LUMEN_API_BASE`, server environment, ports, DNS, OpenResty,
  TLS, WebSocket authentication, or service-worker connection code;
- changing database, key, backup, migration, or restore behavior;
- investigating a production outage, a failed Companion connection, or a
  public API failure.

Before a release, also read the current [Project Status](../project-status.md)
and the relevant application README. Before a certificate or reverse-proxy
change, read [the expired-certificate incident](./production-incident-2026-10-29.md).

## 2. Source-of-truth and configuration rules

- `docs/project-status.md` is the implementation and release-state source of
  truth. Update it when the running deployment or release gate changes.
- `docs/ARCHITECTURE.md` describes architectural intent. If it differs from
  the current VPS, document the difference in `docs/operations/` and correct the
  relevant deployment note rather than silently relying on memory.
- Production API configuration must be explicit. A production build must use
  `https://kuwaaa3984.cloud/lumen` or the currently approved public base URL.
  It must never silently fall back to `http://localhost:3000`.
- Do not commit `.env` files, access tokens, private keys, database files,
  certificate files, or built production artifacts unless the repository
  explicitly declares them public.
- Keep server, extension, shared schema, and URL package changes compatible
  with the deployed release shape. A public URL or WebSocket path change is a
  deployment change, not only a frontend change.
- When a running deployment differs from the docs, record the difference and
  either reconcile it or mark the deviation with an owner and expiry date.

## 3. Development gates for connection-sensitive changes

For changes to the service worker, `useWsBridge`, Companion room state,
WebSocket server routes, authentication, or public configuration:

1. Read the relevant implementation and callers before editing.
2. Run the extension typecheck and focused tests.
3. Build the extension with the intended production environment and inspect the
   output for the approved public API and WebSocket base.
4. Test a real authenticated two-user or equivalent Companion flow when the
   protocol or event routing changes.
5. Verify reconnect behavior after a service-worker restart, server restart,
   and temporary network failure.

The minimum extension checks are:

```powershell
bun x tsc -p apps/extension/tsconfig.json --noEmit
bun run test:extension
bun run build:extension
rg -n "localhost:3000|kuwaaa3984.cloud|wss://|ws://" apps/extension/dist
```

A build containing `localhost:3000` is a release blocker unless the build is
explicitly labeled as local development or HTTP beta.

## 4. Release procedure

Before release:

- Confirm the intended revision and the current deployment target.
- Read `docs/project-status.md` and the relevant operations procedure.
- Run the required typecheck, tests, and production build.
- Confirm migrations are additive, reviewed, and backed by a tested rollback or
  restore path.
- Confirm the public base URL and WebSocket URL in the generated extension.
- Take or verify a database backup according to the current backup procedure.
- Record a release note with date, revision, operator, target, and known risks.

During release:

- Prefer a versioned release directory and an explicit active-release switch.
- Keep the previous known-good release available until post-release checks pass.
- Do not replace a live SQLite database by copying `-wal` or `-shm` files. Use a
  SQLite-aware backup or stop writers before copying.
- Make one operational change at a time when diagnosing a failure.
- Do not restart unrelated services to solve a lumen problem.

After release:

- Check `GET /lumen/api/health` through the public HTTPS hostname.
- Check the TLS certificate dates and hostname.
- Check the WebSocket upgrade path. An authentication response is acceptable
  for an unauthenticated probe; TLS or proxy errors are not.
- Open a real test page, reload the extension if needed, join Companion, and
  verify presence plus one representative live event.
- Check server logs for startup, migration, WebSocket, and repeated error lines.
- Record the verification result and release revision in the status or release
  record before declaring the release complete.

## 5. TLS and reverse-proxy rules

- The public hostname must have a monitored expiry date and an alert threshold
  of at least 30 days.
- Certificate renewal must have both: a challenge method that works with the
  current port ownership, and a deploy hook that installs the renewed files at
  the paths the reverse proxy actually reads.
- After any certificate or OpenResty change, run `nginx -t`, reload or restart
  deliberately, and verify the public HTTPS endpoint from outside the VPS.
- A loopback health check is insufficient. The public path can fail because of
  DNS, firewall, TLS, or reverse-proxy configuration while port 3000 remains
  healthy.
- `/lumen/` must preserve WebSocket Upgrade and Connection headers when proxying
  to Bun. Test `/lumen/ws` after every proxy or hostname change.
- Keep certificate and private-key permissions restricted. Never include key
  material in logs, issue comments, screenshots, or tracked files.
- If the VPS is rebuilt, recreate and test the Certbot renewal and OpenResty
  deploy hooks before directing users to the new host.

Current VPS certificate locations and hooks are documented in
[Operations README](./README.md) and the [2026-10-29 incident](./production-incident-2026-10-29.md).

## 6. Data, backup, and recovery rules

- Treat `data/lumen.db` and the server signing keys as production data.
- Use SQLite `.backup` or `VACUUM INTO` for live database backups; do not rely
  on a raw copy of a database with an active WAL.
- Back up signing keys separately and protect them as carefully as the database.
  Losing the keys invalidates existing bearer tokens.
- Keep at least one off-box backup and periodically perform a restore drill into
  a scratch directory.
- Document recovery point, recovery time, restore owner, and the first health
  checks after restore.
- Until durable backup automation is shipped, treat backup coverage as a known
  release risk and keep the issue visible in `beta-ops-hardening.md`.

## 7. Observability and incident response

For each production incident, record:

- first observed time and timezone;
- user-visible impact and affected surface;
- what was healthy and what was not;
- commands, status codes, logs, or certificate evidence used for diagnosis;
- root cause and contributing risks;
- exact repair and validation;
- prevention work, owner, and follow-up status.

The first diagnostic split for a failed Companion connection is:

1. Is the public HTTPS certificate valid for the hostname?
2. Does the public API health endpoint return successfully?
3. Does `/lumen/ws` reach the application through a WebSocket upgrade?
4. Does an authenticated client join the room and receive presence?
5. Does the event route work for a representative Companion action?

Do not restart the server before checking these layers. A healthy local Bun
process does not prove that the public TLS or WebSocket path is healthy.

## 8. Change and rollback rules

- Every production change must have a named operator, target, reason, expected
  result, and rollback or recovery action.
- Keep changes small enough that one failed check identifies the likely cause.
- Preserve the previous release, configuration backup, and certificate backup
  until validation is complete.
- If a release fails health or Companion checks, stop rollout, restore the last
  known-good release or configuration, and record the failure before attempting
  a second repair.
- Never use `git reset`, delete production data, or overwrite an unknown active
  release as an outage response.
- A rollback is incomplete until public API, TLS, WebSocket, and Companion
  checks pass again.

## 9. Documentation maintenance

Update the operations docs when:

- the public hostname, port, proxy, certificate mechanism, process manager,
  release layout, or backup strategy changes;
- a production incident reveals a new failure mode;
- a release gate or verification command changes;
- an item in `beta-ops-hardening.md` is completed or its risk changes.

Add new procedures to `docs/operations/README.md` and link them from the
relevant index page. Keep incident documents immutable as historical records;
add a follow-up update or a new incident record instead of rewriting the facts.
