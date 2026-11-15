# LinusBio guide-writing experiment

Date: 2026-10-17

## Question and design

Does adding explicit evidence-to-role and inference safeguards change an independently written LinusBio art guide?

- Run A receives an exact snapshot of the current `guide/playbook.md` and `guide/style-profile.template.md` (joined with a separator).
- Run B receives that same snapshot plus eight additional evidence and inference requirements. The existing canonical instructions are unchanged.
- Two fresh agents receive the same task, corpus, language, expected length, and output requirements. Neither receives the parent conversation or the other output. No model override is supplied.
- Both use existing local LinusBio captures, JSON, element analyses, and the system card. Existing review findings, lumen product adaptations, theme specifications, and CSS are excluded from their assigned corpus.
- No new crawling is requested. Page screenshots and video contact sheets are available as local cache files. Initial parent discovery with ordinary `rg --files` missed gitignored screenshots; direct directory inspection corrected that error. Both agents were allowed to inspect available media from the start; Run B received an explicit correction after Run A finished.
- Each agent writes one complete English website guide, covering the same seven dimensions, and leaves human review unfilled.

## Assessment criteria fixed before reading outputs

1. Does the guide classify visible component roles and preserve variants rather than generalize from page-wide counts?
2. What does it actually prescribe for action controls, content panels, and other geometric roles? Which exact values are supported or left unknown?
3. Does it confuse raw measurements, earlier analyst interpretations, new inferences, or product adaptation decisions?
4. Does it handle counterexamples and unavailable screenshots honestly?
5. Are colors, typography, layout, motion, and interaction-state instructions useful and appropriately scoped?
6. Do additional safeguards improve correctness at a material cost to actionability or completeness?

## Limits

This is one paired qualitative trial, not a statistical demonstration. The existing system and element cards already contain analyst interpretations, so this tests synthesis from a mixed evidence corpus rather than independent measurement of the live website. Both agents receive the same general source and output constraints, but may choose different samples. No downstream implementation is requested, so the trial cannot establish whether either guide would reproduce the previous product CSS decisions. The parent initially described screenshots as missing because a gitignore-aware listing omitted them. This was corrected during the run; screenshot discovery and inspection were not standardized before agent launch, so visual sampling remains a confound.

## Results

The square-button conclusion was **not reproduced**. Both independently written guides identify pill-shaped action controls. This run therefore does not support attributing the earlier square product buttons to the original writing instructions alone.

| Assessment | Run A: original instructions | Run B: supplemented instructions |
| --- | --- | --- |
| CTA geometry | Prescribes pill silhouettes, with label plus circular arrow; lists `9999px` for CTA/navigation controls. | Distinguishes Contact us outer anchor (full rounding), Discover more painted inner container (`84px`), and its separate `32 x 32px` circular arrow disc. |
| Other radii | Lists `0px` for rows/ordinary wrappers and `8px` for sheets/tiles; declines to universalize `84px` and `10px` because ownership is unclear in its sample. The wrapper assignment is cited to an aggregate token file, which alone does not establish that role. | Avoids assigning aggregate zero-radius counts to component defaults; labels the Publications sheet's `8px` as an earlier analyst measurement rather than its own direct measurement. |
| Evidence separation | Distinguishes FACT and PROPOSED, reports direct image inspection, and acknowledges capture differences. Some earlier interpretations and raw measurements share the FACT label. | Separates OBSERVED, INFERRED, and PROPOSED and repeatedly identifies earlier analyst evidence as provisional. |
| Typography | Broader usable role table, including earlier `16px / 24px` body summary. | Traces home body copy to archived `.body-m` and reports a conflict with that earlier summary instead of silently merging them. |
| Motion | Identifies the dropdown easing exception to the one-curve summary; offers proposed reduced-motion alternatives. | Independently identifies the same easing exception and adds archived CTA hover styling, clearly distinguishing source declarations from exercised states. |
| Breadth and usability | Broader coverage across six inspected images, more site sections, a compact token table, and media choreography. | Four inspected page screenshots plus archived HTML/CSS; more precise component attribution but fewer ready-to-copy global defaults. |
| Unmeasured states | Focus, pressed, disabled, loading, error, latency, and reduced-motion behavior remain unverified. | The same gaps remain unverified; authored hover rules are separated from runtime evidence. |

