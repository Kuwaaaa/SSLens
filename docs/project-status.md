# lumen Project Status

Date: 2026-11-13 (VPS health hardening; earlier records retained)
Status: pre-release beta stabilization

This is the current project snapshot for humans and AI assistants. It is the
source of truth for implementation status and near-term planning. For assistant
working rules and document routing, read `AGENTS.md` first.

The owner authorized the Operator Console VPS deployment on 2026-10-25.
Current deployment routes and verification are recorded below and in
`apps/server/README.md`; older deployment drafts remain historical reference.
Operational reading gate: before publishing or reviewing a release, restarting or
maintaining the VPS, changing TLS/DNS/OpenResty/WebSocket routing, changing the
service-worker connection path or public API base, or investigating a production
or Companion outage, read [docs/operations/README.md](operations/README.md)
and its linked [development and operations standards](operations/development-and-operations-standards.md).
The [2026-10-29 expired-certificate incident](operations/production-incident-2026-10-29.md)
is required reading for certificate and reverse-proxy work.

## Popup grouped-settings trial (2026-11-13)

The extension popup now trials a stable 292 x 354px home/settings shell following
the LinusBio reference. Home keeps reading mode, current-site state and local PDF
primary; Settings groups appearance, page controls and language, with nested brush
tuning. Back/Escape restores focus. Extension TypeScript and all 187 extension
tests pass. Isolated Chromium checks of the actual popup source pass for both
locales, signed-in/out, four themes, settings writes/errors, keyboard navigation,
PDF validation and a simulated same-origin File handoff. Chrome APIs were mocked;
actual toolbar-window/native chooser sizing and live signup are not verified by
this run. Owner visual review remains open in `extension-popup`.

The skin trial now exposes only LinusBio and Paper; Classic and Signal were
removed from the theme registry and popup. Brush tuning keeps its live preview
fixed at the top of the tuning section for every variant while the controls below
scroll.

## VPS health hardening (2026-11-13)

Latest owner policy: the VPS hourly task now detects changes and skips unchanged
business data/keys/configuration/release. Healthcheck-row and WAL/checkpoint changes
do not trigger archives. Keep 168 changed full recovery versions; monitor successful
change-check freshness rather than archive age. Six tests pass on Windows/Linux;
two consecutive live runs report unchanged and create no archive. Local backup
automation remains canceled. Existing archives are retained.

Owner follow-up: local backup automation was canceled on 2026-11-13. The combined
Windows backup/public-health task was stopped and unregistered; existing private
downloads were retained. VPS hourly backups and five-minute host checks continue.
The Windows task described in the original verification below is historical.

Owner-authorized maintenance reduced root disk use from 93% to about 82%
(6.8 GiB available after retaining the new release), bounded journald/OpenResty
logs, removed inactive package caches and one unused dangling image, and stopped
an abandoned Hermes interactive process spinning against a deleted terminal.
Subsequent CPU samples were near idle. A 1 GiB swap file and persistent business
memory limits now contain transient pressure; the November 12 OOM workload has
not been conclusively identified. Existing business backups and rollback releases
were preserved.

`20261113-ops-hardening` is the active lumen release. It adds committed main-DB
writability diagnostics, five-minute HTTP error counts and sanitized slow-request
logging. Hourly WAL-safe database/key/config archives retain 168 snapshots;
five-minute host checks report to private JSON and journald. A restricted Windows
task pulls off-box copies and checks public HTTPS/WS/TLS every 30 minutes while
this workstation/user session is available. Always-on offsite storage and push
alert delivery remain open. See [operations](operations/README.md) for rollback,
limits, timer/task locations and recovery instructions.

Verification: three backup tests pass on Windows and VPS; 34 focused server tests,
187 extension tests, scoped source/extension typechecks and an isolated production
extension build pass (approved HTTPS base present, localhost base absent). The VPS
candidate passes 18 scoped tests and source typecheck. An actual backup restores
all 46 Lens in an isolated server with authenticated two-user Companion, cleanup,
restart/token recovery and reconnect. Live operator status, container health,
public HTTPS/WS and host/external checks pass. The first activation automatically
rolled back on a premature Docker health check; the final gate waits for healthy.
No extension, proxy, certificate or TURN configuration was deployed.

