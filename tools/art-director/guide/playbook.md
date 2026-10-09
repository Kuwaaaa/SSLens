# Art Director Playbook

## 1. Pipeline Overview

| Step | Input | Output Artifact | Acceptance Check |
| --- | --- | --- | --- |
| Harvest | URLs, videos, galleries, or local media | An inbox item with raw evidence and measured data | The source is reproducible and required artifacts exist |
| Decompose | A complete inbox batch | Completed reference cards | Claims name a dimension and cite measured or visible evidence |
| File | Reviewed reference cards | Stable categories and `library/index.md` rows | Primary category and secondary tags are distinct and useful |
| Map | Filed references and a project style profile | Candidate token or primitive mappings | Every mapping preserves the project's visual temperament |
| Prototype | Approved mappings | Standalone HTML prototype | The prototype can be captured and compared side by side |
| Port | Reviewed prototype | Product implementation | Existing public behavior and project constraints are preserved |
| Review | Product implementation and reference evidence | Review decision and follow-up notes | The rubric below passes or exceptions are documented |

## 2. Harvest

Harvest the full batch before judging it. Useful sources include interactive
sites, product UI galleries, film and motion, scientific and natural phenomena,
and print. Use `capture` for pages where layout, computed styles, interaction,
or browser motion matters. Use `video` for temporal references and local media.
Use `gallery` for image collections supported by gallery-dl.

Run `login <url>` once for sources that require an account. The persistent
browser profile stores the site's session, not credentials collected by this
tool. Bulk scraping logged-in platforms can trigger account restrictions; work
in deliberate batches appropriate to the source.

## 3. Decompose

Decompose at three levels. **Element** analysis describes an individual visual
or interaction. **Relationship** analysis explains echoes, contrasts, handoffs,
synchronization, and hierarchy between elements. **Experience** analysis
describes the visitor's sequence, pacing, focus, and information beats. A useful
system analysis needs evidence at all three levels.

Describe every reference through the same dimensions:

- **Color and light:** palette, contrast, illumination, glow, and hierarchy.
- **Material:** surface, depth, translucency, texture, and edge treatment.
- **Shape and geometry:** silhouette, repetition, proportion, and alignment.
- **Typography:** family, scale, weight, rhythm, and voice.
- **Density and layout:** whitespace, grouping, scanning order, and information load.
- **Motion:** trigger, animated properties, duration, easing, choreography or
  stagger, and semantics.

Prefer `animations.json` and `tokens.json` measurements over estimates from a
screen recording. Use video evidence when runtime behavior cannot be measured.

## 4. Card Format

Every `card.md` uses this exact structure:

```md
---
id: site-reference
kind: element
title: Reference title
category: motion
tags: [material]
medium: page
source: https://example.com
captured: 2026-01-01
palette: []
type: []
motion: []
media: []
related: []
---
# <title>

## Summary

TODO: one-line summary

## Source

- URL or file: <source>
- Captured: <ISO date>
- Detected: <auto-detected facts or none>

## Primary Dimension

TODO

## Secondary Tags

TODO

## What Is Good

TODO: describe concrete strengths by dimension

## What Not To Take

TODO

## Measured Data Highlights

TODO: cite tokens, animation values, timing, or frame evidence

## Candidate Mappings

TODO: fill only when applying this reference through a project profile

## Anti-Reference Notes

TODO: record rejection reasons when applicable
```

## 5. Filing

Read the whole inbox batch before proposing categories. File each item under its
primary dimension and record secondary dimensions as tags in `index.md`. A
human reviews the first batch's category list; keep the approved list stable.
Justify any new category by showing why existing categories cannot express the
reference's primary value.

File a reference that spans dimensions under the dimension that would be lost
if the reference disappeared from the library; record the other dimensions as
tags. Video references use one item-level card with media treatments under
`variants/`. Delete harvest noise rather than filing it as an anti-reference.
Anti-references are deliberate rejections with reusable boundary value, not
failed captures or irrelevant assets.

## 6. Unify Style

References influence shared tokens and primitives; never copy a reference into
one component in isolation. A mapping has one of three outcomes: adjust an
existing token, use an existing primitive, or request a new primitive. Escalate
the third outcome for a project decision.

Each project owns a closed motion vocabulary. Every motion verb has a semantic
definition and parameter range. Map new motion to an existing verb or escalate
it rather than silently expanding the vocabulary.

Translate system rules and relationships before selecting individual elements.
This preserves the logic that makes a source coherent instead of assembling a
collage of isolated details.

## 7. Translate Dynamic Content

Use this motion specification table:

| Trigger | Properties | Duration | Easing | Stagger | Semantics |
| --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO |

No semantics, no ship. Honor `prefers-reduced-motion`. Animate transform and
opacity unless another property is justified. Use the lowest implementation
rung that works: CSS transition, then WAAPI, then canvas or WebGL. Reserve heavy
rungs for signature elements named in the style profile. Use intensity tiers
when the project defines them.

## 8. Prototype Before Port

Build a standalone HTML prototype before modifying the product. Capture the
prototype with this tool and compare its screens or contact sheet side by side
with the reference. Resolve structural, token, and motion differences before
porting the result.

## 9. Review Rubric

- Fits the project's style profile.
- Uses only the approved motion vocabulary or documents an approved addition.
- Passes side-by-side fidelity review against the intended reference qualities.
- Provides a useful `prefers-reduced-motion` experience.
- Meets the project's performance budget.
- Does not overpower host content when the product is an overlay.

## 10. Anti-References

Keep rejected references and record the reason in the card. Anti-references
make boundaries explicit and are as valuable as positive references.

## 11. System Cards

One system card represents a site-level visual and experiential system. It is
stored at `library/systems/<site-slug>/card.md` and uses this structure:

```md
## Summary

One line.

## Sources

Captured pages and dates.

## Transferable Rules

| Rule | Evidence | Strength (strong/weak) |
| --- | --- | --- |

## Relationships

| From | To | Type | Evidence |
| --- | --- | --- | --- |

Type is one of: echo, contrast, handoff, sync, hierarchy.

## Scroll Narrative

| Step | Screenshot | Focal element | Motion state | Information beat | Pacing |
| --- | --- | --- | --- | --- | --- |

## Interactions

| Element | Feedback | Motion | Notes |
| --- | --- | --- | --- |

## What Not To Take

## Element Items
```

The generator prefills sources, measured relationship candidates, storyboard
evidence, and element links. An analyst verifies candidates and writes the
judgment sections. Transferable Rules are the primary output because they map
directly into project style profiles.