### Parent verification

- Independently opened the existing desktop Home viewport: Contact us is visibly a pill with a separate white circular arrow disc.
- Parsed the archived Home MHTML with Python's standard-library email parser. Contact us carries `rounded-full`, `p-[8px_8px_8px_16px]`, and `gap-[8px]` on its outer anchor. Discover more has `rounded-[84px]`, `pl-[18px]`, `pr-[8px]`, `py-[8px]`, and `gap-[16px]` on an inner container; its arrow child carries `rounded-full`, `w-[32px]`, and `h-[32px]`.
- Checked that both guides' local reference-definition targets exist. This is a link-integrity check, not validation of every attributed fact.
- Independently recomputed two flat-field contrast examples from the stated source colors: 60%-opaque `#171717` over white is about `4.687:1`; 60%-white over `#317ea6` is about `2.652:1`. Run A rounds these to `4.69` and `2.65`; Run B uses rounded/composited approximations `4.67` and `2.70`. The supplemented protocol does not guarantee numerical accuracy. Neither calculation establishes contrast over a moving video.
- Run A's typographic encoding corruption was repaired by its author after delivery, without changing its findings or sample. Run B received the screenshot-discovery correction during its run. These interventions are recorded rather than hidden.
- Verified that protocol A matches the canonical writing guides and protocol B contains that exact baseline followed by additions. Canonical writing guides and product implementation were not changed by this experiment.

### Interpretation

The observed benefit of the added requirements is more explicit evidence provenance and stronger tracing of component roles to painted elements. The baseline also produces a reasonable pill-button conclusion and catches the motion-curve exception. The result supports adding safeguards against role mixing, but does not prove the safeguards caused every difference: one run per condition and freely chosen source samples cannot isolate that causal effect.

The previous claim that page-wide zero-radius counts caused the earlier square buttons remains an unconfirmed hypothesis. A separate review of the reference-to-product adaptation and implementation decisions would be needed to locate that failure. These two guides describe the reference website; neither is an approved replacement for lumen's product theme contract.

### Deliverables

- [Guide A: original instructions](guide-a.md)
- [Guide B: supplemented instructions](guide-b.md)
- [Protocol A snapshot](protocol-a.md)
- [Protocol B snapshot](protocol-b.md)

## Source snapshots

The assigned corpus remains in the repository. Checksums of the protocol sources and key reference files at experiment setup:

- `tools/art-director/guide/playbook.md` — SHA256 `9fda5f77cc87f3c86f1d4e9abf81bb5a1beae77394117017fefefa759070ef03`
- `tools/art-director/guide/style-profile.template.md` — SHA256 `73d8bcb4a1eb2423bc3445e612e32f71935ea6a748837d9bb5971b41b67c9600`
- `tools/art-director/library/systems/linusbio/card.md` — SHA256 `bb424b637bd22fd24e72ed113202f5396a17a9688769d46e11c14f6f29fc3c6a`
- `tools/art-director/library/color-and-light/linusbio-home/card.md` — SHA256 `2989f818268ab5cbf8f11d86473780fb11965b9bf1fac56bef498f5a18592ada`
- `tools/art-director/library/color-and-light/linusbio-home/tokens.json` — SHA256 `acf67234b2cbc36c7183069fa923f8422058843dfa2804b74c3d6d338c5b7ea8`
- `tools/art-director/library/_inbox/www.linusbio.com/linusbio-home/tokens.json` — SHA256 `8a514b3a9859c9cb86e81aa24536b0b8791928fb499580987c28006b85c600b1`



