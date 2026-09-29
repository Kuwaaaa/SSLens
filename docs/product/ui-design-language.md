# lumen UI Design Language

Date: 2026-09-27
Status: Design direction, partially measured

This document states lumen's visual language: what the product looks like, why,
and which options have already been tested and rejected. It is the "what and
why" layer. The "how" layer — token names, CSS variable contract, runtime
application — lives in `docs/technical/theme-system-design.md` and is not
duplicated here.

Every claim marked **Measured** was derived from pixel sampling or from a live
browser, and the measurement is stated so it can be re-run or disputed. Claims
without that label are design judgements. Open questions are marked **Open**
rather than resolved with a guess.

The working prototype for everything below is `docs/ui-optics-lab.html`, a
self-contained page with a host-background switcher. Read that page alongside
this document; it shows the rejected options too, which is most of its value.

## 1. The problem this language exists to solve

lumen's stated weakness was not ugliness. It was having no memorable identity —
nothing that makes a page carrying lumen recognisable as such.

Two forces make that hard, and they pull in opposite directions:

- lumen draws on **someone else's page**. The webpage remains the artifact. An
  overlay that asserts itself is an intrusion.
- A quiet overlay that borrows the host's own styling has no identity at all.

The resolution this language adopts is to split the surfaces, and to spend
identity only where lumen owns the pixels:

| Layer | What it is | Colour source | Identity budget |
| --- | --- | --- | --- |
| In-page layer | Markers over host content | Host's own `currentColor` | Form only, no colour |
| lumen's own surfaces | Lens card, panel, console, promo | Brand palette | Full |

This is not a compromise. It is the only split that works, and there is a
measurement behind it (§3.3).

## 2. Colour

### 2.1 One hue

**Measured.** The reference that prompted this direction (linusbio.com) was
sampled across frames of two of its videos:

- 90% of pixels sit within **±5°** of hue 205.
- Mean saturation **0.55–0.65**. It is saturated, not muted. Desaturating would
  be the wrong lesson to draw from it.
- Warm accent occupies **0.0%** of the background video, **2.8–5.4%** of the
  instrument shot at rest, and **16.3%** only in the single frame where a tube
  is completely full.
- Neutrals are **2–8%**.
- Every gradient on the site is one hue fading to transparent. There are **zero**
  hue-to-hue gradients.

lumen before this work spanned violet 270° to amber 40° — roughly **150°** of
hue, with six hues each holding about a sixth of the area. That hue spread, not
the gradients as such, is what read as machine-generated.

**The rule:** one hue. All structure and hierarchy is carried by value
(lightness), not by changing hue.

### 2.2 The hue is 194

Six values of hue 194 at roughly 13 / 24 / 40 / 58 / 78 / 95% lightness,
saturation held at 0.52–0.60.

**Measured.** This is convergence on something already in the product, not a
reskin: `apps/server/public/index.html` uses ink-green `#24515c`, which is
`hsl(191.9 44% 25%)`. The design docs describe that hex as 196°; it measures
191.9°. Either way it is inside this band. The violet in
`promos/lumen-card-theater.html` is the outlier, and that promo's dark-HUD
treatment also contradicts `docs/product/lens-design.md` §7.

**Why 194 and not the reference's 205.** 205–220 is the most crowded band on the
web — link blue, and close to every corporate brand blue. Given that the stated
problem is having no memorable identity, landing in the busiest ten degrees
available is the one mistake worth actively avoiding. 194 reads as teal rather
than blue while remaining a single cool hue.

Violet's only advantage was rarity, and that advantage is unusable: the in-page
layer takes no brand colour at all (§1), so there is no hue competition on the
host page where rarity would have paid off.

### 2.3 Warm accent on an area budget

One warm accent, on a **~5% area budget**, spent only on unread or open state.

Budget by area, not by opacity. **Measured:** in the prototype, one 1.1px warm
stroke every 6.3 grain periods yields 2.5–4% of the band across the whole
density ladder, which lands inside the reference's 2.8–5.4% at rest without
tuning an alpha. Setting the budget through a period ratio makes it hold at
every density automatically; setting it through opacity does not.

### 2.4 Gradients

A gradient may be **one hue fading to transparent**, and only to feather an
edge. Any gradient that travels from one hue to another is prohibited.

This keeps the light-wash marker legal, since its job is falloff. It makes the
earlier version of that marker illegal, because it mixed two brand colours.

### 2.5 Deleted

Violet. The cyan-plus-blue pair. Any orange-to-blue or blue-to-violet gradient.

