# lumen Extension

MV3 Chrome extension. Vite + React + TypeScript.

## Companion local audio

The audio sheet accepts a prepared local file and editable title alongside existing
HTTPS audio links. Peers see the title and temporary source metadata, without an
uploader handle or the original filename. A disclosure explains that direct peers may
see public IP addresses. Sound and downloads require explicit listening.

`src/peer/connection.ts` and `file-transfer.ts` provide reusable WebRTC/file facilities;
`runtime.ts` owns bounded per-page transfers in `offscreen.html`. The service worker
keeps the existing WebSocket, relays validated signals and manages offscreen lifecycle.
`usePeerAudio` applies Companion queue, cache and playback policy. Limits are 20 MiB per
file, 60 MiB of file payload per cache, four simultaneous transfers and a 30-minute TTL.
Playback/bridge copies add browser memory overhead. Media never enters WebSocket or
server storage. Cache is memory-only and clears on leave/disconnect/navigation.

The current locally opted-in track keeps its playback URL through TTL expiry,
shared pause and panel dismissal. Stop, track change, playback end or error releases
that protection and immediately revokes expired URLs. Transport copies still expire
after 30 minutes and cannot serve new downloads beyond that lifetime. Retained audio
counts against the page's 60 MiB budget.

Offscreen endpoints have 90-second leases renewed only from worker-owned live
bridges, checked every 30 seconds. Normal teardown requires acknowledgement with
three attempts of up to two seconds each; failed delivery or worker loss falls back
to lease expiry. Suspended browser timers can delay reclamation until execution
resumes. Clearing drops references and closes channels; browser GC controls physical
memory reclamation and this is not secure erasure.

Run `node scripts/test-peer-audio.mjs` for an isolated MV3 transfer/playback check. It
uses the repository Playwright installation, or `LUMEN_PLAYWRIGHT_MODULE`, with an
optional `LUMEN_CHROMIUM_EXECUTABLE`. It does not use the user's profile or production.
The `offscreen` permission and worker entry changed: reload the extension once after
updating, then continue with `bun run dev:extension` and test-tab refreshes.

## Chrome Web Store listing

lumen adds a quiet, card-based social layer to ordinary webpages. Select a passage, leave a short Lens card beside it, and return later to see what other readers noticed. Cards stay attached to the page context instead of becoming a separate chat feed.

### What people can do

- **Leave contextual cards:** select text on an article or documentation page and write a comment, question, reference, or explanation.
- **Read accumulated context:** open the Lens panel to browse cards for the current page and jump back to their anchors.
- **Control the amount of social signal:** use Quiet, Thinking, or Full reading modes. Solo reading is the default.
- **Join when you want company:** opt into Companion for lightweight same-page presence, emoji moments, and short-lived chat.
- **Annotate richer surfaces:** open a PDF in the built-in reader, select text, or mark a visible region such as an image or diagram.

lumen is designed to make a webpage feel inhabited while keeping the original page readable. It does not replace the page with a feed, and it does not publish AI-written comments as if they came from people.

### Store screenshot captions and descriptions

Use the following copy with the images in [`release-assets/store-screenshots`](../../release-assets/store-screenshots). The first sentence works as the short caption; the remaining text is suitable as alt text or reviewer notes.

| Image | Caption | Description |
| --- | --- | --- |
| `04-popup-signed-in.png` | **Start from the lumen popup** | The signed-in popup shows the current account and the main entry points for opening lumen on a webpage or opening a PDF. The compact panel keeps setup separate from the reading surface. |
| `11-page-idle-orb.png` | **A quiet entry point on the page** | A small lumen marker rests at the edge of the webpage while the article remains unobstructed. The marker is the entry point for page-bound Lens cards, not a permanent floating chat stream. |
| `12-selection-create-button.png` | **Turn a selection into a Lens** | Text selected on a webpage reveals a small create action. The action keeps the card anchored to the exact passage that inspired it, so a later reader can understand the context. |
| `16-composer-preview.png` | **Write a contextual card** | The composer previews a Lens card beside the selected passage. A reader can add a short comment, question, explanation, or reference before publishing it to the page. |
| `20-single-lens-card.png` | **Read the thought where it belongs** | A published Lens card appears next to the passage it discusses. The card is persistent page context, while the original article stays visible and readable underneath. |
| `29-info-panel.png` | **Browse the page's Lens layer** | The info panel lists Lens cards for the current page and provides controls for reading modes and page context. Readers can choose how much social signal they want to see. |
| `35-companion-user2-joined.png` | **Opt into Companion** | Companion shows that another participant is currently on the same page. This live presence is explicit and temporary; durable thoughts remain in Lens cards. |
| `39-companion-emoji-burst-on-user1-page.png` | **Share a lightweight live moment** | A small emoji burst travels through the opt-in Companion layer. The interaction adds presence without turning the webpage into a fast-moving message feed. |
| `73-wikipedia-lens-card.png` | **Use lumen on real webpages** | A Lens card is attached to a Wikipedia passage, demonstrating that lumen works in the context of an ordinary public webpage rather than inside a separate community feed. |

