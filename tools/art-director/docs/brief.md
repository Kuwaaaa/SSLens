# art-director - Phase 1 Brief

## What this is

A general-purpose, project-agnostic toolkit that lets AI agents act as an art
director: harvest visual references (pages, motion, video, image galleries),
decompose them into structured design data, file them into a shared library,
and translate them into a specific project's design system.

It lives inside the lumen repo at `tools/art-director/` but is NOT part of
lumen. It must not import anything from lumen, must not be added to the root
bun workspaces, and must have its own `package.json`. lumen will later be the
first consumer via `profiles/lumen/`.

Runtime: Bun + TypeScript. Browser automation: Playwright (Chromium). External
binaries invoked as subprocesses when present: `ffmpeg` (installed), `yt-dlp`
and `gallery-dl` (may be missing - detect and print install hints, never crash).

All code, docs, and CLI output in English. No emojis.

## Directory layout

```text
tools/art-director/
  package.json  tsconfig.json  README.md  .gitignore
  docs/brief.md                     # this file
  guide/
    playbook.md                     # generic agent playbook (see below)
    style-profile.template.md       # per-project style profile template
  src/
    cli.ts                          # entry: bun run ad <command>
    commands/                       # one file per command
    lib/                            # pure helpers (testable)
    inject/                         # scripts injected into pages
  library/
    _inbox/<source-host>/<slug>/    # raw harvest lands here
    <category>/<slug>/              # filed after agent summarization
    index.md                        # library index with cross-category tags
  profiles/
    lumen/                          # leave a README stub only
  .browser-profile/                 # persistent Playwright profile (gitignored)
```

`.gitignore` must exclude heavy media: `library/**/raw/`, `library/**/frames/`,
`library/**/*.mp4`, `library/**/*.webm`, `library/**/*.mhtml`,
`.browser-profile/`, `node_modules/`, and all images under `library/`
(png/jpg/webp/gif). Rule of thumb: track `.md` and `.json`, ignore media.

## CLI commands

Expose as `bun run ad <command>` via package.json script.

### `doctor`
Report availability and versions of: bun, Playwright Chromium (installed?),
ffmpeg, ffprobe, yt-dlp, gallery-dl. For each missing tool print one concrete
install hint for Windows (winget / pip). Exit 0 even if optional tools missing.

### `login <url>`
Launch headed persistent Chromium using `.browser-profile/`, open the URL, and
wait until the user closes the window. Purpose: user logs into sites once
(Mobbin, Savee, Cosmos...). Never ask for or store credentials.

### `capture <url> [options]`
Capture one page fully. Options:
- `--crawl` enable same-origin crawling; `--depth N` (default 1),
  `--max-pages N` (default 20). Deduplicate normalized URLs (strip hash,
  tracking params). Breadth-first.
- `--headed` run headed (default headless). Always use the persistent
  `.browser-profile/` context so logged-in sessions apply.
- `--out <dir>` default `library/_inbox`.
- `--viewports` default `1440x900,390x844`.

Per captured page, write to `<out>/<host>/<slug>/`:
- `meta.json`: url, final url, title, capturedAt ISO, viewports, tool
  versions, flags detected (gsap, lottie, rive, webgl, three), blocked status.
- `raw/screens/`: per viewport a first-viewport PNG and a full-page PNG.
- `raw/scroll.webm`: Playwright `recordVideo` of a slow scripted scroll from
  top to bottom and back (1440 viewport), with short pauses so scroll-triggered
  animations play. Also hover the first few prominent interactive elements.
- `animations.json`: collected repeatedly during the scroll via
  `document.getAnimations()`: target selector (short CSS path), type
  (CSSAnimation/CSSTransition/WAAPI), keyframes, duration, delay, easing,
  iterations, fill. Deduplicate. Also parse `@keyframes` rules from accessible
  stylesheets and transition declarations (property, duration, easing) from
  computed styles of visible elements.
- `tokens.json`: aggregated computed styles of visible elements: color
  frequencies (text, background, border) normalized to hex/rgba, font families,
  font sizes, font weights, line heights, letter spacing, border radii, box
  shadows, backdrop-filter / filter usage, gradients. Sorted by frequency.
- `motion-libs.json`: if `window.gsap` exists, dump global timeline children
  (targets, vars, duration, ease) best-effort.
- `raw/assets/`: from network responses save Lottie JSON (json with `v`,`fr`,
  `layers`), `.riv` files, video files (mp4/webm, cap size 50MB each), and list
  font URLs in `assets.json`.
- `shaders.json`: via `addInitScript`, wrap `WebGLRenderingContext` and
  `WebGL2RenderingContext` `shaderSource` to record shader sources.
- `raw/page.mhtml`: single-file archive via CDP `Page.captureSnapshot`.
- `card.md`: skeleton generated from the template in the playbook, with
  source/date/auto-detected facts prefilled and the judgment sections left as
  `TODO` for the agent.

Challenge handling: detect bot-challenge / captcha interstitials with simple
heuristics (title or body text like "Just a moment", "Verify you are human",
known challenge iframes such as challenges.cloudflare.com, hcaptcha, recaptcha).
In headed mode: print a clear message, wait (poll every 2s, timeout 5 min) for
the user to clear it manually, then continue. In headless mode: mark
`blocked: true` in meta.json, skip the page, and suggest rerunning with
`--headed`. Do NOT implement captcha solving, stealth plugins, or fingerprint
spoofing. No artificial rate limiting is required.

