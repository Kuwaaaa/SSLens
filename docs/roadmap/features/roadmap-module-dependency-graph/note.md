# Module Dependency Graph Visualization

Date: 2026-11-05
Status: Graph projection and review UI delivered; fresh-agent pilot pending.
Feature: roadmap-module-dependency-graph

## Context

Roadmap is an agent organization system as well as a human review surface. The owner requested a dependency graph to make long-lived modules, provider contracts and consumer-owned assumptions inspectable. This is Roadmap tooling, not a public lumen knowledge-graph feature.

The canonical foundation is `roadmap-module-contracts`. Its `relationship-review` stage is delivered through this feature; do not build two graphs or a second relationship store.

## Decisions and proposed interaction boundary

- Derive project-scoped nodes from module records and directed edges from consumer dependencies. The edge direction is consumer -> provider; label the provider contract and dependency reason. Derive reverse consumers instead of storing another list.
- Start with a read-only module neighborhood and keyboard-accessible list, rather than a full-language code graph or editable graph database. A whole-project overview is a secondary navigation view, not proof of complete coverage.
- Selecting a module reveals responsibilities, public promises and upstream/downstream assumptions. Selecting an edge reveals triggers, explicit propagation mappings, review evidence and inert verification recommendations.
- Distinguish missing/archived providers, cycles, inferred/unreviewed declarations and stale evidence. Always display declared-only coverage. Absence of an edge is not proof of independence.
- A selected durable advisory report can overlay affected nodes and reason chains. Keep its analyzed source revision and declaration revision visible; historical reports must not look current after declarations change.
- No automatic execution, edit/merge gates, inferred relationships silently accepted as declarations, or UI-authored duplicate edges.
- The implementation follows the reviewed project art direction and existing Roadmap tooling style. It uses a deterministic SVG overview plus an accessible button list without a new visualization dependency.

## Delivery and acceptance

1. Define a deterministic graph projection with stable identities, direction and ordering. Fixtures include missing providers, cycles, repeated dependencies, project isolation and stale report overlays.
2. Implement accessible relationship exploration using the same canonical read APIs as agents. Link back to declarations and report details; never implement an independent impact analyzer in the browser.
3. Verify keyboard/list navigation, project switching, selection and impact overlays in browser tests. A fresh-agent pilot must locate the relevant contract and its verification recommendation.

## Delivered and verified

The pure graph projection is implemented in `apps/roadmap-studio/src/roadmap/module-graph.ts`. The read-only `GET /api/roadmap/modules/graph` API exposes canonical declarations with their collection revision and ETag. The Studio page provides module search, node/edge details, explicit diagnostics, historical advisory overlays and project-scoped state reset. The SVG can scroll horizontally on narrow screens; the page itself does not overflow at 390px.

Verification on 2026-11-05: `bun run test:roadmap:studio` passed 104 tests / 500 assertions; `bun run typecheck:roadmap:studio` and `bun run typecheck:roadmap` passed. `bun run test:roadmap:graph:browser` passed diagram rendering, keyboard selection, edge details, stale report overlays, filtering, desktop/390px layouts, project isolation, empty declarations and API failure. Evidence is recorded against the uncommitted working tree and does not establish a commit-bound result.

The fresh-context agent contract-discovery pilot remains pending, so the combined accessible-pilot criterion is still pending. Real project declaration review and large-graph usability need further validation. Authentic Git snapshot collection and executable compatibility checks remain separate work in `roadmap-module-contracts`. No commands execute through the graph, and no safety verdict is implied.

## Compact overview and navigable canvas (2026-11-12)

The overview now reserves one compact dependency summary instead of an always-open graph, list and empty detail column. **View full graph** opens a native modal workspace with pointer-centered wheel/trackpad zoom, drag panning, zoom buttons, a percentage indicator and **Fit graph**. Canvas keyboard controls are `+`/`-`, arrows and `0`. Escape restores the entry button. Selecting declarations or advisory overlays preserves the camera; background refresh waits while the workspace is open.

The presentation groups strongly connected components and ranks the resulting consumer-to-provider layers without changing canonical graph semantics. Search highlights and locates matches without removing context. Focus includes both consumer and provider neighbors, supports another-hop expansion and exposes visible/total counts. Missing providers remain explicit placeholders with inspectable missing-declaration details. Details are dismissible overlays; diagnostics and the accessible list start collapsed. The workspace retains the blue/paper art direction with solid surfaces for readable content.

