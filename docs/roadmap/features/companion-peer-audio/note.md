# Companion peer audio implementation plan

Approved direction: prepared audio files, UI anonymity, direct connections preferred, bounded TURN fallback, no server media storage.

## Boundaries

Peer facilities own connection negotiation and lifecycle, not tracks or queue rules. File transfer owns chunking, backpressure, size/integrity validation and cancellation. Companion owns permission scope, track metadata, cache retention and explicit listening.

## Implementation sequence

1. Add shared bounded peer-file metadata and validated signaling messages. Keep legacy URL tracks compatible. Assign random server-owned peer session ids per joined socket; never use account ids as transport endpoints. Authorize each signal in the current room and current resource, rate limit it, and send only to the destination socket.
2. Generate short-lived TURN REST credentials from server configuration. Do not ship shared secrets to clients. Missing TURN is reported as direct-only, not guaranteed connectivity. Relay bandwidth quotas remain an operator requirement.
3. Introduce an extension offscreen runtime, with lazy creation, per-document ownership and teardown on leave, disconnect, navigation and expiry. Keep WebSocket in the worker. The generic connection module has no Companion imports.
4. Implement ordered 16 KiB file chunks, backpressure, timeout, cancellation, 20 MiB file / 60 MiB session budget, SHA-256 verification and a 30-minute transport lifetime (current opted-in playback may outlive it). No resumable or multi-source transfer. File bytes cross the extension bridge in bounded chunks, never WebSocket.
5. Add local audio file selection with editable title and IP disclosure; publish only title, media type, size, digest and ephemeral source session. Join listening explicitly, fetch and verify before playback, then align to current room progress. Keep legacy direct links and local volume controls. Show source-unavailable, progress and retry states without exposing uploader identity.
6. Verify forged/cross-room signaling, departed sessions, malformed metadata, oversized/truncated/corrupt transfers, cancellation, cache cleanup, legacy behavior, and real two-peer Chromium transfer. Update canonical roadmap stages and existing status docs with actual evidence.

## Acceptance and operational limits

No file reaches server storage or signaling messages. Leaving closes connections and revokes local playback URLs. A panel dismissal does not stop opted-in playback. Source departure prevents new downloads but a fully received listener may continue while joined. No automatic cached-listener redistribution. Public deployment and NAT/TURN cross-network acceptance require configured infrastructure and are not inferred from local browser checks.

## Acceptance follow-up (2026-11-12)

The audio modal now reuses `useCompanionFocus` for Tab containment, Escape before
the parent panel and trigger focus restoration. The standalone audio/browser test
is available as `bun run test:companion:audio:browser` and passes with real non-silent
media, explicit listening, shared controls, failed-link retry and leave cleanup.
The broader `bun run test:companion:browser` suite also passes after correcting its
storage mock's string-key support, stale locators and test-server port selection.
File watching is disabled to prevent other fixtures from reloading the test page.

Expanded `bun run test:peer:browser` passes under the user-gesture autoplay policy,
covering late timeline alignment, local volume/stop, shared pause/resume, cached
resume without a new transfer and expired-source retry in addition to the existing
integrity and teardown checks. Its initial 20-second transfer wait timed out; the
final test allows 40 seconds and emits diagnostics on timeout. The 31 peer tests,
176 extension tests and extension typecheck pass. These are local isolated runs;
authentication is bypassed only in the MV3 fixture. No production or cross-network
NAT/forced-TURN acceptance was performed.

Module maintenance: added scoped `companion-listening` and `peer-transfer`
declarations, associated both with this Feature and recorded the consumer's
transport dependency as inferred. Server/bridge dependency coverage is incomplete.

## Forced TURN acceptance (2026-11-12)

`bun run test:peer:turn` accepts dedicated `LUMEN_TEST_TURN_URLS` and
`LUMEN_TEST_TURN_SECRET` environment configuration. A probe injected only into the
temporary acceptance build forces relay and inspects selected pair types/protocol/
bytes without exporting addresses or credentials. Actual server-minted one-hour
credentials were accepted by temporary WSL coturn 4.5.2. UDP and TCP runs pass
byte-identical 960,044-byte transfer and the existing playback/lifecycle checks;
both selected pairs are relay/relay. A deliberately wrong secret produces an explicit
failure with no direct fallback or media playback and passes leave cleanup.

The direct-only regression, 31 peer tests, extension and probe typechecks pass.
The shared secret was verified absent from the extension build. No production code,
connection policy or VPS configuration changed. Module declarations were inspected;
public contracts/dependencies are unchanged and the provider check recommendation
is updated for the new relay harness. Server/bridge coverage remains incomplete.

The temporary service bounds were 4 allocations/user, 8 total, 1 MiB/s per session
and 4 MiB/s combined. This does not verify saturation behavior or approve a production
budget. Independent access networks, TURN/TLS and public deployment remain pending.
See the server README's dedicated TURN acceptance section for repeatable commands.

## Cache lifecycle hardening (2026-11-12)

Playback URL ownership now lives in `AudioPlaybackCache`; offscreen endpoint
ownership lives in `PeerRuntimeHost`. The current locally opted-in track survives
TTL expiry, shared pause and panel dismissal. Local stop, track switch, end or
playback error releases protection and immediately revokes expired URLs. Transport
copies keep their 30-minute TTL, and retained playback still counts against the
60 MiB page budget. New downloads do not inherit the playback exception.