## Roadmap project side navigation (2026-11-12)

`roadmap-project-side-navigation` keeps project switching available after the top
navigation scrolls out. Desktop uses a full-height, page-toned 176px rail with a
fine right separator and a top-aligned Projects label/list (refined 2026-11-13),
12px from the main area, and reserves its space from the initial loaded
multi-project layout, then fades in the vertical project list without resizing or
shifting cards. A threshold buffer and pointer/focus retention prevent flicker.
Narrow screens use a compact current-project disclosure. Dialogs suppress the dock;
single-project and static layouts retain their existing width. Six Roadmap browser
suites passed, including a dedicated navigation suite and actual-project visual
checks at 1440px and 390px. The canonical Feature contains screenshots and evidence.

## Roadmap Feature detail navigation (2026-11-12)

Repository dependency baseline follow-up: canonical module declarations now cover
31 modules, 56 provider contracts and 101 consumer assumptions across core
schema/identity, server, extension bridge, webpage/PDF/authoring and Roadmap
responsibilities. Fifteen Features have additive module associations. Validation,
resolved references, unambiguous owned paths and four hypothetical propagation
scenarios pass; module (65), peer (42), PDF (12+5), canonicalization, anchoring and
schema checks pass in the dirty checkout. Contracts remain declared/inferred;
no complete inventory, reviewed revision, browser/production acceptance or fresh
agent pilot is claimed. Remaining marker/region/image/shelf/interaction/operator
and operational boundaries are recorded in the module-contracts Feature note and
`dependency-baseline-20261112` Handoff. No application source behavior changed.

Feature details now open Overview with expanded Stages first, followed by execution
context and Next actions before iteration information. Organization is a separate
peer tab alongside Overview and Feature review. Fresh opens return to the top;
same-Feature mutations preserve the selected tab. API/static, desktop/mobile,
organization management, category and multi-project browser checks pass. Canonical
planning and acceptance semantics are unchanged. See the Studio Feature note.

## Roadmap dependency canvas (2026-11-12)

The owner-selected React Flow migration replaces the custom SVG viewport/router. React Flow owns graph interaction and ports; ELK owns automatic layered layout and orthogonal routes. The compact entry, grouped contracts, contextual direction cues, search/focus, reports and camera-preserving details remain. Local app-owned JS/CSS loads on demand without a CDN; restart Studio after changing graph sources. Verification: 114 Studio tests / 604 assertions, both typechecks and graph/category/navigation/main Roadmap browser suites pass. Real-project inspection loaded 31 nodes / 101 assumptions in 84 connections at desktop/mobile widths. See the [migration note](roadmap/features/roadmap-module-dependency-graph/note.md).

The module-dependency view now uses a compact overview entry and an on-demand modal canvas. It supports pointer-centered zoom, drag/keyboard panning, fit-all, layered/cycle-aware layout, search highlighting, bidirectional focus/expansion and camera-preserving declaration details. Graph and category browser suites, 112 Studio tests / 575 assertions and both Roadmap typechecks pass. The 45-node browser fixture fits desktop and 390px views; declared-only coverage and the pending fresh-agent pilot remain explicit. See the [graph feature note](roadmap/features/roadmap-module-dependency-graph/note.md).

The line-clarity follow-up groups multiple contracts into one counted module connection, uses separate hollow/filled endpoint ports and replaces stacked arrowheads with contextual direction cues. Rounded outside-lane routes avoid node bodies for cross-layer, cyclic and self-loop links. Expanded browser geometry checks include bundled contracts and high-degree nodes; graph, category and project-navigation suites pass. Canonical dependency identities and provider API/persistence semantics are preserved.

## Roadmap Feature categories (2026-11-12)

`roadmap-feature-categories` adds ordered project categories and one optional primary
category per Feature. The Studio overview defaults to categories with visible status,
and supports status grouping/filtering, remembered collapse preferences, category
management, individual assignment and batch assignment. REST, MCP and CLI share the
store and optimistic revision checks; static exports retain categorized browsing.

The acceptance exercise categorized 11 Roadmap/Agent workflow Features (10 visible,
one already archived) while preserving their existing planning, Program, acceptance,
evidence and notes. Canonical category definitions are `docs/roadmap/categories.json`.
The Feature note records checks, screenshots and the existing multi-file crash
limitation. Dependency declarations were updated for the catalog, transports and
overview; their coverage remains explicitly declared and scoped to this work.