### Permission explanation

The extension requests access to HTTP and HTTPS webpages because it needs to read the page structure, detect the passage a reader selects, and place the corresponding marker and card beside that passage. The page content is used to anchor and restore Lens context; lumen does not need access to unrelated browser tabs.

## Dev

```bash
# from repo root
bun install              # installs partysocket, react, vite, etc.
bun run dev:server       # backend on :3000
bun run dev:extension    # vite dev server + crxjs HMR on :5173
```

Then load the extension as unpacked:

1. Open `chrome://extensions`
2. Toggle "Developer mode"
3. Click "Load unpacked"
4. Select `apps/extension/dist` after the first run; crxjs writes `dist/` on dev/build.

The extension activates on normal HTTP(S) pages. These pages remain recommended
seed/test pages, not the only supported pages:

- https://paulgraham.com/*
- https://karpathy.github.io/*
- https://www.joelonsoftware.com/*
- https://kk.org/*
- https://sre.google/*

## Production build

```bash
bun run build:extension
# load apps/extension/dist as unpacked
```

For a real deployment, build with the public server URL:

```bash
VITE_LUMEN_API_BASE=https://lumen.example.com bun run build:extension
```

Production builds intentionally fail if `VITE_LUMEN_API_BASE` is missing,
points at `localhost` / `127.0.0.1`, or uses plain HTTP. Temporary no-domain
HTTP beta builds must set `LUMEN_ALLOW_HTTP_BETA=1` explicitly.

For the current HTTP-only VPS beta, use the pinned helper instead:

```bash
# from repo root
bun run build:extension:http-beta

# or from apps/extension
bun run build:http-beta
```

The manifest uses broad `http://*/*` and `https://*/*` access so lumen can run
on arbitrary webpages. In the Chrome Web Store listing, explain this permission
as necessary for anchoring Lens cards to the page the user is currently reading.

## Architecture deviation note

`docs/ARCHITECTURE.md` section 5 describes the WebSocket living in the service
worker, with content scripts proxying via `chrome.runtime.connect()` ports. The
extension now follows that shape for both live events and companion mode.

Why: while the beta server is exposed over plain HTTP/WS, HTTPS pages block
direct `ws://` connections from content scripts as mixed content. Keeping the
real socket in the extension service worker lets page scripts talk only to the
extension bridge, while the worker owns the backend connection.

When a real domain + HTTPS/WSS is available, this bridge can stay in place or be
simplified; keeping it is still useful for future cross-tab signal aggregation.

## PDF Lens Surface

Open **Open PDF reader** from the popup. This is an explicit extension page, not
an injected native-viewer replacement. Local files and public HTTP(S) URLs are
supported without fixed size/page gates. Local files use slice-based range reads;
remote hosts use HTTP ranges or an explicitly disclosed complete-download fallback.
Only a viewport window of page components is mounted, with two additional pages
preloaded before and after the visible range. Text-based PDFs use
PDF.js's own text layer. Scanned pages can use the configured region shortcut
with a left-button drag without OCR.
The same region authoring module is available on webpages for content blocks,
images and diagrams, reusing the existing Composer, LensCard and skin tokens.

Public Lens is on by default when a PDF opens. Room loading starts automatically
when document identity and authentication are ready; there is no separate join or
consent step. A non-blocking notice explains the public-content boundary. Unsigned
readers can read and draft but must sign in to publish. Posting shares selected
text, context, page location and comment, never
PDF bytes, local filenames/paths or source URLs. Room identity uses a versioned
file-size plus head/middle/tail sample fingerprint.
Unsampled changes in equally sized files can share a room; this is not an integrity
check. Earlier experimental full-byte-hash rooms are not automatically migrated.
Public room fingerprints do not provide access control.

Ownership is at `src/features/pdf/`: reader/document lifecycle, page renderer,
PDF anchoring/geometry and room orchestration. Shared `src/features/region-lens/`
owns region interaction/UI; its webpage adapter and `src/features/pdf/regions.ts`
provide host identity and projection. Existing Companion/webpage module
layout is unchanged. Shared Composer/LensCard add optional `AnchorGeometry` while
preserving existing Range callers; there is no new generic media framework.
PDF.js legacy runtime/worker and support assets are bundled locally for MV3 and
older-Chromium compatibility, only in the PDF entry.

After this manifest CSP change, reload the unpacked extension once. Continue the
normal `bun run dev:extension` loop afterward; production builds are not required
for regular iteration.

Verification:

- `bun run test:pdf`: PDF unit/backend tests.
- `bun run test:pdf:browser`: optional isolated MV3 smoke; needs Playwright and
  Chromium installed externally. `LUMEN_PLAYWRIGHT_MODULE` can point to its
  `index.mjs`; `LUMEN_CHROMIUM_EXECUTABLE` can select a Chromium executable.
  Builds, fixtures, profile and screenshots stay in a new temp directory;
  networking targets only its random-port mock backend.
