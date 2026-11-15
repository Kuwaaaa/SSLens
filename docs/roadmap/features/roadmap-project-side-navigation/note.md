# Roadmap Project Side Navigation

## Approved design

Approved on 2026-11-12 and visually refined with owner approval on 2026-11-13. Reserve a quiet desktop project rail from the initial multi-project layout. Its page-toned background and fine right separator extend across the full viewport height, even while the top navigation is visible. When the top navigation scrolls above the viewport, fade in a top-aligned Projects label and vertical list with horizontal labels; return to the top navigation on upward scrolling. Keep the list while a pointer or keyboard focus is operating it. Use the existing blue, fine-rule and pale-paper design language.

## Decisions

- Desktop starts at 1100px. The 176px rail sits inside a 192px reserved gutter and follows the content's left edge with a fixed 12px gap, including centered ultrawide layouts; content width never changes when the rail appears. Single-project and static pages retain the original layout.
- Navigation handoff uses the actual top project navigation bounds, with activation at 16px above the viewport and return at 16px below the top. Scroll work is coalesced through requestAnimationFrame; header resizing is observed too.
- The surface fades and moves 6px over 200ms. Reduced-motion users get an immediate state change. Hidden navigation is inert and excluded from accessibility exposure.
- Project names and selected state derive from the existing project list. Desktop labels truncate; pointer hover and keyboard focus reveal a tooltip with the full name and directory. Top and side navigation call one project-switch function, retaining existing project isolation and stale-response protection.
- Below 1100px, show a compact current-project button only after the top navigation leaves. It opens a bounded project list with complete names and directories, supports Escape/outside dismissal, and restores trigger focus on selection/Escape. Desktop uses tooltips; mobile displays the same information within each item to avoid obscuring the reading surface.
- Suppress the dock while Feature, Bus or native module-graph dialogs are open. Focus/pointer retention prevents controls from disappearing during interaction. Long project lists scroll within the viewport.
- No storage, project-discovery, backend or domain changes are needed. Update the existing roadmap-overview module declaration for the navigation behavior boundary; do not introduce another service or persistent preference.

## Implementation plan

1. Implement responsive presentation, scroll handoff and the shared project-switch entry in the existing shell.
2. Verify desktop geometry, threshold behavior, focus retention, narrow-screen disclosure, tooltips, asynchronous project isolation, dialogs, reduced motion, single-project/static fallback and long lists in real Chromium.
3. Review desktop/mobile screenshots, record actual results and update the canonical Feature and existing module declaration.

## Verification

Completed locally on 2026-11-12:

- `bun run test:roadmap:navigation:browser`: passed reserved desktop geometry before/after handoff, scroll threshold hysteresis, normal-motion fade and reduced-motion behavior, full-name/directory tooltips, keyboard and pointer retention, shared project switching, delayed-response isolation, Feature/Bus/module-graph suppression, mobile disclosure/Escape/outside dismissal/focus restoration, long lists, single-project width and static fallback.
- `bun run test:roadmap:browser`, `bun run test:roadmap:multi:browser`, `bun run test:roadmap:categories:browser`, `bun run test:roadmap:graph:browser` and `bun run test:roadmap:programs:browser`: passed against the combined working-tree shell, including the concurrently updated module-graph and Feature-detail surfaces. Existing project-switch tests now explicitly target the top navigation because the side navigation legitimately duplicates project IDs.
- The actual three registered projects were inspected through an isolated local server. Desktop rail bounds stayed outside the content area; the 390px layout had no horizontal overflow or page errors. Screenshots in `assets/` show the initial marker, desktop side navigation and mobile chooser in Chromium 140.0.7339.16.
- Screenshot review changed the mobile list to display complete names and directories inline, avoiding a tooltip over the disclosure.

## Dependency maintenance and boundaries

Reference-based refinement on 2026-11-13: following the approved comparison of shadcn inset sidebars and Linear workspace navigation, widened the rail to 176px, moved the list to the top under a Projects label, softened its background toward the page color and placed the separator on the content-facing edge. The actual SSLens, FishMan 5.7 5.8 and DrugManager labels fit without truncation at 1440px. Navigation and multi-project browser suites passed; focused assertions cover top alignment, rail width, full-height geometry and the 12px gap at 1100/1440/1920/2560px. Actual-project screenshots were inspected at desktop and wide sizes; see `assets/project-navigation-refined-desktop.png` and `assets/project-navigation-refined-wide.png`. Dependency maintenance: inspected/no declaration change needed; the existing presentation responsibility, public behavior and data contracts remain intact. No new layer or dependency was introduced.

Full-height refinement on 2026-11-12: owner requested a continuous sidebar instead of an isolated short rail. The desktop background and separator now extend from viewport top to bottom before and after navigation handoff, retaining the 12px content gap and centered project controls. Navigation browser checks passed, including added full-height geometry and persistent separator assertions at 1100, 1440, 1920 and 2560px. Actual three-project inspection at 2560px passed; see `assets/project-navigation-full-height.png`. Dependency maintenance: inspected/no change needed; this internal CSS adjustment preserves existing navigation, accessibility, mobile and data contracts. No new responsibilities or layers were introduced.

Spacing refinement on 2026-11-12: owner feedback found the rail too far from the main area. Its position now follows the centered content edge rather than staying attached to the viewport edge. The existing navigation browser suite passes an added gap assertion at 1100, 1440, 1920 and 2560px, with a 12px gap at each width. Agent visual inspection of the actual three-project page at 2560px passed; see `assets/project-navigation-side-wide.png`. Module contracts were inspected; no declaration change was needed for this internal positioning adjustment because the existing reserved-geometry/navigation behavior is preserved.

Dependency maintenance: **updated**. The existing `roadmap-overview` declaration now owns a scoped `project-navigation` contract and a consumer dependency on the `roadmap-transports` `project-selection` contract. The transport declaration records the existing project-discovery and selection promises inspected in HTTP/projects code; transport behavior itself did not change. Both declarations remain `declared`, preserving concurrent graph/category declarations and avoiding unsupported architecture-review claims.

The only responsibility consolidated in code is project switching: top and side controls call one function. Presentation and scroll interaction remain in the existing HTML shell; the project registry, API, canonical data, categories, Programs and acceptance semantics retain their existing boundaries. No persistent preferences or service layer were added. The tradeoff is a 192px desktop gutter on multi-project pages; the narrow-screen list intentionally overlays content only when the user opens it.

Verification is automated Chromium plus agent visual inspection. Human acceptance and other browser engines are not claimed.

## Verification source snapshot

Evidence is scoped to working-tree content `sha256:bb95443a6e3534ab28a5894f9c83b95c4caca0e3c6994226f9d5cd2aaef66a94`, including untracked test contents, rather than a clean Git commit. Generated projections and Feature metadata are outside this hash.

- `docs/roadmap.html`
- `scripts/test-roadmap-project-navigation-browser.mjs`
- `scripts/test-roadmap-multi-project-browser.mjs`
- `scripts/test-roadmap-categories-browser.mjs`
- `scripts/test-roadmap-module-graph-browser.mjs`
- `scripts/test-roadmap-browser.mjs`
- `scripts/test-roadmap-programs-browser.mjs`
