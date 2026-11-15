import type { RegionAnchor } from "@lumen/schema";
import type { RegionAdapter, RegionTarget } from "./adapter";
import type { RegionRect } from "@lumen/schema";
import { fromFraction, toFraction } from "./geometry";

function bounds(element: Element): DOMRect | null {
  if (!element.isConnected) return null;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const css = getComputedStyle(node);
    if (css.visibility === "hidden" || css.display === "none" || Number(css.opacity) === 0) return null;
    if (css.transform !== "none") {
      const matrix = new DOMMatrixReadOnly(css.transform);
      if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.a <= 0 || matrix.d <= 0) return null;
    }
  }
  const rect = element.getBoundingClientRect();
  return rect.width >= 12 && rect.height >= 12 ? rect : null;
}
function selectorFor(element: Element): string {
  const path: string[] = [];
  for (let node: Element | null = element; node && node !== document.documentElement; node = node.parentElement) {
    if (node.id && document.querySelectorAll(`#${CSS.escape(node.id)}`).length === 1) { path.unshift(`#${CSS.escape(node.id)}`); break; }
    const siblings = node.parentElement ? Array.from(node.parentElement.children).filter(child => child.tagName === node!.tagName) : [];
    path.unshift(`${node.localName}:nth-of-type(${siblings.indexOf(node) + 1})`);
  }
  return path.join(" > ");
}
function signature(element: Element) {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
}
// A source-attribute fingerprint avoids attaching an old region to replaced media.
// This is local identity evidence, not a security hash, and reads no image bytes.
function mediaKey(element: Element): string | undefined {
  if (!element.matches("img, video")) return undefined;
  const source = ["src", "srcset", "poster"].map(name => element.getAttribute(name) ?? "").join("\n");
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  return `${(hash >>> 0).toString(16).padStart(8, "0")}:${source.length}`;
}
function resolveElement(anchor: RegionAnchor): Element | null {
  if (anchor.target.kind !== "web-element") return null;
  const target = anchor.target;
  try {
    const matches = document.querySelectorAll(target.selector);
    const element = matches.length === 1 ? matches[0] : null;
    return element?.localName === target.tag && (!target.text || signature(element) === target.text) && (!target.mediaKey || mediaKey(element) === target.mediaKey) ? element : null;
  } catch { return null; }
}
function viewportBounds(): RegionRect {
  return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
}
function pageTarget(): RegionTarget {
  const bounds = viewportBounds();
  return {
    bounds,
    capture(rect) {
      const current = viewportBounds();
      if (current.width !== bounds.width || current.height !== bounds.height) return null;
      return {
        version: 1,
        coordinateSpace: "page-pixels",
        target: { kind: "web-page" },
        rect: { x: rect.x + window.scrollX, y: rect.y + window.scrollY, width: rect.width, height: rect.height },
      };
    },
  };
}
export function webpageRegionAdapter(): RegionAdapter {
  return {
    pick(x, y) {
      // Webpage selection is a viewport gesture, not an element gesture. This
      // lets the user start in whitespace and drag across multiple elements.
      void x; void y;
      return pageTarget();
    },
    resolve(anchor) {
      if (anchor.coordinateSpace === "page-pixels" && anchor.target.kind === "web-page") {
        return new DOMRect(anchor.rect.x - window.scrollX, anchor.rect.y - window.scrollY, anchor.rect.width, anchor.rect.height);
      }
      if (anchor.coordinateSpace !== "element-fraction") return null;
      const element = resolveElement(anchor), box = element && bounds(element);
      if (!box) return null;
      const rect = fromFraction(anchor.rect, box);
      // Clip markers to nested scrolling containers; never cover hidden content.
      let left = rect.x, top = rect.y, right = left + rect.width, bottom = top + rect.height;
      for (let node = element!.parentElement; node && node !== document.body; node = node.parentElement) {
        const css = getComputedStyle(node), clip = node.getBoundingClientRect();
        if (/hidden|clip|auto|scroll/.test(css.overflowX)) { left = Math.max(left, clip.left); right = Math.min(right, clip.right); }
        if (/hidden|clip|auto|scroll/.test(css.overflowY)) { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
      }
      return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : null;
    },
    jump(anchor) {
      if (anchor.coordinateSpace === "page-pixels" && anchor.target.kind === "web-page") {
        window.scrollTo({ top: Math.max(0, anchor.rect.y - (window.innerHeight - anchor.rect.height) / 2), left: Math.max(0, anchor.rect.x - (window.innerWidth - anchor.rect.width) / 2), behavior: "smooth" });
        return;
      }
      resolveElement(anchor)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
  };
}