## 3. The in-page layer

### 3.1 Colour comes from the host

Anything drawn over host content derives its colour from the host's own
`currentColor`.

The reasoning is that the host has already guaranteed that colour is legible
against its own background — it is the host's body text colour. No amount of
brand-colour tuning can make that guarantee for an unknown page.

**Measured, and this corrected an earlier conclusion of ours.** We had claimed
that a neutral channel with brand-coloured particles adapted well to hosts. On a
blue-gradient host the steel-blue particles **vanished entirely**. The
brand-coloured part was the failing part, not the neutral part. The prototype
has a `particles: brand / neutral` toggle that reproduces this.

### 3.2 Quantity is texture, never a tally

A reader does not need to know that a passage has fourteen Lenses. The visual
layer conveys *how much*; the exact number belongs in the Lens card.

**Measured, negative result.** A regular arrangement defeats this by itself: a
6×4 dot grid reads literally as "24". Density rendered as continuous opacity
also fails — 1 and 4 were indistinguishable, and no tuning curve fixes it,
because opacity is continuous while count is discrete.

What works is a **phase change**. At low density individual marks are
resolvable; at high density they overlap and fuse into continuous texture and
individuality is lost. Four steps on a 17 / 9 / 5.5 / 3.6px spacing scale read
as *a little / some / a lot / packed*, with nothing countable at any step.

**Measured.** Round marks cannot produce a phase change at all. The union of two
overlapping circles is just a larger circle, so overlapping dots still read as
dots. Only elongated or angular marks lose identity by overlapping. This is why
the mixed shapes-plus-specks variant fused worst of the three tested — it
retained residual countability at the densest step, the exact property it was
built to remove.

Varying mark length matters as much as irregular placement: short faint marks
fuse into the mass first while long bright ones survive longest, so the
transition is gradual rather than a switch. Uniform-length marks fuse abruptly
and read as a screen tint rather than as substance.

### 3.3 Palette changes are nearly free on the host page

**Measured.** Switching the palette moves about **4%** of marker pixels, because
everything except the warm accent grains derives from the host's
`currentColor`.

The consequence is worth stating plainly, because it reorders the work: colour
decisions are cheap on the overlay and expensive on lumen's own surfaces. When
the palette is under discussion, what is actually being decided is what the card,
panel, console and promo look like — not what the host page looks like.

### 3.4 Marker form: a bounded region

The marker is an **enclosure**, not a line.

A plain underline was rejected as reading cheap. An underline plus two ticks is
still a line and two points. A band at the top edge plus a band at the bottom
edge plus two end-caps is a bounded region, which makes the "vessel" reading
literal rather than metaphorical.

- **End-caps stay.** Their job is marking where the passage ends.
- **Bands graze the text.** They sit at the boundary of the text's own area,
  crossing into the descender zone but never into the x-height. Two narrow
  grazing bands carry roughly the same mark area as one wide band below the
  text, while never entering the region where the glyph ink lives.
- The texture goes **inside** that region. Marks belong in the container.

**Measured, and worth knowing before implementing.** `background-position: 0%`
and `100%` resolve against the font's **ascent/descent metrics**, not against
where glyph ink actually ends. A band positioned at the metric edge leaves a
visible gap and does not graze. Both edges need pulling inward — roughly
`0.13em` — to sit on the ink.

**Open:** the top band currently does not graze. The bottom edge was corrected;
the same inset applied at the top is insufficient, so the top band still floats
clear of the ascenders and reads as a detached stripe rather than as the upper
edge of a container. Three sides are closed, the fourth is merely adjacent. Fix
before implementation.

**Open:** final mark shape. Measured so far:

- **Thin quadrilaterals** (scratch geometry widened from ~0.9px to ~2px) are the
  current best. They inherit the proven period/angle table, so the gradual
  fusion needs no retuning, while the added width reads as angular and
  instrument-made rather than as damage.
- **Triangles** (`repeating-conic-gradient`; `repeating-linear-gradient` cannot
  draw a wedge) held the orientation hypothesis only **partially**. Overlap does
  generate new vertices at packed density, and it does read as calibrated rather
  than damaged. But every wedge in one conic layer shares an apex angle, so
  sparse steps look more uniform than varied-length scratches. Partial win.
- **A continuous wave** failed its own premise, measured. The claim was that a
  curve is uncountable by construction. Rendered as a tiled scallop it is a row
  of separate rings at the two sparse steps — four, then seven — which is exactly
  the countable lattice §3.2 exists to eliminate. The property belongs to the
  **continuity of the stroke**, not to waviness; a wave is only uncountable once
  its period is short enough that bumps touch.

