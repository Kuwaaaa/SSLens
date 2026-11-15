# Graffiti Highlight

Status: prototype (2026-11-04). Not yet implemented in the extension and not yet registered in the roadmap.

## Goal
Replace the text of a short highlight on the page with brush lettering, using the owner's reference image: blue marker script with yellow sparkle flecks. The highlight is static. The only motion is a one-shot "boom" when the composer opens.

## Prototype
`docs/graffiti-highlight-lab.html`. Open it directly in a browser. Its toolbar switches the theme, the Latin and CJK fonts, the tier labels, and boom on/off. It also has a sandbox for testing your own text.

## Decisions so far
- The highlight must look good in both Chinese and English, including mixed text. The font is chosen per character: Latin uses a script font (Kaushan Script by default), CJK uses a brush font (Zhi Mang Xing by default).
- There is no handwriting animation. The highlight stays static.
- Boom on composer open: a jagged yellow starburst with a blue outline, about 22 blue and yellow ink particles, a squash on the word, then the composer pops in. Total about 450ms. Skipped under `prefers-reduced-motion`.
- Two tiers:
  - **graffiti**: the highlight fits on one line, has visual length ≤ 14 units (CJK character = 1, Latin character ≈ 0.55), and the fit scale is ≥ 0.7.
  - **brush**: everything else. The original glyphs stay, with a brush wash and sparse yellow dots behind them.
- Layout strategy: the original text stays in the DOM and keeps the layout. In the graffiti tier it is transparent. The art is an `aria-hidden` absolute overlay, so selection, copy and screen readers still work. The only reflow is 0.14em of padding on each side. Horizontal overflow is roughly 4% or less; vertical overflow is allowed. Two background-coloured drop-shadows knock the art out from neighbouring lines.
- Look: per-character seeded jitter (rotation, y offset, scale), with a larger first character. Edges are roughened with SVG `feTurbulence` and `feDisplacementMap`. Sparkles are gradients limited to the glyphs with `background-clip:text`. A `-webkit-text-stroke` of 0.045em thickens the stroke. A tapered swash runs under the word.

## Revision 2026-11-04: readability first
The owner asked for a more restrained style that keeps text readable. The new parameters replace the values above:
- Default fonts: Caveat Brush for Latin and ZCOOL KuaiLe for CJK. Kaushan Script and Zhi Mang Xing stay selectable but are too wild to be the default.
- Art size is 1.15em (was 1.7em). Rotation jitter is ±2.5° (was ±5.5°). Y jitter is ±0.03em. Scale ranges from 0.96 to 1.04, with the first character at 1.08. Tilt is -1° to -3°. SkewX is -3°.
- The roughness displacement scale is 1.1 (was 2.6). Text stroke is 0.018em. Sparkles are sparser. The swash is thinner and has opacity 0.55.
- Graffiti tier: visual length ≤ 12 units, fit capped at 1.05 × the original width, and falls back to brush below a fit of 0.72. Breathing padding is 0.06em.
- Boom uses 14 particles (was 22).
- **No per-character floating (owner, 2026-11-04).** Glyphs are not individually rotated, offset or scaled, and the first character is not enlarged. The whole word shares one direction, a fixed rotate of -2° plus skewX of -3°, and every highlight uses the same tilt. Only the sparkle texture offset still varies per character. This supersedes the "per-character seeded jitter" in the earlier decisions.

## Direction discussion 2026-11-04
The owner said the problem is mainly the font swap, because highlights also appear in serious articles. Highlights are function-first but should still look good.

The comparison prototype is `docs/highlight-directions-lab.html`. It is a serious economics article (zh and en) with a segmented control for A, B and C:
- **A · re-ink**: keeps the host font. Text turns Lumen blue, with faux-bold via text-shadow so the width does not change. A thin tapered swash runs under the text with sparse yellow dots. It looks the same at any length.
- **B · graffiti on open**: looks like A at rest. On hover or while the composer is open, short highlights become graffiti and long ones get the brush wash.
- **C · by heat**: lv0 is a faint swash only. lv1 is A. lv2 has a heavier swash, more dots and a reply-count chip. lv3 (≥30 replies) is graffiti when short and the brush wash when long.

Known issue with A: blue text plus an underline reads like a hyperlink. Candidate fixes are to keep the host text colour and show only the swash, or to stop using link blue. This is not decided yet.

## Open items for implementation
- CJK font delivery: subset on the server per highlight text, or bundle subset fonts in the extension. Do not rely on Google Fonts from content scripts, because host-page CSP and privacy are concerns.
- The CSS Custom Highlight API cannot change fonts, so the graffiti tier must wrap the range in a span. Isolate it against host CSS.
- Re-run the tier decision on resize and after fonts load.
- The brush wash in dark mode is a little muddy. Tune its alpha per theme.