## Companion audio VPS release (2026-11-12)

The owner requested continuing VPS work. The scoped server/schema patch is now
running at `/opt/lumen/releases/20261112-companion-audio`, replacing
`20261026161332-region-lens`. Consistent SQLite, key and Compose backups are under
`/opt/lumen/backups/20261112T102758Z-companion-audio`; snapshot quick-check is `ok`.
Only six production source files and five focused tests changed relative to the
previous release; unrelated local HTTP/schema/UI changes were excluded. No database
migration or proxy/certificate/environment change was required.

The VPS candidate passes 26 focused tests, source typecheck and real isolated
server startup/authenticated signaling. Public HTTPS health/auth/session/routing
checks pass. External Windows Chromium passes real MV3 audio transfer/playback with
byte-identical 960,044-byte media, explicit opt-in, panel dismissal, source leave
and cleanup. Selected pairs are host/host; the public WebSocket is exercised but
the two pages share one workstation, so this does not prove cross-network media.
The production container is healthy; previous-release rollback is retained.

TURN remains disabled in the application (`relay: false`). Coturn 4.5.2 is installed
with its default service masked; a separate bounded, expiring acceptance service
listens on 3478 and relays over UDP 49160-49179. Public TCP3478 probes time out and
no probe packets reach the host; forced TCP relay times out. Cloud ingress rules
need owner verification before relay is advertised. Temporary limits are 4/user,
8 total, 512 KiB/s/allocation and 4 MiB/s aggregate, not a monthly production budget.
Host-local authenticated allocation tests confirm the fifth same-user and ninth
distinct-user allocation return 486 and that released capacity recovers. Initial
larger per-allocation reservations consumed aggregate capacity earlier; the final
trial profile fits eight reservations. Payload bandwidth saturation is unverified.
See the server README's dated deployment record. Earlier no-deployment statements
below describe the historical local acceptance, not this release.

## Companion peer audio and reusable transport (2026-11-08)

The approved implementation plan is registered as `peer-transfer-infrastructure` and
`companion-peer-audio`; both are implemented and locally verified. Companion now accepts
prepared local audio with an editable title and no uploader attribution or original
filename. Existing HTTPS tracks and shared queue/play/pause/skip behavior remain.

Reusable WebRTC connection/file facilities run in an extension offscreen document;
WebSocket keeps authoritative room state and destination-only, resource-authorized
signaling. Socket-scoped peer IDs replace account IDs in transport metadata. Files use
ordered 16 KiB chunks, backpressure, deadlines and SHA-256 verification. Explicit listening
starts download; complete receivers join the room timeline. Closing the panel preserves
playback. Leaving, disconnecting or navigating clears local state. Fully received users
can continue after the original source leaves; new fetches fail clearly, with no listener
redistribution. Server storage receives no media bytes.

Limits are 20 MiB/file, 60 MiB of payload in each page cache/runtime, four simultaneous
transfers and a 30-minute TTL with access checks/periodic cleanup. Playback and bridge
copies add browser memory overhead. Configurable STUN/TURN uses one-hour server-minted
TURN credentials and refresh. No TURN configuration means explicitly direct-only
connectivity. Direct peers may see public IPs; anonymous presentation is not IP anonymity.

Verification: `bun run test:peer` passes 31 tests; `bun run test:extension` passes 176.
Schema, extension and server-source-only typechecks pass. `bun run test:peer:browser`
passes a real isolated MV3 worker/offscreen/server transfer of a 960,044-byte WAV,
byte comparison, manual listening, shared playback, panel dismissal, cached playback
after source leave, expired-source rejection, unavailable late joins and leave cleanup.
The fixture bypasses authentication only and does not use production services.

Broader checks remain separate: the full server tsconfig includes existing icon scripts
with 13 implicit-any errors (`scripts/generate-icons.ts`, `scripts/recolor-original-icons.ts`).
The existing Companion surface browser suite stops at Orb hover hit testing, where the
HTML root intercepts pointer events; it is not counted as passing. Its stale case-sensitive
panel locator was aligned with the current lowercase English label. No deployment was
performed. Separate-network NAT/forced TURN acceptance and relay quota configuration
remain operational follow-up. Reload the extension once for the new offscreen permission
and worker, then use the normal `bun run dev:extension` loop.

