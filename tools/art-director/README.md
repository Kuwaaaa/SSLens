# art-director

`art-director` is a standalone toolkit for harvesting visual references,
extracting measurable design data, and filing references into a shared library.
It is project-agnostic and does not depend on the surrounding repository.

## Install

```sh
bun install
bunx playwright install chromium
```

## Commands

```sh
bun run ad doctor
bun run ad login https://example.com
bun run ad capture https://example.com --crawl --depth 1 --max-pages 20
bun run ad capture https://example.com --headed --viewports 1440x900,390x844
bun run ad capture https://example.com --browser chrome --no-video-frames
bun run ad capture https://example.com --ux deep
bun run ad video ./reference.mp4
bun run ad gallery https://example.com/gallery --cookies cookies.txt
bun run ad file library/_inbox/example.com/home motion --tags scroll,quiet
bun run ad cards migrate
bun run ad system www.example.com
bun run ad serve --port 4173
```

Defaults for capture viewports, sampled video frames, UX depth, and the server
port live in `art-director.config.json`. Command-line flags override them.

`capture --ux deep` records safe accordion, tab, menu, and carousel interaction
probes. `cards migrate` adds structured YAML frontmatter and globally unique
site-prefixed IDs. `system` creates a site-level analysis skeleton. `serve`
opens the local library browser with overview, element, system, review, and
range-enabled media routes.

See the [agent playbook](guide/playbook.md) for the full reference workflow and
the [style profile template](guide/style-profile.template.md) for project
integration.