- `bun run test:region:browser`: isolated shared region webpage acceptance, using
  the same Playwright/Chromium environment variables. PDF smoke includes scan-only
  region publishing, zoom/rotation and list reopening. `LUMEN_PDF_SAMPLE` optionally
  adds a local image-only PDF to the disposable mock-backend check.
- Broader real corpus and multi-user acceptance are still pending. See
  `../../docs/features/pdf-lens-surface.md` for the verification record.

## Architecture watch: content runtime boundaries

`src/content.tsx` is currently the MVP aggregation point for most page-runtime
behavior. The notes below are a longer-term extraction direction, not a
prerequisite for the independent PDF module above. PDF intentionally leaves the
existing Companion and webpage directory structure in place.

Current coupling to watch:

- `Overlay` owns account/settings loading, Lens fetch/merge, WebSocket bridge
  handling, companion state, selection capture, anchor recovery, marker
  rendering, clustering, composer state, InfoPanel state, and card display.
- The Lens runtime assumes a DOM `Range` as the anchor handle. This fits normal
  webpage text, but PDF/ebook surfaces need page rectangles, text item offsets,
  and viewport transforms; video surfaces need timestamps or time ranges.
- Extension platform APIs leak into the runtime through direct use of
  `chrome.storage`, `chrome.runtime.connect`, content-script DOM globals,
  clipboard fallbacks, and the service-worker bridge.
- Reusable UI components such as `Orb`, `InfoPanel`, `Composer`, `LensCard`,
  and `LensPanel` live in the same file as page-specific mechanics.

Recommended direction:

```text
platform adapter
  chrome storage / chrome runtime / clipboard / Shadow DOM mount

transport adapter
  fetch Lens / create Lens / reactions / WebSocket room events

lens runtime
  Lens list state / reading-mode filtering / refs / orphan state / reactions

surface adapter
  selection / restore anchor / marker rendering / hit testing / jump-to-anchor

pure UI
  Orb / InfoPanel / Composer / LensCard / LensPanel / CompanionChat
```

The most important future boundary is the surface adapter. A web-page surface
can continue using `Range`, while a PDF surface can use page-indexed rectangles
and text offsets:

```ts
interface LensSurface<THandle> {
  kind: "web-page" | "pdf-document" | "video";
  roomId: string;
  label: string;

  readSelection(): SelectionDraft<THandle> | null;
  restore(lens: Lens): THandle | null;
  applyMarker(lensId: string, handle: THandle): void;
  clearMarkers(): void;
  hitTest(x: number, y: number): string[];
  getRect(handle: THandle): DOMRect | null;
  jumpTo(handle: THandle): void;
}
```

Suggested gradual order:

1. Move pure UI components out of `content.tsx` without behavior changes.
2. Extract companion room state and WebSocket message handling.
3. Extract Lens room state, reactions, merge logic, and orphan tracking.
4. Extract the current webpage `Range` logic into a `webPageSurface`.
5. Add PDF/ebook support as a new surface instead of expanding the content
   script monolith.

## Files

- `pdf.html` + `src/features/pdf/` - independent PDF reader and surface
- `manifest.json` - MV3 manifest
- `popup.html` + `src/popup.tsx` - popup UI (redeem invite, show identity)
- `src/content.tsx` - content script: overlay, live-event bridge, anchoring, marker rendering
- `@lumen/anchoring` (workspace package) - W3C selectors + `approx-string-match` fuzzy fallback
- `src/marker.ts` - CSS Custom Highlight API rendering
- `src/service-worker.ts` - API + WebSocket bridge for content scripts
- `src/shared/` - API client, storage, URL canonicalization, config

## What is not implemented yet

- GitHub OAuth badge
- Cross-page Lens lookup, where referencing a Lens not on the current page renders as a disabled chip

## Recently implemented

- Anonymous flag UI in composer
- Lens card copy-ref action for `[[lens:id]]`
- Inline Lens reference card stack
- Reaction MVP with shared reaction kinds in `@lumen/schema`
- Hide controls: per-tab from the InfoPanel, per-site from the popup
- Lens card report action backed by `POST /api/reports`
- Orphan Lens re-anchor flow from the InfoPanel
- Composer insert-reference picker for current-page Lens
- Client-side overlap clustering for Lens on the same passage, with amber heat on the exact overlapping text segments
- Companion mode opt-in presence with `Find companion` / `Leave companion`
- The page Orb indicates only whether someone opted into Companion; opening its panel does not join
- Companion mode edge emoji toss over WebSocket
- Companion mode tiny ephemeral chat with short in-memory room history for late joiners
- In-panel room debug disclosure showing the canonical URL and roomId for diagnosing same-page room mismatches

## Deferred verifications

These code paths are implemented but not yet manually confirmed end-to-end:

- **Orphan Lens UI**: when `restoreAnchor()` returns null, the Lens should
  appear in InfoPanel's "Orphan lens" section. Use `Re-anchor`, select
  replacement text on the page, then confirm the new anchor. See the comment
  block in `src/content.tsx` near `orphanIds` for test recipes (admin console
  with bad anchor, Chrome Sources Overrides, direct SQLite edit).