Normal teardown checks acknowledgement with three two-second attempts. Offscreen
polls worker-owned live endpoints every 30 seconds and renews 90-second leases;
ownerless runtimes expire with their partial imports, reservations and transfers.
Clear bypasses queued work. Import identity/generation and connection closure checks
prevent late hashing, negotiation or old runtime events from restoring cleared
state. Browser suspension can delay cleanup until timers resume; dropping references
and revoking URLs is not a promise of immediate physical memory erasure.

Module maintenance: updated provider lifecycle invariants, the consumer-owned
transport assumption and playback-cache path. Playback retention remains in
Companion; generic runtime leases remain below that boundary. Existing opt-in,
source-only serving and shared timeline behavior are preserved. Bridge/server
module coverage remains outside this scoped update.

Verification: 42 focused peer tests, 187 extension tests, extension typecheck,
non-silent audio/browser acceptance and the expanded direct MV3 suite pass. The
MV3 suite verifies expiry-safe playback/pause, expired Blob revocation on local
stop, acknowledged endpoint cleanup before the lease deadline, ownerless partial
import expiry, temporary network recovery, isolated server restart and actual
extension-worker termination/recovery. A worker-global marker proves its execution
context was replaced; Chromium can reuse the same target ID, so the final harness
uses the replacement context through CDP instead of waiting for a new Playwright
worker event. Retry transfers use the same 40-second timeout/diagnostics as initial
transfers after an intermittent 20-second retry timeout.

The isolated production build uses `https://kuwaaa3984.cloud/lumen`; inspection
finds no localhost fallback or acceptance probes. TTL and lease expiry use scoped
test-build clock injection, not 30-minute wall-clock waiting. This run does not
repeat forced TURN, independent-network or quota saturation acceptance. No production
service, configuration or data changed. Physical memory reclamation still depends
on browser GC and suspended timers resume later.

## VPS deployment and relay ingress follow-up (2026-11-12)

The owner requested continuing with the reachable VPS. The scoped candidate copies
`20261026161332-region-lens`, changes six server/schema source files and adds/updates
five focused tests. It preserves the deployed Lens/HTTP/schema behavior outside the
audio patch and introduces no DB migration, proxy, certificate or application env
change. Candidate 26 tests, source typecheck and authenticated real server smoke
pass. Active release is `/opt/lumen/releases/20261112-companion-audio`; the previous
release remains. Consistent DB/key/Compose backup is
`/opt/lumen/backups/20261112T102758Z-companion-audio` (DB quick-check: ok).
Rollback switches the symlink back and restarts only `lumen-server`.

Public HTTPS health, unauthenticated denial, authenticated distinct peer sessions,
anonymous audio metadata, destination-only routing, cross-room rejection and leave
notification pass using short-lived existing-user credentials. External Chromium
with real MV3 worker/offscreen/hooks transfers a byte-identical 960,044-byte WAV
through the authenticated production WebSocket; explicit opt-in, playback, panel
hide, cached playback after source leave and final cleanup pass. Both ICE pairs
are host/host because the pages share one workstation; cross-network media and
public forced-relay acceptance are not inferred. No durable Lens/user records were
created or edited for these checks. Verification helpers and the isolated build are
under `.tmp-peer/vps-audio`; no credentials were written to repo docs or output.

The app still reports direct-only (`relay: false`, TURN variables unset). Coturn
4.5.2 is installed with its default service masked. A separate expiring acceptance
unit listens on TCP/UDP3478 with UDP49160-49179 relay ports; authentication is
mandatory and private/loopback peer ranges are denied. Temporary limits are four
allocations/user, eight total, 512 KiB/s/allocation and 4 MiB/s aggregate. Local TURN
protocol tests confirm same-user fifth and distinct-user ninth allocation rejection
(486) and recovery after release. The original 1 MiB/s reservation hit aggregate
capacity sooner; the final profile permits eight reservations. Release accounting
is asynchronous and recovery is checked within five seconds. These checks do not
measure payload bandwidth saturation or establish a monthly production budget.

Public TCP3478 times out, and a host capture sees zero probe packets. Host INPUT
accepts non-SSH traffic; cloud security-group or instance firewall ingress is the
remaining suspected blocker. Forced TCP relay fails with connection timeout and
is recorded as failed, not accepted. The owner has been asked to allow TCP/UDP3478
and UDP49160-49179; application relay credentials will stay disabled until reachability
and forced-relay payload checks pass. No TLS/443 or unrelated service was changed.

Module maintenance: inspected server-websocket, server-peer-signaling,
server-companion, shared-schema and existing consumer assumptions; their declared
public contracts match this scoped deployment and need no semantic change. Coturn
operations/budget are outside that source-only inventory and remain unresolved.
Feature module associations are retained. See the server README deployment record.

## TURN ingress blocker retained (2026-11-13)

Owner retained the TURN port plan on 2026-11-13: TCP/UDP 3478 and UDP 49160-49179. This is not confirmation that ingress was opened. Public TURN acceptance remains blocked pending owner cloud security-group/instance firewall verification. Last tests on 2026-11-12 timed out and host capture saw no matching ingress packets; cloud filtering is suspected. Production audio remains direct-only, with application TURN credentials unset. After ingress confirmation inspect/restart the time-limited acceptance unit and repeat forced UDP/TCP payload and wrong-secret checks before enabling relay. Documentation only: no fresh tests or VPS changes. Module maintenance: no source/public contract/dependency changes; existing moduleRefs retained.
