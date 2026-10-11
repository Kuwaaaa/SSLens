# PDF Lens Surface Implementation Plan

Date: 2026-10-11
Status: MVP implemented; isolated browser smoke passed; corpus/live acceptance pending

## Accepted boundary

Implement an explicit extension-owned PDF.js reader for public, text-based PDFs.
Do not intercept native PDF viewers. Local reading is offline by default; joining
public Lens requires an explicit disclosure that quotes and comments are uploaded.
No file upload, OCR, private rooms, cross-document merging, EPUB, book library,
or new Companion interactions. Existing webpage room hashes remain unchanged.

## Module structure

PDF is an orthogonal feature module at `apps/extension/src/features/pdf/`, with
its own reader entry, document lifecycle, surface, and public-room integration.
It is architecturally parallel to Companion, not a subfeature of webpage Lens
or Companion. Existing `content/companion/` and webpage directories stay in
place in this change. Do not migrate historical modules just for symmetry.
Existing UI/transport are consumed through narrow public interfaces; PDF does
not import Companion internals. A future directory cleanup is separate work.

## Architecture and compatibility

- Document identity: sampled fingerprint v1, SHA-256 of a canonical header
  containing the algorithm tag, file length and sample intervals, followed by
  head/middle/tail 64 KiB samples. Files up to 192 KiB are sampled completely.
  Room identity remains SHA-256 of `pdf-document:` plus that fingerprint.
  This groups likely-identical copies, not proven byte-identical files. It does
  not use extracted opening paragraphs or PDF.js fingerprints as primary keys.
- File loading: local `File.slice` and remote HTTP Range through PDF.js's range
  transport; disable automatic prefetch and streaming. A host returning 200 to
  the range probe falls back to complete download into a Blob, explicitly shown
  in the reader. Validate range boundaries, lengths and available ETag validators.
  No 50 MiB or 500-page product gate. PDF.js may still require many ranges for
  page trees/resources or unusually structured PDFs; range loading is not a
  constant-memory guarantee for PDF.js internals.
- Page list: virtual viewport window with spacers, measured sizes for visited
  pages and estimates elsewhere. Direct page jumps mount the requested window
  and correct its position after measuring. Do not fetch every page for sizing.
- Room synchronization: keep one initial full room snapshot and reconcile on
  reconnect/retry, with single-flight requests and mutations replayed across
  snapshot completion. Created/re-anchored events fetch only the affected Lens
  for personalized flags; deletes and reaction counts update locally. Index
  loaded Lens by page, instead of filtering the whole array for every page.
  Separating a paginated room summary from page-scoped Lens bodies remains
  follow-up work; the initial room snapshot and global Lens list are still full.
- Add a discriminated PDF target to Lens create/read persistence. Preserve old
  webpage requests and their URL verification. Store PDF provenance separately;
  local documents do not require a fabricated HTTP URL.
- Versioned single-page anchors contain quote/context, normalized page-text
  offsets and rectangles in unscaled PDF user-space coordinates. Transform via
  PDF.js viewport when painting. Store multiple rectangles for multiline text.
- Normalize whitespace with an explicit version and retain DOM offset mappings.
  Verify position against quote, then unique quote/context. Saved geometry is a
  fallback only after text verification; MVP does not use rectangles to choose
  between ambiguous quotes. Unmounted pages are pending, not orphan.
- Keep page selection and geometry in the PDF surface. Reuse Lens cards,
  Markdown composer, reactions, reporting, references and reading-mode rules.
  Remove Range dependence only from their placement boundary; do not rewrite
  the webpage runtime or introduce a generic media framework.
- Bundle PDF.js and worker locally. Cancel replaced loads,
  mount/render a near-viewport page window and release render tasks/resources.

## Ordered work and acceptance

1. Target/schema/backend
   - Add strict PDF target/anchor validation and shared identity helpers.
   - Add an additive SQLite target migration; preserve URL fields for legacy
     storage while returning no URL for local PDFs.
   - Verify creation room identity and forbid re-anchor target-kind changes.
   - Test create/list/lookup/update and unchanged webpage requests.
2. Surface/geometry boundary
   - Add UI geometry callbacks while retaining existing Range callers.
   - Implement page text mapping, selection capture, coordinate conversion,
     restoration states and quote ambiguity handling.
   - Test whitespace, repeated quotes, cross-page rejection and rotations.
3. Reader and public Lens loop
   - Add reader HTML/Vite entry and popup entry, local files and public URL load.
   - Render PDF.js canvas/text layers with bounded lazy page rendering.
   - Add explicit public opt-in, room fetch/realtime, selection composer,
     markers, cards, reactions, reporting and author re-anchoring.
   - Reset public consent and room state on document replacement.
4. Verification and handoff
   - Run schema, identity, geometry, server and existing extension tests;
     typecheck; verify a development-mode bundle includes a local worker.
   - Record browser-only acceptance separately: MV3 worker/CSP, text selection,
     multiline/double-column text, zoom/rotation/CropBox, page remount, identical
     files across users, scanned pages, cancellation and privacy gating.
   - Update project status and roadmap at stage boundaries. Do not claim
     browser acceptance or public release without actual verification.