### `video <url-or-file>`
- URL: download with yt-dlp (best quality <= 1080p) into
  `library/_inbox/video/<slug>/raw/`. File: copy reference path into meta only
  (do not duplicate large local files; record absolute path).
- ffmpeg scene detection (`select='gt(scene,0.3)'`, with `showinfo` to get
  timestamps) to extract keyframes into `frames/`; if fewer than 8 scenes,
  fall back to uniform sampling (1 frame per second, cap 60).
- Build `contact-sheet.png` (tile grid, each frame labeled with timestamp via
  drawtext if possible; if drawtext font issues on Windows, skip labels and
  write timestamps to `frames.json`).
- `frames.json`: list of {file, timestampSec, sceneScore}.
- `meta.json` with duration, fps, resolution (ffprobe).
- `card.md` skeleton.

### `gallery <url>`
Wrap gallery-dl into `library/_inbox/gallery/<slug>/raw/`, with the persistent
profile cookies not required (allow `--cookies <file>` passthrough). Write
meta.json and card.md skeleton. If gallery-dl missing, print hint and exit 1.

### `file <inbox-path> <category> [--tags a,b,c]`
Move an inbox item into `library/<category>/<slug>/` and upsert a row in
`library/index.md` (table: slug, category, tags, source, one-line summary
taken from card.md `Summary` section). Categories are free-form kebab-case
folder names chosen by the agent.

## Guide documents

### `guide/playbook.md`
Generic (no lumen specifics) operational playbook for agents. Sections:
1. Pipeline overview: harvest -> decompose -> file -> map -> prototype ->
   port -> review. Each step lists input, output artifact, acceptance check.
2. Harvest: harvest everything first with the CLI, judge later. Source types
   (interactive sites, product UI galleries, film / motion, scientific and
   natural phenomena, print). How to choose `capture` vs `video` vs `gallery`.
   Logged-in sources via `login`. Account-ban risk on bulk scraping of
   logged-in platforms: split into batches.
3. Decompose: fixed dimensions - color & light, material, shape & geometry,
   typography, density & layout, motion (trigger, properties, duration,
   easing, choreography/stagger, semantics). Prefer measured data from
   animations.json / tokens.json over eyeballing video.
4. Card format (the exact `card.md` template): Summary (one line), Source,
   Primary dimension, Secondary tags, What is good (per dimension, concrete),
   What not to take, Measured data highlights, Candidate mappings (left as
   project-specific, filled when used by a profile), Anti-reference notes.
5. Filing: agent autonomously proposes categories after reading the whole
   inbox batch, files by primary dimension, tags secondary dimensions in
   index.md. First batch's category list is reviewed by a human, then kept
   stable; new categories need justification.
6. Unify style: references influence tokens and primitives, never get copied
   per-component. Mapping outcomes: (a) adjust an existing token, (b) fits an
   existing primitive, (c) requires a new primitive -> escalate for decision.
   Closed motion vocabulary per project: each verb has semantic definition and
   parameter ranges; new motion must map to an existing verb or be escalated.
7. Translate dynamic content: motion spec table format (trigger | properties |
   duration | easing | stagger | semantics). No semantics, no ship.
   Degradation rules: honor prefers-reduced-motion; animate transform and
   opacity only unless justified; implementation ladder CSS transition -> WAAPI
   -> canvas/WebGL, use the lowest rung that works; heavy rungs reserved for
   signature elements named in the style profile; intensity tiers if the
   project has modes.
8. Prototype before port: build in a standalone HTML prototype, capture it
   with `capture` and compare side by side with the reference contact sheet /
   screens before porting to the product.
9. Review rubric: checklist (fits style profile, inside motion vocabulary,
   side-by-side fidelity, reduced-motion works, performance budget, does not
   overpower the host content if the product is an overlay).
10. Anti-references: rejected items are kept with the reason; they are as
    valuable as positive references.

### `guide/style-profile.template.md`
Template a project fills in: visual temperament (3-5 sentences), hard
constraints, signature elements, token source of truth location, motion
vocabulary table (verb | meaning | duration range | easing | where allowed),
intensity tiers, positive references (links into library), anti-references,
review rubric additions.

### `README.md`
Short: purpose, install (`bun install`, `bunx playwright install chromium`),
commands with examples, link to playbook.

### `profiles/lumen/README.md`
Stub: "lumen style profile - to be derived from the lumen repo AGENTS.md visual
principles. Not filled in phase 1."

## Quality bar

- Pure helpers (URL normalization/dedupe, slug, challenge detection heuristic,
  token aggregation, index.md upsert, card skeleton rendering) in `src/lib/`
  with `bun test` unit tests.
- Commands fail soft per page: one page failing must not abort a crawl; errors
  recorded in meta.json.
- Typecheck clean (`bunx tsc --noEmit`).

## Verification you must run

1. `bun install`, `bunx playwright install chromium`, `bun test`, typecheck.
2. `bun run ad doctor`.
3. `bun run ad capture https://example.com` and confirm all per-page artifacts
   are produced (some may be empty arrays).
4. `bun run ad capture https://example.com --crawl --depth 1 --max-pages 3`.
5. `bun run ad video ../../.agent-reference/linusbio-home-background.mp4` and
   confirm frames, contact sheet, frames.json.
6. `bun run ad file` on the example.com inbox item into a test category, then
   revert that move and delete test outputs so `library/` is clean except
   `index.md` (empty table) and `.gitkeep` files.

Do not touch any file outside `tools/art-director/`. Do not commit.

Finish with a concise report: files created, commands verified with results,
known limitations, anything that did not work.