Verification: the expanded graph browser suite passes compact entry, zoom/pan, pointer anchoring, view preservation, bidirectional focus, expansion, search, keyboard/modal focus, stale overlays, project isolation and empty/error states. A 45-node fixture fits every node into both 1440px and 390px views. Studio tests pass 112 tests / 575 assertions, both Roadmap typechecks pass, and category browser regression passes. This is synthetic browser and uncommitted-checkout evidence, not a fresh-agent pilot or complete project declaration coverage. The graph API and persistence shapes are unchanged; scoped UI and transport declarations record the existing consumption boundary.

### Connection clarity follow-up

The owner reported stacked arrowheads on the three `roadmap-overview -> roadmap-transports` assumptions and long curves crossing unrelated node bodies. Visual connections now group each directed module pair, display a count badge for multiple assumptions and retain access to every original dependency in the detail chooser and list. Default wires have no arrowhead markers. Hollow consumer ports, filled provider ports and small contextual direction cues distinguish endpoints without stacked triangles.

Rounded orthogonal routing separates endpoint slots, grows high-degree node heights and column gutters, and assigns distinct outside channels to skip-layer, cyclic and self-loop connections. Hover/focus emphasizes the traced wire while reducing the others. Fit bounds include the outside routes as well as nodes. The approach follows Node-RED ports/wires and React Flow smooth-step conventions; the implementation remains local SVG presentation with no new library or canonical graph semantics.

The graph browser suite now verifies a three-contract bundle and original-contract access, distinct ports, contextual direction and sampled path geometry against node bodies for adjacent, skip-layer, cycle, self-loop and high-degree cases. The 45-node desktop/mobile fixture and prior navigation checks still pass. Category and project-navigation browser regressions also pass. Provider API/persistence contracts were inspected and remain unchanged; the overview navigation contract records grouping and routing guarantees. These checks cover synthetic geometry and interactions, not a claim of optimal edge-crossing minimization for arbitrary graphs.

## React Flow migration (2026-11-12)

The owner chose React Flow directly after reviewing the custom line rendering. This supersedes the hand-maintained SVG viewport, SCC/rank layout and outside-channel router described above. `@xyflow/react` now owns nodes/handles, edge hit areas, selection and viewport pan/zoom; `elkjs` supplies layered layout, independent ports and orthogonal routes. Thin custom node/edge renderers retain the existing blue/paper appearance, grouped-contract counts and contextual direction cues. Domain projection, canonical dependency identities, historical reports and persistence remain unchanged.

The HTML shell retains project-scoped loading, search/focus, advisory selection, contract details and the accessible list. A scoped React embedding boundary accepts graph/selection/camera data and returns selection/camera callbacks plus fit/zoom commands. ELK work is cached for the current topology; search and declaration selection restore the camera rather than producing a new layout. Search positioning waits for React Flow viewport initialization. Fit includes ELK route extents and can exclude the declaration drawer.

The local HTTP adapter bundles app-owned JavaScript/CSS on first request and caches them for that process. Runtime assets are independent of project docs, load only on opening the workspace and use no CDN. Close/reopen retries failed loading; the accessible declarations remain usable. Restart Studio after changing graph sources. This adds browser dependency/bundle cost in exchange for removing custom viewport and routing maintenance; no second editable graph store or write path is introduced.

Verification: 114 Studio tests / 604 assertions and both Roadmap typechecks pass. The React Flow browser suite covers mouse/keyboard selection, grouped-contract access, wheel zoom anchoring, pan/fit, camera preservation, search centering, stale overlays, 45-node desktop/mobile fit, ELK routes avoiding fixture node bodies, missing/isolated/cyclic/self-loop/high-degree nodes, asset failure/retry and no cross-origin asset requests. Category, project-navigation and main Roadmap browser regressions pass. Real-project visual inspection loaded 31 nodes / 101 assumptions in 84 connections at desktop and mobile widths with no page errors. These are dirty-checkout and synthetic/visual checks, not a fresh-agent pilot or proof of optimal arbitrary graph routing. Module declarations are maintained for the canvas embedding and local asset boundaries.
