import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import { applyHighlight, clearAllHighlights, getRangeForLens, refreshMarkerDecorations } from "./marker";

class SvgElement {
  children: SvgElement[] = [];
  attributes = new Map<string, string>();
  dataset = {};
  style = {};

  constructor(readonly tagName: string) {}
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  appendChild(child: SvgElement): void { this.children.push(child); }
  replaceChildren(): void { this.children = []; }
}

function rect(left: number, top: number, width = 140, height = 20): DOMRect {
  return { left, top, right: left + width, bottom: top + height, width, height } as DOMRect;
}

function range(...rects: DOMRect[]): Range {
  return { getClientRects: () => rects } as unknown as Range;
}

describe("marker decoration deduplication", () => {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  let overlay: SvgElement;

  beforeAll(() => {
    const mocks = {
      Highlight: class extends Set<Range> {},
      CSS: { highlights: new Map() },
      window: { innerWidth: 1024, innerHeight: 768 },
      document: {
        createElementNS: (_namespace: string, tag: string) => new SvgElement(tag),
        documentElement: { appendChild: (element: SvgElement) => { overlay = element; } },
      },
    };
    for (const [name, value] of Object.entries(mocks)) {
      originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, { configurable: true, value });
    }
  });

  beforeEach(() => clearAllHighlights());

  afterAll(() => {
    clearAllHighlights();
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  test("draws identical areas once while preserving independent Lens ranges", () => {
    const first = range(rect(10, 20));
    const second = range(rect(10, 20));
    applyHighlight("first", first);
    refreshMarkerDecorations();
    const baseline = overlay.children.map((child) => [child.tagName, [...child.attributes]]);

    applyHighlight("second", second);
    refreshMarkerDecorations();
    expect(overlay.children.map((child) => [child.tagName, [...child.attributes]])).toEqual(baseline);
    expect(getRangeForLens("first")).toBe(first);
    expect(getRangeForLens("second")).toBe(second);
    const lines = overlay.children.filter((child) => child.tagName === "line");
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.attributes.get("x1") === line.attributes.get("x2"))).toBe(true);
    expect(overlay.children.some((child) => child.tagName === "polygon")).toBe(true);
  });

  test("deduplicates shared lines of multiline anchors but keeps distinct lines", () => {
    applyHighlight("first", range(rect(10, 20), rect(10, 50)));
    applyHighlight("second", range(rect(10, 50), rect(10, 80)));
    refreshMarkerDecorations();
    expect(overlay.children.filter((child) => child.tagName === "line")).toHaveLength(6);
  });

  test("keeps partially overlapping areas and resets deduplication on redraw", () => {
    applyHighlight("first", range(rect(10, 20)));
    applyHighlight("second", range(rect(50, 20)));
    refreshMarkerDecorations();
    expect(overlay.children.filter((child) => child.tagName === "line")).toHaveLength(4);
    const count = overlay.children.length;
    refreshMarkerDecorations();
    expect(overlay.children).toHaveLength(count);
  });
});