One architectural note on the wave, if it is revisited: `text-decoration:
underline wavy` is among the few properties `::highlight()` honours (§7.1), so a
true single-stroke wave is the only candidate that might avoid the per-rect
element path. It would give up density control, since amplitude and frequency
are not author-controllable on a decoration — only thickness and colour are.

### 3.5 The constraint changes inside the text's area

In a band below the text nothing competed with the marks, so density was free.
Inside the text's own area the governing constraint changes from *are the marks
visible* to *is the text still legible*. Host body text is typically at least
4.5:1 against its background, and that is the limit that must hold.

**Measured.** The band's cost is isolated by differencing: render the identical
passage twice, with and without the texture, and subtract. Dark host, teal
palette, four density steps (`tmp-shots/control-gb.mjs`):

| Host / script | No band | Sparse | Packed | Band's cost |
| --- | --- | --- | --- | --- |
| Dark / Chinese | 6.04:1 | 5.90:1 | 5.60:1 | 0.13–0.43 |
| Dark / Latin | 9.61:1 | 8.12:1 | 5.18:1 | 1.49–**4.42** |
| Paper / Latin | 15.07:1 | 14.42:1 | 12.38:1 | 0.65–2.69 |
| Paper / Chinese | 13.99:1 | 13.77:1 | 13.21:1 | 0.22–0.78 |

All eight combinations are legal. Worst case is dark host, Latin, packed, at
5.18:1.

**Two things here corrected earlier claims of ours, including one in this
document.**

First, a measurement artifact. An initial pass reported that CJK fails 4.5:1 on
dark hosts at *every* density. That method averaged luminance across the
grazing zone *including glyph ink* and compared the mean against the text
colour — so for CJK, where the zone holds several times more ink, the mean was
dragged toward the text colour and the ratio collapsed toward 1:1. It was
averaging the text into its own background. Differencing two renders removes the
dependence on ink coverage entirely, and excluding ink from the background
sample moves every figure by under 0.4 and changes no verdict.

Second, the claim that the 80–90% non-ink figure collapses for CJK was right in
direction and overstated in magnitude. Ink coverage *inside the grazing zones* —
the outer 20% of the line box — measures 1.1–1.7% for Latin and 5.9–8.1% for
Chinese. CJK carries four to five times more ink there and does need its own
budget, but both are low in absolute terms, because the band lives at the
extreme edges where even Han glyphs leave margin. The em square is full in the
middle, which is the region this band never enters.

**The practical consequence is inverted from what was expected.** Latin is the
expensive script, not CJK — but only because the CJK parameters had already been
cut to roughly a third. CJK is cheap because it was given a reduced budget;
Latin runs at full parameters and is where the margin actually goes. So two
parameter sets are still required, and Latin at packed density on a dark host is
the case to watch, not CJK.

Validate every marker change against both scripts regardless. The reason is no
longer that CJK is fragile; it is that the two scripts have different budgets and
it is easy to tune one while breaking the other.

## 4. lumen's own surfaces

### 4.1 Deep field instead of a border

lumen's own surfaces sit on a **deep field**: several large blurred single-hue
shapes plus one small sharp bright focal element. Structure comes from value, not
from hue or from photographic detail.

On such a field a card needs no border and no heavy shadow. This removes the
frosted-glass-plus-coloured-rim treatment the promo page currently relies on.

### 4.2 The field must be capped in value

**Measured, and this corrected the claim above at a larger size.** A 236×90px
card separates cleanly on the field. A 258×322px panel does not: it is tall
enough to span both the dark and the light regions of the field. Sampling
relative luminance along the panel edge every 2% of its height, the left edge ran
4.9–11.4:1 but the right edge, where the bright blurred form sits, bottomed out
at **2.27:1** — under the 3:1 minimum for a non-text UI boundary.

The fix is not a border and not a shadow. It is a **cap on the field's value
range**. Sweeping the brightest blurred shape's lightness: 63% gives 2.27:1,
56% gives 2.73, 50% gives 3.24, 44% gives 3.99.

**Rule:** the brightest blurred form in a deep field may not exceed roughly
**50% lightness**. At that cap the surface stays genuinely borderless.

