# Production Incident: Expired HTTPS Certificate

Date of incident: 2026-10-29
Affected service: lumen public beta, especially Companion WebSocket sessions
Severity: High for live Companion; lower for ordinary local-only extension use
Status: Resolved

## User-visible impact

The extension could no longer establish the Companion WebSocket connection to
`wss://kuwaaa3984.cloud/lumen/ws`. Companion appeared disconnected even though
the Bun server and its local health endpoint were still running. Ordinary API
traffic through HTTPS was also at risk because browsers reject an expired TLS
certificate before the request reaches the application.

## Detection and timeline

- **2026-10-28 22:59:59 UTC:** the previously installed TrustAsia certificate
  reached its `notAfter` time.
- **2026-10-29:** a Companion connection failure was reported.
- **2026-10-29:** the VPS local endpoint returned `200 {"ok":true}` from
  `127.0.0.1:3000/api/health`; the Bun container and port 3000 were healthy.
- **2026-10-29:** certificate inspection showed `notAfter=Oct 28 22:59:59
  2026 GMT`. This separated the TLS failure from an application or Companion
  protocol failure.
- **2026-10-29:** the public certificate was replaced with a Let's Encrypt
  certificate for `kuwaaa3984.cloud` and `www.kuwaaa3984.cloud`, valid until
  **2027-01-27 05:23:32 UTC**.
- **2026-10-29:** OpenResty was tested, restarted, and the public API returned
  HTTP 200. A WebSocket handshake reached the application and returned
  `401 missing token`, proving that TLS and the `/lumen/ws` proxy path were
  working again.
- **2026-10-29:** Certbot renewal was configured with stop/start hooks for the
  OpenResty process and a deploy hook that copies renewed files into the
  OpenResty certificate directory and reloads it.
- **2026-10-29:** `certbot renew --dry-run --no-random-sleep-on-renew` passed.

## Root cause

The production certificate was manually installed under
`/usr/local/openresty/nginx/conf/cert/`, but it was not connected to a working
renewal workflow. Certbot had no renewal record for the previously installed
certificate. The server therefore continued serving a certificate that expired
without a monitoring check or a release gate detecting the upcoming expiry.

The application itself was healthy. The extension production configuration was
also correct: it used `https://kuwaaa3984.cloud/lumen`, which derives the
correct `wss://kuwaaa3984.cloud/lumen/ws` endpoint.

## Contributing risks

- Certificate expiry was not checked in a scheduled external or VPS health
  check.
- The certificate source and the OpenResty certificate path were manually
  synchronized rather than managed by one renewal hook.
- A local server health check did not cover the public TLS and WebSocket path.
- The production extension build can fall back to `http://localhost:3000` when
  `VITE_LUMEN_API_BASE` is missing; this is a separate configuration risk that
  can look like a server outage.
- Existing backup and observability work remains incomplete; see
  [Beta Ops Hardening](../features/beta-ops-hardening.md).

## Repair performed

The repair kept the existing OpenResty route and Bun server intact:

1. A new Let's Encrypt certificate was issued for both public hostnames.
2. The certificate and private key were installed at the paths referenced by
   the OpenResty HTTPS virtual host.
3. OpenResty configuration was tested and the process was restarted.
4. Certbot renewal metadata was configured to stop OpenResty while a standalone
   challenge binds port 80, then start it again.
5. A deploy hook was added at
   `/etc/letsencrypt/renewal-hooks/deploy/lumen-openresty.sh` to copy the renewed
   certificate and key, validate OpenResty, and reload it.
6. The public API, TLS certificate, and unauthenticated WebSocket handshake
   were checked after repair.

The deploy hook and renewal configuration are VPS state. If the VPS is rebuilt,
these must be recreated from the procedure in the operations standards; they are
not represented by a local secret or certificate file in this repository.

## Prevention and follow-up

Completed:

- Automatic renewal is configured and a dry-run passed.
- The public endpoint and WebSocket handshake are now part of the outage check.
- The operational procedure and this incident are linked from the project docs.

Required follow-up:

- Add a scheduled certificate-expiry check with an alert threshold of at least
  30 days.
- Add an external check for `/lumen/api/health` and `/lumen/ws`, not only a
  loopback check on the VPS.
- Make production builds fail clearly when `VITE_LUMEN_API_BASE` is absent or
  points at localhost.
- Add a small release record containing the deployed revision, public base URL,
  certificate expiry, and verification output.
- Continue the backup and observability work tracked in
  `docs/features/beta-ops-hardening.md`.

## Evidence and validation commands

Use the following commands with the project-specific host configuration. Do not
paste tokens or private key contents into an incident record.

```bash
curl -sS -i https://kuwaaa3984.cloud/lumen/api/health

curl -sS -i --http1.1 \
  -H 'Connection: Upgrade' \
  -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: SGVsbG9XZWJTb2NrZXQ=' \
  https://kuwaaa3984.cloud/lumen/ws

openssl s_client -connect kuwaaa3984.cloud:443 \
  -servername kuwaaa3984.cloud </dev/null 2>/dev/null \
  | openssl x509 -noout -dates -issuer -subject
```

A WebSocket response such as `401 missing token` is useful in this check: it
shows that TLS and proxy routing reached the application. It is not an
application-authentication success.
