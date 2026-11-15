// Geometry adapted from the local 1c fork exploration. Page text is untouched.
import type { ForkSettings } from "./marker-brush";
const SVG_NS = "http://www.w3.org/2000/svg";
let maskSeq = 0;
interface BrushRect { x: number; y: number; w: number; h: number }
interface LensSeed { q: string; n: number }
type Point = [string, number, number];
function seeded(seed: number) { let s = (Math.floor(seed * 9301) + 49297) % 233280; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
function noise1D(seed: number) {
  const r = seeded(seed), pts = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x: number) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
    const a = pts[((i % 512) + 512) % 512], b = pts[(((i + 1) % 512) + 512) % 512]; return a + (b - a) * t; };
}
function ribbonPath(pts: Point[]) {
  if (pts.length < 2) return "";
  const top = pts.map(([x, yc, hw]) => `${x},${(yc - hw).toFixed(2)}`);
  const bot = pts.slice().reverse().map(([x, yc, hw]) => `${x},${(yc + hw).toFixed(2)}`);
  return `M${top.join("L")}L${bot.join("L")}Z`;
}
function angledRibbon(x: number, y: number, length: number, width: number, angle: number) {
  const a = -angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  const top = [], bottom = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, along = (u - 0.5) * length;
    const half = Math.sin(Math.PI * u) * width / 2;
    top.push(`${(x + dx * along - dy * half).toFixed(2)},${(y + dy * along + dx * half).toFixed(2)}`);
    bottom.unshift(`${(x + dx * along + dy * half).toFixed(2)},${(y + dy * along - dx * half).toFixed(2)}`);
  }
  return `M${top.join("L")}L${bottom.join("L")}Z`;
}
// Sample clusters once per Lens, not once per wrapped line. Density changes reveal
// the same seeded candidates; changing angle or length never reshuffles them.
function brushAccentLayout(total: number, lens: LensSeed, s: ForkSettings) {
  const rnd = seeded(lens.q.length * 53 + lens.n * 97);
  const clusters = [], droplets = [];
  const candidates = Math.max(1, Math.ceil(total / 70));
  for (let i = 0; i < candidates; i++) {
    const x = total * (0.06 + rnd() * 0.9), y = (rnd() - 0.5) * 0.65;
    const threshold = rnd();
    const marks = [{ x, y, length: 0.45 + rnd() * 0.55, width: 0.4 + rnd() * 0.4, angle: rnd() * 2 - 1 }];
    const fragments = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < fragments; j++) {
      marks.push({ x: Math.max(0, Math.min(total - 0.01, x + (rnd() - 0.5) * 20)),
        y: y + (rnd() - 0.5) * 0.35, length: 0.05 + rnd() * 0.18,
        width: 0.25 + rnd() * 0.35, angle: rnd() * 2 - 1 });
    }
    if (threshold < s.bright * 0.55) clusters.push(...marks);
  }
  // Sparse exterior droplets, with a small concentration near the final lift.
  const dropletCandidates = Math.ceil(total / 150) + 3;
  for (let i = 0; i < dropletCandidates; i++) {
    const atTail = i >= dropletCandidates - 3;
    const x = atTail ? total - 12 + rnd() * 28 : rnd() * total;
    const threshold = rnd();
    const drop = { x, angle: rnd() * 2 - 1, width: 0.6 + rnd() * 0.8,
      length: 0.45 + rnd() * 0.65, gapOffset: rnd() };
    if (threshold < s.splat * (atTail ? 0.8 : 0.65)) droplets.push(drop);
  }
  return { clusters, droplets };
}
export function drawFork(overlay: SVGSVGElement, rects: BrushRect[], lens: LensSeed, s: ForkSettings, ink: string, toneColor: string, lineHeight: number) {
  const angled = true;
  const dryBase = 0.42;
  const total = rects.reduce((a, r) => a + r.w, 0), tail = Math.min(34, total * 0.25);
  const inkAlpha = Math.min(1, (0.62 - 0.46 * s.cover) * s.inkScale);
  const inkPaint = `fill="${ink}"`;
  const tone = "custom";
  const tonePaint = toneColor;
  const accents = brushAccentLayout(total, lens, s);
  let before = 0;
  rects.forEach((r, ri) => {
    const rnd = seeded(lens.q.length * 1.7 + ri * 3.3 + lens.n * 11);
    const T = 4 + s.cover * r.h, B = Math.max(6, Math.min(22, Math.round(T / 1.1)));
    const padL = 6, padR = 44, padT = 16, H = r.h + padT + 24;
    // Coverage raises the dry band through the original glyphs, rather than
    // placing its lower edge below the baseline like an underline.
    const bottom = padT + r.h - 1, cy = bottom - T / 2 - s.cover * r.h * 0.22, isLast = ri === rects.length - 1;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(r.w + padL + padR)); svg.setAttribute("height", String(H));
    svg.setAttribute("x", String(r.x - padL)); svg.setAttribute("y", String(r.y - padT));
    Object.assign(svg.style, { position: "absolute", left: r.x - padL + "px", top: r.y - padT + "px", overflow: "visible" });
    const prof = (x: number) => {
      const gx = before + x, left = total - gx;
      let p = gx < 4 ? 0.8 + gx * 0.09 : gx < 8 ? 1.12 : 1;
      let lift = -1.4 * (x / r.w);
      if (left < tail) { const k = Math.max(0, left / tail); p *= Math.max(0.05, k); lift -= (1 - k) * (2.5 + T * 0.15); }
      return { p, t: Math.min(1, gx / total), lift };
    };

    let ink = "";
    for (let k = 0; k < B; k++) {
      const off = (k - (B - 1) / 2) / (B - 1), edge = Math.abs(off) * 2, nz = noise1D(lens.q.length * 11 + k * 37);
      let run: Point[] = [];
      for (let x = 0; x <= r.w; x += 2) {
        const { p, t, lift } = prof(x);
        const dry = Math.min(0.95, dryBase * (0.35 + 0.65 * t) + 0.18 * edge * edge); // ragged outer edge
        if (nz((before + x) / 14) <= 2 * dry - 1) { ink += ribbonPath(run); run = []; continue; }
        run.push([(x + padL).toFixed(1), cy + lift + off * T * p, (T / B) * 0.78 * p]);
      }
      ink += ribbonPath(run);
    }

    let streaks = "";
    const lineMarks = angled ? accents.clusters.filter(mark => mark.x >= before && mark.x < before + r.w) : [];
    const nS = angled ? lineMarks.length : Math.round((s.bright * r.w) / 45);
    for (let i = 0; i < nS; i++) {
      if (angled) {
        const mark = lineMarks[i], x = mark.x - before, { p, lift } = prof(x);
        const y = cy + lift + mark.y * T * p;
        streaks += angledRibbon(x + padL, y, s.streakLength * mark.length,
          mark.width, s.streakAngle + mark.angle * s.spread);
        continue;
      }
      const xs = rnd() * r.w, len = 25 + rnd() * 90, w = 0.6 + rnd() * 1.1, o = (rnd() - 0.5) * 0.84, drift = (rnd() - 0.5) * 3;
      const pts: Point[] = [];
      for (let x = xs; x <= Math.min(r.w, xs + len); x += 2) {
        const u = (x - xs) / len, { p, lift } = prof(x);
        pts.push([(x + padL).toFixed(1), cy + lift + o * T * p + drift * u, (w / 2) * Math.sin(Math.PI * u) * p + 0.05]);
      }
      streaks += ribbonPath(pts);
    }

    let flecks = "";
    const lineDrops = angled ? accents.droplets.filter(drop => drop.x >= before && (isLast || drop.x < before + r.w)) : [];
    const tailN = isLast ? Math.round(s.splat * 7) : 0;
    const nF = angled ? lineDrops.length : Math.round(s.splat * (3 + r.w / 60)) + tailN;
    for (let i = 0; i < nF; i++) {
      const atTail = i >= nF - tailN;
      const x = angled ? lineDrops[i].x - before : atTail ? r.w - 14 + rnd() * 44 : rnd() * r.w;
      if (angled) {
        const gap = Math.max(0, Math.min(9, lineHeight - r.h - 4));
        if (gap < 1.5) continue;
        const drop = lineDrops[i], angle = s.fleckAngle + drop.angle * s.spread;
        const rad = angle * Math.PI / 180, W = Math.min(gap * 0.4, drop.width);
        const desired = s.fleckLength * drop.length;
        const L = Math.min(desired, (gap - W * Math.abs(Math.cos(rad))) / Math.max(0.001, Math.abs(Math.sin(rad))));
        const extent = (L * Math.abs(Math.sin(rad)) + W * Math.abs(Math.cos(rad))) / 2;
        const y = bottom + 0.5 + extent + drop.gapOffset * Math.max(0, gap - 2 * extent);
        // Fine tail and a curved, weighted head, rather than a round dot.
        flecks += `<path d="M${(-L / 2).toFixed(2)} 0 Q${(L * 0.12).toFixed(2)} ${(-W).toFixed(2)} ${(L / 2).toFixed(2)} 0 Q${(L * 0.12).toFixed(2)} ${W.toFixed(2)} ${(-L / 2).toFixed(2)} 0Z" transform="translate(${(x + padL).toFixed(2)} ${y.toFixed(2)}) rotate(${-angle})"/>`;
        continue;
      }
      const above = !atTail && s.cover > 0.5 && rnd() < 0.5; // above the stroke is text unless the stroke covers it
      const y = above ? cy - T / 2 - 1.5 - rnd() * 6 : bottom + 1 + rnd() * 6;
      const ang = ((-8 + (rnd() - 0.5) * 24) * Math.PI) / 180, L = 2 + rnd() * 9, W = 0.7 + rnd() * 1.6;
      const dx = (Math.cos(ang) * L) / 2, dy = (Math.sin(ang) * L) / 2, nx = (-Math.sin(ang) * W) / 2, ny = (Math.cos(ang) * W) / 2;
      const X = x + padL, f = (a: number, b: number) => `${a.toFixed(1)} ${b.toFixed(1)}`;
      // Teardrop: thin tail behind, fat head in the direction of travel.
      flecks += `M${f(X - dx, y - dy)}L${f(X + dx * 0.3 + nx, y + dy * 0.3 + ny)}L${f(X + dx, y + dy)}L${f(X + dx * 0.3 - nx, y + dy * 0.3 - ny)}Z`;
    }

    let inner = "", inkAttr = `${inkPaint} opacity="${inkAlpha.toFixed(2)}"`;
    if (String(tone) === "knock" && streaks) {
      const id = "lmv" + maskSeq++;
      inner += `<mask id="${id}" maskUnits="userSpaceOnUse"><rect x="-60" y="-60" width="${r.w + padL + padR + 120}" height="${H + 120}" fill="#fff"/><path d="${streaks}" fill="#000"/></mask>`;
      inkAttr += ` mask="url(#${id})"`;
    }
    inner += `<path d="${ink}" ${inkAttr}/>`;
    if (String(tone) !== "knock" && streaks) {
      const clipId = "lmv-clip-" + maskSeq++;
      if (angled) inner += `<defs><clipPath id="${clipId}"><path d="${ink}"/></clipPath></defs>`;
      inner += `<path d="${streaks}" style="fill: ${tonePaint}" opacity="0.92"${angled ? ` clip-path="url(#${clipId})"` : ""}/>`;
    }
    if (flecks) {
      const attrs = `${inkPaint} opacity="${Math.min(1, Math.max(inkAlpha, 0.5)).toFixed(2)}"`;
      inner += angled ? `<g ${attrs}>${flecks}</g>` : `<path d="${flecks}" ${attrs}/>`;
    }
    svg.innerHTML = inner;
    overlay.appendChild(svg);
    before += r.w;
  });
}

