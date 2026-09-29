# Lens Content Experience

Date: 2026-09-25
Status: Composer preview and cross-page references active; image-region annotations deferred

## Goal and Scope

Let people attach their own explanations to precise places on webpages, read
other interpretations without obscuring the page, and cite other Lens cards.
This should feel like a free, potentially anonymous forum, not a structured
knowledge graph. Composer Markdown preview and Lens reference lookup are the
current tracks. Image-region Lens annotations and personal collections are
deferred, separate roadmap tracks.

## Agreed Image Reading Interaction

An article may show a formula as an image. Several people may independently
explain particular terms in it using both words and drawings.

1. Show one restrained marker beside the image. Drawings are hidden by default,
   including when the marker first opens.
2. Opening the marker shows a Lens-like card with multiple user-created
   annotation candidates. Each candidate leads with explanatory text.
3. Selecting a candidate shows only that candidate's drawing layer on the
   original image. Selecting another replaces the visible drawing rather than
   combining everyone's drawings. Hiding drawings need not close the card.

The drawing layer is an author-created canvas with tools such as arrows and
highlighter strokes. It is not merely an automatic highlight or a spotlight
obscuring the rest of the image. Showing the most-supported candidate by
default was considered and explicitly set aside. Order candidate text by
publication time, newest first, with stable id tie-breaking.
Reading modes and explicit user visibility controls must remain authoritative.

## Authoring and Target Boundary

- Prefer the existing text anchor for selectable formula text. Image authoring
  should explicitly select the image, draw on it, and add explanatory Lens text.
- Model each candidate as an independently authored Lens on the same image
  target; the single marker and list are a grouped reading presentation.
- Separate recoverable image identity from per-Lens drawings. Store drawing
  geometry relative to image content so it scales with the displayed image.
  Do not fabricate a text quote to satisfy the current text-only anchor type.
- If recovery after a page change is ambiguous, retain the Lens but show an
  unanchored state rather than painting on the wrong image.
- Scope the first pass to ordinary webpage images, subject to a feasibility
  check. SVG, CSS backgrounds, canvas-rendered formulae, image cropping, and
  responsive image swaps require explicit handling or later scope.
- Preserve per-Lens anonymous display without losing server-side authorship.
- A drawing layer is user-generated visual content and needs a moderation
  path. "No image uploads" in the scope does not cover it: an author can still
  draw abusive shapes or text on someone else's page. The operator review flow
  is text-only today, so image-region Lens moderation must be covered before
  drawn annotations ship.

## References and Navigation

- Keep the existing Lens and URL reference syntax as first-class body content.
  Make Lens references searchable and easier to insert; keep stable IDs in
  stored content and show readable context in the picker and preview.
- Opening a same-page reference should focus its card. Cross-page references
  need lookup, loading/unavailable/deleted states, a small preview, and a way
  back to the source Lens after following a reference.
- Settled: the cross-page lookup response returns the referenced Lens's full
  source page URL and title. The accepted consequence is that any holder of a
  Lens id can see that Lens's source page URL. This is a decision, not an open
  question, and should not be reopened as a privacy objection.
- Still required, and a separate abuse surface from that privacy choice: the
  lookup must be bounded and rate-limited over non-enumerable Lens ids, and
  anonymous Lens author display must be redacted in the cross-page response
  while server-side authorship is preserved.
- Do not introduce formal reply, supplement, rebuttal, or other relation
  labels. People express relationships in their own writing and citations.
  No knowledge graph UI, reputation, or recommendation feed is implied.

## Composer and Markdown Preview

- Preserve quick publishing. Preview is optional, not a gate, and Markdown
  remains the source instead of a full rich-text/WYSIWYG editor.
- Reuse the published Lens body renderer, reference appearance, and long-body
  behavior. Preview should answer what a reader will actually see.
- Switching between edit and preview must preserve the body, caret/selection,
  and scroll position. Offer side-by-side preview where space allows, not in
  the narrow anchored composer by default.
- Preview the existing text anchor context. Image drawing-layer preview belongs
  to the deferred image-region track and is not required for this release.
  Preview must not publish, navigate away, or silently rewrite the draft.
- Make reference insertion discoverable through the existing double-bracket
  syntax. Surface unresolved references as non-blocking preview feedback.
  Follow with lightweight Markdown actions and local draft recovery without
  making short comments feel like document editing.

## Implementation Checklist

These are dependency-oriented stages, not a claim that work has started.

### A. Composer Preview and Authoring

- [ ] Capture current short-Lens authoring and card rendering as a baseline.
- [ ] Reuse production Markdown rendering in edit/preview switching; preserve
      form state, caret/selection, scroll, and publishing behavior.
- [ ] Add optional responsive side-by-side preview, keyboard support, and
      checks for narrow panels and reduced-motion settings.
- [ ] Preview draft anchor context and Lens/URL references without navigating
      or modifying saved Markdown.
- [ ] Extend the current-page reference picker with double-bracket discovery;
      add a small Markdown action bar and local draft recovery afterward.
- [ ] Add focused renderer/composer tests and manual preview/publish smokes.

### B. Cross-Page Lens References

- [ ] Define id-enumeration limits, rate limiting, anonymous author redaction,
      and bounded missing/deleted responses while preserving same-page
      reference behavior. Returning the source page URL and title is settled.
- [ ] Implement and test server lookup and extension bridge usage.
- [ ] Add loading, unavailable, small preview, and return-navigation states.
- [ ] Test same-page/cross-page navigation, SPA routes, anonymous display,
      and references to removed Lens.

### C. Image-Region Lens Candidates (Deferred)

Do not start this track until it is re-prioritized. A feasibility spike runs
first. The image target and drawing contract follows the spike's findings
instead of being designed ahead of them.

- [ ] Spike: test whether a recoverable image identity survives srcset and
      responsive image swaps, lazy-loading placeholders, CSS transform
      scaling, cross-origin images, and SPA re-mounting of the `<img>`
      element.
- [ ] Spike: report explicitly on image-side marker rendering. Markers
      currently render through the CSS Custom Highlight API, which does not
      apply to images, so an image-side marker needs a separate positioning
      and rendering path. This risk was unrepresented in the earlier plan and
      must be a named spike output, not an implementation surprise.
- [ ] Validate supported image types, image identity, recovery confidence,
      and normalized drawing geometry.
- [ ] Extend shared anchor validation, persistence, and surface restoration
      with an explicit image target while preserving existing text anchors.
- [ ] Add explicit image authoring with arrow, highlighter, undo/clear, text,
      and ownership validation; decide post-publication editing separately.
- [ ] Group image Lens into one image-side marker with a text-first candidate
      card ordered by publication time, newest first, and no drawing visible
      by default.
- [ ] Show only the selected drawing layer; switch, hide, resize, and reading
      mode changes must clear or reposition it correctly.
- [ ] Test malformed input, anonymous display, orphan recovery, image swaps,
      responsive layout, keyboard access, and multiple users on a real page.

## Open Decisions

- Authoring gesture, minimum tools, and editing after publication.
- Image formats and crop/dynamic-image recovery; later non-image surfaces.
- Draft retention and details of a shared local/cross-page reference picker.

Current sequence: complete preview parity and current-page insertion first;
then cross-page lookup and navigation. Image target/geometry validation and
candidate rendering wait until the deferred image track is resumed. Each active
stage needs focused tests before real-page smoke checks.

Do not silently resolve these by changing the agreed default-hidden behavior
or introducing formal Lens relationship types.
