// Ink Lab keeps the page font and applies texture only inside its glyphs.
import type { InkSettings } from "./marker-brush";
const NS = "http://www.w3.org/2000/svg";
let sequence = 0;
interface InkRow {
  rect: DOMRect; text: string; fontFamily: string; fontSize: string;
  fontWeight: string; direction: string;
}
function svg(tag: string, attrs: Record<string, string | number> = {}, parent?: Element): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  parent?.appendChild(el);
  return el;
}
export function inkRandom(seed: number): () => number {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function inkCracks(w: number, h: number, fs: number, seed: number, p: InkSettings): string[] {
  const r = inkRandom(seed);
  let clusters = Math.round(w / fs * p.amount * .45 + r() * p.amount);
  if (fs < 18) clusters = Math.min(clusters, w > fs * 4 ? 1 : 0);
  clusters = Math.min(clusters, 3);
  const paths: string[] = [];
  for (let c = 0; c < clusters; c++) {
    const cx = w * Math.min(.97, Math.max(.03, p.x + (r() - .5) * p.xJitter));
    const cy = h * Math.min(.98, Math.max(.02, p.y + (r() - .5) * 2 * p.yJitter));
    const lines = 2 + Math.floor(r() * 3);
    for (let l = 0; l < lines; l++) {
      const a = (p.angle + (r() - .5) * 2 * p.angleJitter) * Math.PI / 180;
      const len = fs * (.25 + r() * .7), segments = 3 + Math.floor(r() * 3);
      let x = cx + (r() - .5) * fs * .35, y = cy + (r() - .5) * fs * .12;
      let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
      for (let k = 0; k < segments; k++) {
        x += Math.cos(a) * len / segments; y += Math.sin(a) * len / segments;
        d += ` L${(x + (r() - .5) * fs * .06).toFixed(1)} ${(y + (r() - .5) * fs * .06).toFixed(1)}`;
      }
      paths.push(d);
    }
  }
  return paths;
}
export function drawInk(root: SVGSVGElement, row: InkRow, index: number, p: InkSettings, color: string, accent: string): void {
  const { rect } = row, fs = parseFloat(row.fontSize) || rect.height;
  const id = `lumen-ink-${sequence++}`;
  const defs = svg("defs", {}, root);
  const rough = svg("filter", { id: `${id}-rough`, x: "-10%", y: "-20%", width: "120%", height: "140%" }, defs);
  svg("feTurbulence", { type: "fractalNoise", baseFrequency: fs < 20 ? .9 : fs < 36 ? .5 : .25, numOctaves: 2, seed: 3, result: "noise" }, rough);
  svg("feDisplacementMap", { in: "SourceGraphic", in2: "noise", scale: (fs < 20 ? .6 : fs < 36 ? 1.2 : 2.4) * p.rough }, rough);
  const gradient = svg("linearGradient", { id: `${id}-color`, x2: 1, y2: 1 }, defs);
  svg("stop", { offset: 0, "stop-color": color }, gradient);
  svg("stop", { offset: 1, "stop-color": color, "stop-opacity": .88 }, gradient);
  const group = svg("g", { transform: `translate(${rect.left} ${rect.top})`, filter: `url(#${id}-rough)` }, root);
  const textAttrs = {
    x: 0, y: rect.height - Math.max(1, rect.height * .08),
    "font-family": row.fontFamily, "font-size": row.fontSize, "font-weight": p.weight,
    direction: row.direction, textLength: Math.max(1, rect.width), lengthAdjust: "spacingAndGlyphs",
    "paint-order": "stroke", "stroke-width": fs * p.boost, "stroke-linejoin": "round",
  };
  const text = (parent: Element, attrs: Record<string, string | number>) => {
    const el = svg("text", { ...textAttrs, ...attrs }, parent); el.textContent = row.text; return el;
  };
  const clip = svg("clipPath", { id: `${id}-clip`, clipPathUnits: "userSpaceOnUse" }, defs);
  if (p.style === "reverse") {
    // Preserve the original layout: the backing does not add inline padding.
    svg("path", { d: `M-2 2 Q${rect.width / 2} -1 ${rect.width + 2} 2 L${rect.width + 1} ${rect.height} Q${rect.width / 2} ${rect.height + 2} -2 ${rect.height - 1}Z` }, clip);
  } else text(clip, { fill: "black", stroke: "black" });
  // Clip paths ignore strokes; paint the boosted outline beneath the texture.
  const outline = p.style !== "reverse" ? text(group, { fill: color, stroke: color }) : null;
  const texture = svg("g", { "clip-path": `url(#${id}-clip)` }, group);
  svg("rect", { x: -3, y: -3, width: rect.width + 6, height: rect.height + 6, fill: `url(#${id}-color)` }, texture);
  if (p.blot > 0) {
    const blot = svg("filter", { id: `${id}-blot` }, defs);
    svg("feTurbulence", { type: "fractalNoise", baseFrequency: .03, numOctaves: 3, seed: 11 }, blot);
    svg("feColorMatrix", { values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${1.3 * p.blot} 0 0 0 ${-.5 * p.blot}` }, blot);
    svg("rect", { width: rect.width, height: rect.height, filter: `url(#${id}-blot)` }, texture);
  }
  for (const d of inkCracks(rect.width, rect.height, fs, row.text.length * 131 + index * 7, p)) {
    svg("path", { d, fill: "none", stroke: accent, "stroke-width": Math.max(.6, fs * .028 * p.thick), "stroke-linecap": "round", "stroke-linejoin": "round" }, texture);
  }
  if (p.style === "shadow") {
    // Put the shadow behind the texture, including the boosted glyph edge.
    const shadow = text(group, { fill: color, stroke: color, transform: `translate(${fs * p.shadow} ${fs * p.shadow})`, style: "filter:brightness(.55)" });
    group.insertBefore(shadow, outline ?? texture);
  } else if (p.style === "reverse") {
    text(group, { fill: "white", stroke: "white", "stroke-width": 0 });
  }
}