**Measured, negative result.** Adding `0 18px 44px hsl(196 50% 12% / 0.34)` moved
the worst edge only from 2.27:1 to 2.56:1, still under 3:1. A shadow cast
downward cannot rescue a vertical edge. It is also worse on other grounds, since
it reintroduces exactly the treatment §4.1 removes. The shadow is legal under
the single-hue rule; it simply is not the mechanism that solves this.

### 4.3 Never apply the deep field to a host page

The reference site controls a closed world of its own. A host page is someone
else's content. Defocusing it is the intrusive move already rejected as the
"focus-plane marker" — an overlay does not get to blur the artifact.

The deep field applies to the Lens card backdrop, the settings panel, the
console and the promo. It never applies in the page.

## 5. The settings entry

**There is no orb.** The floating orb is deleted. Its counter role is gone
entirely — count belongs in the Lens card, and the marker already carries the
sensory version of quantity.

The replacement is an **edge, not an object**: a flat rail tucked against the
viewport edge. At rest it is a single hairline flush to the edge; on approach it
expands, and only the width animates. No element enters or leaves, so nothing
can read as a tooltip popping up.

**Measured.** The rail occupies about 700px² against the orb's roughly 3,000px²
including its shadow, and it sits at the extreme edge where no content lives.

The argument is that an object has a silhouette, and therefore a relationship to
the content it sits on. An edge has no silhouette. This is also why the resting
state must be a hairline rather than a small pill — nobody experiences a
scrollbar as a bolted-on widget.

## 6. Reading mode has no control surface

**Decision:** reading mode is removed from the UI. There is no Quiet / Thinking /
Full selector.

The reason is ordering, not design: the product has no users yet, so the premise
for asking a reader to choose a social-signal volume does not yet exist. UI
effort goes elsewhere.

**Measured.** The segmented selector was the largest single object in the panel,
taking 18.5% of a 258×322px panel — while configuring the one setting a reader
has no vocabulary for. Nothing else in the panel has three buttons: not theme,
not notifications.

**What this does not mean.** Removing it from the UI is not removing it from the
token contract. `docs/technical/theme-system-design.md` places reading mode
second in the priority chain:

```text
accessibility > reading mode > surface constraints > theme personality
```

It is load-bearing there — a loud theme must not override Quiet mode, reduced
motion, or a surface's readability constraints — and it drives paired values such
as `--lumen-marker-opacity` and `--lumen-bloom-opacity` per
`[data-lumen-theme][data-lumen-mode]`.

So `data-lumen-mode` keeps existing, keeps its slot above theme personality, and
is held constant at **Thinking**. What is deleted is only the requirement that a
reader pick a value. Revisit once there are users; if Quiet turns out to serve a
temporary "I am reading, leave me alone" intent, it will need an entry point of
its own (a shortcut, not a panel control) rather than relying on system
accessibility preferences.

## 7. Implementation constraints

These are not style preferences. Each one is a thing that broke.

### 7.1 One element per client rect

Markers must be rendered as **one element per `Range.getClientRects()` rect**,
with any randomisation seeded from the rect's x.

Two independent requirements converge on this, which is why it is settled rather
than open:

**The Custom Highlight API cannot draw a texture.** `::highlight()` accepts only
a small property set. **Measured in Chromium** (`tmp-shots/probe-highlight.mjs`,
which sets fifteen properties on `::highlight()` and reads back the cascaded
style):

| Honoured | Dropped |
| --- | --- |
| `background-color` | `background-image` |
| `color` | `filter`, `backdrop-filter` |
| `text-decoration-*` | `box-shadow`, `opacity`, `transform` |
| `text-shadow` | `mask-image` |
| `-webkit-text-stroke` | `border-*`, `padding-*`, `outline-*` |

A texture is a `background-image`, so a textured fill cannot use `::highlight()`
at all. (The spec draft at `drafts.csswg.org` is blocked by network policy in
this environment; the table above is the engine's own behaviour rather than a
reading of the spec.)

**Identical texture on every wrapped line.** Under
`box-decoration-break: clone`, every line fragment restarts the background
origin, so all lines of one wrapped passage show the **same** texture. That
reintroduces regularity at the paragraph scale rather than the mark scale, and no
period relationship fixes it. Only per-fragment positioning does.

A useful side effect: once marks are per-rect elements, `clip-path` with
per-mark rotation becomes practical, which is what makes angular mark shapes
viable at all (§3.4).

### 7.2 Things that break on wrapped inlines

- **`mask-image` cannot be used for a fill reveal.** A mask on an inline clips
  its text as well as its background. Measured: a left-to-right fill ate words
  mid-sentence. Animate `@property`-registered `<color>` values from
  `transparent` plus a `background-position-x` drift instead.