## Tradeoffs and security

Byte-identical copies share a fingerprint, but equally sized documents differing
only outside the sampled windows also share it. A SHA-256 over samples does not
eliminate this sampling ambiguity. This is grouping, not integrity or proof of
possession. Existing experimental full-byte-hash rooms are not automatically
merged or migrated into sampled rooms; no hidden full-file fallback computes an
old identity. Metadata-only rewrites may still change identity; semantic version
merging remains out of scope. Public room APIs remain public; warning text must
not promise privacy. Do not send local paths or source URL queries.

## Implementation log

- 2026-10-11: Plan approved through the implementation request; feature reopened.

- 2026-10-11: Confirmed parallel feature ownership; keep existing Companion and webpage module layout unchanged.

- 2026-10-11: Implemented the independent reader, document lifecycle, page/text
  surface and opted-in public room. Shared UI changes are limited to optional
  geometry callbacks and PDF-scoped draft persistence; old Range callers remain.
- 2026-10-11: Added strict target/anchor schema, byte-hash identity, target-kind
  repair protection and SQLite migration 4. PDF rows retain an empty legacy URL
  storage slot but expose a target, not a fabricated URL, through Lens APIs.
- 2026-10-11: Browser testing found a newer-JavaScript-API incompatibility in the
  PDF.js modern build. Use the upstream legacy build/worker with bundled
  compatibility shims, isolated to the PDF entry. Worker and support data remain
  local extension resources.
- 2026-10-11: Text normalization includes PDF.js BR line separators and preserves
  exact prefix/suffix boundary spaces. Repeated ambiguous quotes remain unresolved.

- 2026-10-11: User rejected full-file hashing/loading as the default. Replaced
  complete input buffers with local/HTTP byte-range sources and sampled identity
  v1; removed size/page gates; virtualized page components and indexed Lens by
  page. Room events now use personalized single-Lens lookup and local deletion,
  with first-fetch coalescing and stale-lookup/snapshot race guards. This
  supersedes the initial byte-hash implementation above, without relocating old
  Companion/webpage modules.

## Verification recorded on 2026-10-11

Passed:

- `bun run typecheck`.
- `bun run test`: canonicalization, webpage anchoring, schema and extension suite.
- `bun run test:pdf`: PDF text/identity/geometry, byte-source and page-window tests plus isolated backend
  create/list/lookup/repair/reaction/report and legacy webpage compatibility.
- Existing backend Lens lookup regression tests.
- Development-mode extension bundle with local PDF worker, fonts, CMaps, WASM
  and ICC assets. PDF runtime is not imported by the webpage content entry.
- `bun run test:pdf:browser`: Chromium MV3 with a disposable profile and local
  mock API/WebSocket; local PDF rendering; no Lens HTTP/WS before consent;
  multiline selection and cross-page rejection; compose/publish/marker/card;
  zoom, rotation, CropBox and intrinsic rotation; offscreen pending/remount;
  image-only page notice; byte-identical reopening with fresh consent and restored
  Lens; public URL loading; invalid-document error and replacement cleanup.

- Additional range-loading acceptance: synthetic 54,763,368-byte, 600-page PDF
  opened and jumped directly to the last page with fewer than 10 mounted page
  components; only 434,024 bytes fetched in the recorded run. The large fixture
  contains an unused large stream; this proves no forced full download for that
  structure, not performance on all real large PDFs.
- Event acceptance: one initial room GET, no room GET on publish/create/repair/
  delete events, personalized item lookups and no resurrection from a delayed
  item response after deletion.

The optional browser suite needs externally installed Playwright/Chromium.
Set `LUMEN_PLAYWRIGHT_MODULE` to the Playwright `index.mjs` file if it is not
installed in this repository, and optionally `LUMEN_CHROMIUM_EXECUTABLE` to the
Chromium executable. It builds into a temporary directory with a random local
mock API port. It does not modify the user's browser profile, development API
configuration or public server. Artifacts remain in the reported temp folder.
The WS stub also exercises single-item event lookup and deletion-vs-lookup
races. It does not prove live backend room routing or multi-user semantics.

Remaining acceptance before release:

- Real CJK, embedded-font, ligature and double-column PDF samples. V1 follows
  PDF.js text order; it does not reconstruct semantic reading order or run OCR.
- Memory under long scrolling and cancellation
  stress during rapid load/zoom/rotation replacement.
- Paginated document-wide Lens summaries and page-scoped body loading; the
  initial room snapshot currently loads all Lens.
- Two-user real-backend room broadcasts, anonymous moderation, repair and reaction
  updates. Unit backend tests and mock browser tests are not a substitute.
- Remote hosts requiring login/CORS exceptions, password prompts and native
  viewer interception remain unsupported, not implied by public URL support.