Follow-up on 2026-11-12: the broader component surface suite now passes. Its Orb
hit-testing failure came from a fixture storage mock that rejected string keys and
left interaction bindings unloaded; the mock and stale button locators are repaired.
The harness selects an available port instead of Vite's fallback 5173 and disables
file watching so other acceptance fixtures cannot reload it. Historical failed
evidence above remains a record of the earlier run.

The audio dialog now reuses the existing Companion focus hook: Tab stays inside,
Escape closes the audio sheet before the parent panel, and closing restores the
entry button's focus. `bun run test:companion:audio:browser` verifies this alongside
real non-silent media, explicit listening, shared play/pause, failed-link retry and
leave cleanup. `bun run test:companion:browser`, 31 peer tests, 176 extension tests
and the extension typecheck pass. Expanded real MV3 acceptance also passes under
the user-gesture autoplay policy, including late timeline alignment, local volume
and stop, shared pause/resume, cached resume without a new transfer, expired-source
retry, source departure and unavailable late joins. The initial expanded transfer
wait exceeded 20 seconds; the final harness allows 40 seconds for negotiation and
prints transfer diagnostics on timeout. This does not establish cross-network or
TURN acceptance. No production deployment was performed.

Module declarations now cover `companion-listening` and `peer-transfer`, with the
consumer's transport assumption explicitly inferred. Server authorization and the
content/worker bridge remain outside this scoped declaration backfill; the module
graph is not a complete dependency inventory.

TURN follow-up on 2026-11-12: `bun run test:peer:turn` now supports a dedicated test
relay with a test-only offscreen probe. Actual server-issued one-hour credentials
were accepted by temporary WSL coturn 4.5.2; forced TURN/UDP and TURN/TCP both passed
the real MV3 transfer/playback suite with a byte-identical 960,044-byte WAV. Both
selected candidate pairs were `relay` / `relay`, with more than 1 MB of candidate-pair
traffic; TCP runs reported `relayProtocol: tcp`. A wrong-secret run fails explicitly
with no selected direct pair, media source or playback, and leave cleanup passes.
The direct-only regression, 31 peer tests, extension typecheck and test-probe
typecheck pass. The relay secret is absent from the generated extension output.

This changes acceptance tooling only, not the production transport API or default
ICE policy. No VPS deployment/configuration changed. Temporary coturn had explicit
allocation/bandwidth bounds (4/user, 8 total, 1 MiB/s per session, 4 MiB/s total), but
quota saturation was not tested and these are not an approved production budget.
Two independent access networks, TURN/TLS and public relay operations remain open.
See the server README's dedicated TURN acceptance instructions.

Cache lifecycle follow-up on 2026-11-12: current locally opted-in playback retains
its Blob URL across TTL expiry, shared pause and panel dismissal. Local stop,
track change, end or playback error releases protection and revokes expired URLs.
Transport copies still expire after 30 minutes; retained bytes count against the
page budget. Normal offscreen cleanup requires acknowledgement (three two-second
attempts). Offscreen checks worker-owned 90-second leases every 30 seconds and
reclaims orphaned imports, reservations and transfers; late work cannot restore
cleared state. Browser suspension can defer reclamation until execution resumes.
Provider and consumer module contracts/assumptions were updated. The latest
verification passes 42 peer tests, 187 extension tests, extension typecheck,
audio/browser acceptance and the direct MV3 suite including acknowledged cleanup,
TTL-safe playback/pause, expired URL revocation, orphan import expiry, temporary
network recovery, isolated server restart and actual worker restart. Production
configuration builds in an isolated directory and contains the approved API base
with no test probes or localhost fallback. Browser expiry checks advance scoped
cache/lease clocks; suspended timers and physical GC timing remain browser-owned.
Forced TURN was not repeated after this lifecycle change. No VPS deployment.