- **End-caps cannot be absolutely positioned.** An absolutely positioned
  pseudo-element on a wrapped inline resolves against the union of all
  fragments, so `right: 0` lands at the paragraph's right edge. Measured: the
  closing cap detached and floated mid-paragraph. Use `display: inline-block`
  with `vertical-align` so caps flow with the text.
- **Inlines need `box-decoration-break: clone`** to paint per line box.
- **`vertical-align` on a multi-row inline-grid must be `middle`.** A fixed em
  offset pins the box's top edge relative to the baseline, so a grid that gains
  rows hangs progressively lower.

### 7.3 Texture period relationships

For layered `repeating-linear-gradient` texture, measured failures:

- **Small-denominator period ratios band.** Periods at ×1 / ×1.5 / ×2 are 2:3:4
  and re-align every 6 periods, producing visible vertical banding at medium
  density and a hard plaid at high density. The ratios are the problem, not the
  angles.
- **Coprime periods at parallel angles are worse than a lattice.** Three
  parallel rulings of different pitch beat into a one-dimensional moiré — a
  regular light-dark ripple. Non-parallel angles are what kill it, because the
  beat becomes two-dimensional and its period exceeds any real marker length.
- **Layer count matters as much as ratios.** With three layers the 2-D beat
  period was still short enough to show a repeating motif about every 50px, so a
  three-line passage showed the same shape three times. Five layers at
  83 / 77 / 71 / 66 / 61° with multipliers 1 / 1.32 / 1.61 / 2.07 / 2.39 pushes
  the beat past any plausible marker length.
- **An integer accent period reads as a tick scale.** At ×6 the warm layer locks
  to the neutral layers and warm marks land at even intervals. ×6.3 floats them.

## 8. Tested and rejected

Kept as a list so the same ground is not re-covered. Each is demonstrated in
`docs/ui-optics-lab.html`.

| Rejected | Why |
| --- | --- |
| Floating orb | Reads cheap; an object on someone else's page; counter role deleted |
| Six Lens types | Unnecessary taxonomy; two classes suffice |
| Plain underline | Prominent but reads cheap |
| Focus-plane marker (blurring the host) | An overlay may not defocus the artifact |
| Orange/blue/violet gradients | ~150° hue spread is what reads as machine-generated |
| Continuous opacity for count | Opacity is continuous, count is discrete; 1 and 4 indistinguishable |
| Regular dot lattice | A 6×4 grid reads as "24"; invites the counting it exists to avoid |
| Round marks for density | Union of two circles is a circle; no phase change possible |
| Uniform-length marks | Fuse abruptly; read as a screen tint, not as substance |
| Brand-coloured particles on host pages | Measured: vanish entirely on a blue-gradient host |
| Shadow to separate a panel from its field | 2.27:1 → 2.56:1 only; still under 3:1 |
| Reading mode selector in the panel | 18.5% of the panel for a setting with no user vocabulary |
| `mask-image` fill reveal | Clips the text, not just the background |
| Absolutely positioned end-caps | Resolve against the fragment union; detach on wrap |
| Scalloped-tile "wave" | Renders as a countable ring row at sparse density |
| Averaging glyph ink into a background contrast sample | Drags the mean toward the text colour; collapses the ratio toward 1:1 |

## 9. Open questions

1. **Mark shape** (§3.4) — thin quadrilaterals lead; triangles are a partial
   win; the wave needs rebuilding as a single continuous stroke before it can be
   judged. Blocks marker implementation.
2. **The top band does not graze** (§3.4) — the enclosure is closed on three
   sides only. A positioning fix, not a design question.
3. **Surface reconciliation** — `promos/lumen-card-theater.html` (dark
   cinematic violet→amber) and `apps/server/public/index.html` (cream paper,
   ink-green) share no DNA and read as two products. Both need to move onto §2
   and §4. Not yet scheduled.

## 10. Related documents

- `docs/technical/theme-system-design.md` — token layers, CSS variable contract,
  runtime application, and the roadmap feedback contract in its §13. Theme work
  must update the `theme-system` entry in `docs/roadmap.json` at stage
  boundaries and re-run `bun scripts/export-roadmap.ts`.
- `docs/product/lens-design.md` — Lens product semantics; its §7 constrains
  marker loudness.
- `docs/ui-optics-lab.html` — the working prototype, including rejected options.
- `docs/ui-specimen.html` — state matrix across themes and hosts.