See [Companion technical boundaries](technical/companion-mode-mvp.md#companion-lab-layer)
and the server README's peer transfer configuration.

## PDF popup local-file entry (2026-11-05)

The popup PDF action now opens a native chooser directly and accepts a single
PDF drop in the same themed area, for signed-in/out users. An ephemeral local
File handoff opens the reader only after selection and preserves the source
across popup dismissal; existing range loading and shared authoring are reused.
No file upload, persistent copy or new size limit is introduced. Extension
typecheck, 153 extension tests, 12 PDF/5 backend tests and full isolated MV3 smoke
pass. Headed Chromium validates the real toolbar popup, native chooser request
and popup dismissal; a >50 MB/600-page local fixture retains bounded reads.
Manual OS drag, broad corpus and live two-user acceptance remain pending.
See [PDF implementation details](features/pdf-lens-surface.md#popup-local-file-entry-2026-11-05).

## Roadmap module-contract update (2026-11-05)

Roadmap is being extended as an agent organization system, not only a human review surface. `roadmap-module-contracts` stages 1-2 now provide long-lived project-scoped module/contract declarations, consumer-owned assumptions, strict validation and an IO-free advisory impact analyzer under `apps/roadmap-studio/src/roadmap/module-*.ts`. Existing Feature dependency semantics and acceptance policies are unchanged.

The analyzer preserves path roles, returns responsibilities and conditional consumer reason chains, and makes unknown coverage, ambiguous ownership, inactive/missing references, stale evidence and traversal limits explicit. Recommendations are inert; neither commands nor development gates are executed. Snapshot identities and evidence are supplied by callers, not independently verified by the core.

The stage-3 increment adds canonical module persistence and durable input/declaration snapshots, independent of Features, using the existing writer lock and atomic writes. Exact revisions protect replacement/archive/restore. MCP, CLI and REST share module CRUD and report analysis/discovery/replay; stale declaration snapshots remain explicit. Source snapshot identities are still caller-supplied, not collected from Git.

The next stage-3 increment adds explicit Feature/Thread/Changeset/Handoff module/report references, idempotent Attention routing to associated active work, replay-safe decisions, stale-report reminders and generated handoff review context. MCP, CLI and REST share explicit report rerouting. Existing Feature dependency semantics and handoff acceptance behavior are preserved; no recommended command runs.

The graph increment delivers deterministic project-scoped projection, a read-only API, SVG/list exploration, contract details, explicit uncertainty and historical advisory overlays. Verification recorded on 2026-11-05: full Studio 104 tests / 500 assertions, both Roadmap typechecks and graph browser checks passed, including keyboard, 390px layout, project isolation and empty/error states. See [graph delivery and remaining pilot](roadmap/features/roadmap-module-dependency-graph/note.md). Authentic Git snapshot collection, fresh-context pilot and executable compatibility checks remain pending.

Agent documentation was reorganized on 2026-11-08. AGENTS.md and its Chinese mirror route new/resuming agents to the [Studio operating guide](../apps/roadmap-studio/README.md#agent-operating-guide); the portable template and generated roadmap rules cover module inspection, declaration maintenance, work associations and handoff reporting. This is a document workflow, not MCP startup injection or push notification to running conversations. See [the module-contract feature note](roadmap/features/roadmap-module-contracts/note.md) for the plan and handoff.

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

### Operator Console moderation hardening (2026-10-24)

- Reports and Lens inspection now expose full text, true author/anonymity,
  page context, image annotation vectors, and PDF target/anchor geometry.
- Public Lens deletion retains reports and an operator-only evidence snapshot;
  public reads and deletion broadcasts retain their existing behavior.
- Review, dismiss, reopen, delete, and token revocation use contextual dialogs
  with optional notes, pending state, and retry after failure.
- Migration 6 persists evidence and an audit trail. Every moderation mutation
  and its audit insert share one transaction; audit failures roll back writes.
- Audit inspection links back to retained Lens evidence. Source image loading
  is explicit and remote pixels are not archived.
- Verified with `bun run test`, nine backend moderation tests, image/PDF server
  regressions, and real HTTP/Chromium acceptance including mobile, failure retry,
  token revocation, and restart persistence.
- Full typecheck remains blocked by existing implicit-any errors in
  `scripts/generate-icons.ts` and `scripts/recolor-original-icons.ts`.
- Existing deleted content cannot be recovered. Automated evidence retention,
  live anchor health telemetry, client analytics, and clustering remain future work.

### Operator Console durable activity analytics (2026-10-25)

- Insights separates current inventory from persisted UTC daily action counts for
  Lens creation, reaction additions/removals, reports filed, and operator deletion.
- Migration 8 adds aggregate counters and a collection start timestamp. Counters
  have no user, Lens, URL, or page identifiers. There is no historical backfill;
  pre-collection dates and partial collection days are labeled explicitly.
- Each counter update shares the successful mutation transaction. Deletion and
  reaction removal preserve previous action counts; failed writes roll back both.
- The 1鈥?65 day window includes today as a partial UTC calendar day. Invalid
  values return 400. Page rollups aggregate children independently to avoid
  inflated anonymous counts across reactions and reports.
- Browser exposure, opens, dwell time, references, and live anchor health remain
  uncollected. Evidence retention policy and semantic/Atlas work remain deferred.
- Deployed at `/lumen/admin` on 2026-10-25; production collection began at
  14:08:27 UTC. Release: `/opt/lumen/releases/20261025220805-activity`; consistent
  pre-migration backup: `/opt/lumen/backups/20261025220805-activity/lumen.db`.
  Authenticated external HTTPS passed as Daze at 1440px and 390px, with 401 for
  unauthenticated access, 400 for invalid windows, and no browser errors.
- Verified with 16 operator/migration tests, targeted server/shared TypeScript,
  and real HTTP/Chromium acceptance at 390/768/1024/1440px.

### Operator Console stored-context diagnostics (2026-10-25)

- Registered independent roadmap iterations with goals and acceptance criteria:
  moderation hardening is shipped; stored-context diagnostics is now shipped.
- Live Lens search filters text, image, and PDF anchors. Inspection summarizes
  stored quote, image dimensions/objects, or PDF page/rectangle context and
  explicitly does not claim live page resolution health.
- Report/Lens context links to the page and author. Page/user Lens navigation
  clears unrelated search filters; Clear filters resets the list. Stale search
  responses cannot overwrite a newer filter result.
- Page search accepts title, URL, or room and returns whole-room aggregates.
  Anonymous Lens counts no longer multiply with reactions/reports. Page titles,
  first/latest activity, user signup/revocation dates, and reactions given are
  visible. Page aggregates and reports received on user rows cover live Lens.
- Verified with 11 backend operator tests, the repository test suite, targeted
  server/shared TypeScript, and HTTP/Chromium acceptance for all three anchor
  kinds, scoped navigation, filtering, mobile layout, and moderation regression.
- Full typecheck also reports a legacy roadmap test/store type mismatch after
  the concurrent Roadmap Studio iteration/review changes, alongside icon errors.
- Retention policy, live anchor health telemetry, and durable analytics remain
  separate follow-up work. No new client telemetry or schema migration is needed.

### Operator Console deployment and legacy migration repair (2026-10-25)

- Deployed server and shared schema/URL packages to `tencent_a`, release
  `/opt/lumen/releases/20261025143903`, using the existing OpenResty `/lumen/`
  proxy and private Docker service. Console: `https://kuwaaa3984.cloud/lumen/admin`.
- SQLite snapshot and routing/Compose backups:
  `/opt/lumen/backups/20261025143903`. Signing keys and existing data are retained.
- Migration 7 repairs missing `page_title` and `target` columns when historical
  Roadmap Studio migrations used IDs 3 and 4. Existing Lens and roadmap data,
  historical migration names, and repeat-start behavior are regression tested.
- Verified 13 backend tests, targeted server/shared TypeScript, local HTTP/browser
  acceptance, migration/startup against a production database copy, and external
  HTTPS console rendering, API prefix, health and unauthenticated API denial.
- The owner authorized the existing `Daze` account as production operator.
  `LUMEN_OPERATOR_HANDLES=Daze` is configured; all six management/status APIs
  returned 200 with a short-lived verification token for that account.

### Operator Console art direction (2026-10-25)

- Replaced the warm beige/purple-green console styling with the approved lumen
  blue rail, near-white sheets, hairline rules, light headings, paired Lens-card
  mark, 8px panels and 4px controls. Uses local system fonts and no borrowed assets.
- Unified tables, filters, evidence previews, audit/status displays and dialogs.
  Mobile navigation scrolls horizontally; tables remain inside their panels.
  Signed-in users see a compact account area. Labels, skip link, active navigation,
  focus indicators and reduced-motion handling are present.
- Existing HTTP/browser moderation acceptance passes, plus all seven views at
  390/768/1024/1440px. External HTTPS checks using Daze verify every view/API,
  desktop/mobile containment and no JavaScript errors.
- Published the static console to the current release without a server restart.
  Previous HTML: `/opt/lumen/backups/20261025145542-console-style/index.html`.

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

### Shared Region Lens (2026-10-25)

Deployment compatibility fix (2026-10-26): deployed the minimal three-file
backend/schema update as `20261026161332-region-lens`, based on
`20261025220805-activity`. The previous backend rejected region anchors with
`400 invalid body`; both webpage and PDF regions are now accepted. Isolated
candidate and live reverse-proxy checks pass publish/list/lookup/author repair,
anonymity, permissions, cross-host and out-of-page rejection. External workstation
HTTPS checks independently pass region and legacy-text publish/read/anonymity/
repair permissions with temporary author/viewer accounts; test records were
removed and the container is healthy. Database snapshot:
`/opt/lumen/backups/20261026161332-region-lens-161903/data/lumen.db`.
The previous release remains available for code rollback. Server-to-public HTTPS
loopback is unreliable; public checks run from the external workstation.

Webpages and PDF pages now use the same explicit **Select region** gesture,
preview, quiet marker, shared Composer and shared LensCard. This is an independent
`apps/extension/src/features/region-lens/` module alongside `features/pdf/` and
`features/lens-authoring/`; existing Companion and image drawing modules retain
their ownership. Webpage and PDF adapters supply target picking, coordinate
capture, projection and navigation. The shared module has no PDF.js dependency.

- Web regions use fractions relative to one content element, with selector/tag,
  optional text evidence and a media source-attribute fingerprint. Missing or
  changed targets fail closed. Nested overflow clips markers.
- PDF regions use page index and unscaled PDF user-space geometry; no text layer
  is required. The PDF list includes region entries and jumps back to their page.
- The existing Lens JSON persistence/API stores versioned region anchors. Shared
  validation rejects cross-host anchors, malformed rectangles and out-of-range
  PDF pages; existing author permissions and moderation apply.
- Dragging sends no screenshot, OCR result or PDF bytes. Region comments use the
  existing account, anonymity, drafts, references, reading modes and skin contract.
- Web browser acceptance covers publishing/card reuse, reload, responsive sizing,
  replaced media, missing targets, reading modes and nested scrolling. MV3 PDF
  acceptance covers no-text pages, zoom/rotation, reopen/list navigation, draft
  replacement failure, and a local 234-page image-only sample with zero text.
- Schema and 143 extension tests pass; focused region/backend tests pass (9 tests,
  72 assertions). Schema/extension TypeScript checks pass. Repository typecheck
  remains blocked by existing icon-script implicit-any errors and an outdated
  roadmap test mock; no errors remain in the changed region code.

This is a first version. Web anchoring stays within one content block and does
not provide fuzzy DOM recovery, object-fit/crop-aware image mapping or region
repair UI. Live two-user backend and arbitrary dynamic-page acceptance remain
pending. Scanned-page acceptance does not establish semantic text extraction.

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
checks passed on 2026-10-24. The roadmap currently contains 21 feature
folders; no operator edit form or remote editing is included.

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
- Public roadmap page: `docs/roadmap.html`.
- Roadmap canonical feature state: `docs/roadmap/features/<id>/feature.json`;
  `docs/roadmap.json` is the generated compact index.
- Agent-readable generated roadmap and feature notebooks:
  `docs/roadmap.md` and `docs/roadmap/features/` (legacy `docs/features/` links retained).
- Roadmap Studio architecture and API plan:
  `docs/technical/roadmap-studio-design.md`.
- Roadmap Studio now supports project-supplied mastheads, optional feature screenshots under feature assets, and horizontal multi-project navigation. Iterations are active in the model/API/UI; current formal feature files do not yet contain iteration records, while browser fixtures exercise the API.
- Reusable Agent Roadmap product and architecture direction:
  `docs/technical/agent-roadmap-design.md`.
- Roadmap agent operating procedure:
  `docs/technical/roadmap-studio-design.md` section 6.
- Theme system design and roadmap feedback contract:
  `docs/technical/theme-system-design.md`.
