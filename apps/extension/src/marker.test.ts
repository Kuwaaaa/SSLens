import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import { MARKER_SKINS, prepareSkinRanges, prepareSkinRects, prepareSkinRectGroups } from "./marker-skins";

import {
  applyHighlight,
  clearAllHighlights,
  getRangeForLens,
  refreshMarkerDecorations,
  setMarkerLetteringEnabled,
  setMarkerBrushSettings,
  setMarkerStyle,
  setMarkerTheme,
} from "./marker";

class SvgElement {
  children: SvgElement[] = [];
  attributes = new Map<string, string>();
  dataset = {};
  style = {};
  textContent = "";

  constructor(readonly tagName: string) {}
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  appendChild(child: SvgElement): void { this.children.push(child); }
  replaceChildren(): void { this.children = []; }
}

function rect(left: number, top: number, width = 140, height = 20): DOMRect {
  return { left, top, right: left + width, bottom: top + height, width, height } as DOMRect;
}

function range(...rects: DOMRect[]): Range {
  return { startContainer: { nodeType: 3, parentElement: null }, getClientRects: () => rects } as unknown as Range;
}


class CharacterRange {
  startNode: Text | null = null;
  endNode: Text | null = null;
  startOffset = 0;
  endOffset = 0;

  setStart(node: Text, offset: number): void {
    this.startNode = node;
    this.startOffset = offset;
  }

  setEnd(node: Text, offset: number): void {
    this.endNode = node;
    this.endOffset = offset;
  }

  get startContainer(): Text { return this.startNode!; }
  get endContainer(): Text { return this.endNode!; }
  get commonAncestorContainer(): Text { return this.startNode!; }
  intersectsNode(node: Node): boolean { return node === this.startNode; }
  cloneRange(): Range {
    const clone = new CharacterRange();
    clone.setStart(this.startNode!, this.startOffset);
    clone.setEnd(this.endNode!, this.endOffset);
    return clone as unknown as Range;
  }
  collapse(toStart: boolean): void {
    if (toStart) this.setEnd(this.startNode!, this.startOffset);
    else this.setStart(this.endNode!, this.endOffset);
  }
  compareBoundaryPoints(how: number, other: Range): number {
    if (this.startNode !== other.startContainer) throw new Error("Test ranges must share a text node");
    return how === 2 ? this.endOffset - other.endOffset : this.startOffset - other.startOffset;
  }

  getClientRects(): DOMRect[] {
    if (!this.startNode || !this.endNode || this.startNode !== this.endNode) return [];
    const length = Math.max(0, this.endOffset - this.startOffset);
    if (!length) return [];
    return [rect(10 + this.startOffset * 10, 20, length * 10, 20)];
  }
}

function textRange(text: string): Range {
  const parent = {
    getBoundingClientRect: () => rect(10, 20, text.length * 10, 20),
  };
  const node = {
    nodeType: 3,
    data: text,
    parentElement: parent,
    childNodes: [],
  } as unknown as Text;
  const result = new CharacterRange();
  result.setStart(node, 0);
  result.setEnd(node, text.length);
  return result as unknown as Range;
}

describe("marker decoration deduplication", () => {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  let overlay: SvgElement;
  const markerStyle = { id: "lumen-marker-style", textContent: "" };

  beforeAll(() => {
    const mocks = {
      Highlight: class extends Set<Range> {},
      CSS: { highlights: new Map() },
      window: { innerWidth: 1024, innerHeight: 768 },
      getComputedStyle: () => ({ fontSize: "16px", lineHeight: "normal", fontFamily: "Arial", fontWeight: "500", direction: "ltr" }),
      document: {
        createElement: (tag: string) => tag === "style" ? markerStyle : new SvgElement(tag),
        createElementNS: (_namespace: string, tag: string) => new SvgElement(tag),
        getElementById: (id: string) => id === markerStyle.id ? markerStyle : null,
        documentElement: { appendChild: (element: SvgElement) => { overlay = element; } },
        createRange: () => new CharacterRange(),
      },
    };
    for (const [name, value] of Object.entries(mocks)) {
      originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
      Object.defineProperty(globalThis, name, { configurable: true, value });
    }
  });

  beforeEach(() => {
    clearAllHighlights();
    setMarkerBrushSettings(null);
    setMarkerLetteringEnabled(false);
    markerStyle.textContent = "";
  });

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
    const paths = overlay.children.filter((child) => child.tagName === "path");
    expect(paths).toHaveLength(3);
    expect(paths.every((path) => path.attributes.get("d")?.startsWith("M "))).toBe(true);
    expect(overlay.children.some((child) => child.tagName === "polygon")).toBe(false);
  });

  test("deduplicates shared lines of multiline anchors but keeps distinct lines", () => {
    applyHighlight("first", range(rect(10, 20), rect(10, 50)));
    applyHighlight("second", range(rect(10, 50), rect(10, 80)));
    refreshMarkerDecorations();
    expect(overlay.children.filter((child) => child.tagName === "path")).toHaveLength(9);
  });

  test("merges partially overlapping decoration coverage and resets it on redraw", () => {
    applyHighlight("first", range(rect(10, 20)));
    applyHighlight("second", range(rect(50, 20)));
    refreshMarkerDecorations();
    expect(overlay.children.filter((child) => child.tagName === "path")).toHaveLength(3);
    const count = overlay.children.length;
    refreshMarkerDecorations();
    expect(overlay.children).toHaveLength(count);
  });


  test("renders replacement lettering when a Range exposes measurable text nodes", () => {
    applyHighlight("first", textRange("Hello"));
    setMarkerLetteringEnabled(true);
    refreshMarkerDecorations();

    const lettering = overlay.children.filter((child) => child.tagName === "text");
    expect(lettering).toHaveLength(1);
    expect(lettering[0]?.textContent).toBe("Hello");
    expect(lettering[0]?.attributes.get("textLength")).toBe("50.0");
    expect(lettering[0]?.attributes.get("opacity")).toBe("1");
    expect(lettering[0]?.attributes.has("stroke-width")).toBe(true);
    expect(overlay.children.filter((child) => child.tagName === "path")).toHaveLength(0);
    expect(markerStyle.textContent).toContain("color: transparent");
  });

  test("merges intersecting replacement text without changing Lens ranges", () => {
    const full = textRange("Hello world!");
    const first = full.cloneRange();
    first.setEnd(full.endContainer, 8);
    const second = full.cloneRange();
    second.setStart(full.startContainer, 4);
    applyHighlight("first", first);
    applyHighlight("second", second);
    setMarkerLetteringEnabled(true);
    refreshMarkerDecorations();
    const lettering = overlay.children.filter(child => child.tagName === "text");
    expect(lettering).toHaveLength(1);
    expect(lettering[0]?.textContent).toBe("Hello world!");
    expect(first.endOffset).toBe(8);
    expect(second.startOffset).toBe(4);
    expect(getRangeForLens("first")).toBe(first);
    expect(getRangeForLens("second")).toBe(second);
  });

  test("text redraw can be turned off and back on without changing Lens ranges", () => {
    const original = textRange("Hello");
    applyHighlight("first", original);
    setMarkerLetteringEnabled(true);
    setMarkerBrushSettings({ redrawText: false });
    expect(overlay.children.some(child => child.tagName === "text")).toBe(false);
    expect(overlay.children.filter(child => child.tagName === "path")).toHaveLength(3);
    expect(markerStyle.textContent).toContain("color: inherit");
    setMarkerTheme("linusbio");
    expect(markerStyle.textContent).toContain("color: inherit");
    setMarkerBrushSettings({ redrawText: true });
    expect(overlay.children.find(child => child.tagName === "text")?.textContent).toBe("Hello");
    expect(markerStyle.textContent).toContain("color: transparent");
    expect(getRangeForLens("first")).toBe(original);
  });

  test("Ink also respects the text redraw switch and Fork cannot replace text", () => {
    applyHighlight("first", textRange("Hello"));
    setMarkerLetteringEnabled(true);
    setMarkerBrushSettings({ variant: "ink", redrawText: false });
    expect(overlay.children.filter(child => child.tagName === "path")).toHaveLength(3);
    expect(markerStyle.textContent).toContain("color: inherit");
    setMarkerBrushSettings({ variant: "fork", redrawText: true });
    expect(markerStyle.textContent).toContain("color: inherit");
  });

  test("Fork merges repeated coverage and never replaces host text", () => {
    setMarkerBrushSettings({ variant: "fork" });
    setMarkerLetteringEnabled(true);
    applyHighlight("first", range(rect(10, 20)));
    refreshMarkerDecorations();
    const snapshot = () => JSON.stringify(overlay.children).replace(/lmv-clip-\d+/g, "lmv-clip");
    const baseline = snapshot();
    applyHighlight("second", range(rect(10, 20)));
    refreshMarkerDecorations();
    expect(snapshot()).toBe(baseline);
    expect(markerStyle.textContent).toContain("color: inherit");
  });

  test("only replacement skins may replace text", () => {
    expect(MARKER_SKINS.underline.replacesText).toBe(false);
    expect(MARKER_SKINS.fork.replacesText).toBe(false);
    expect(MARKER_SKINS.lettering.replacesText).toBe(true);
    expect(MARKER_SKINS.ink.replacesText).toBe(true);
  });

  test("a skin may explicitly keep overlapping strokes", () => {
    const skin = { replacesText: false, overlap: "stack" } as const;
    const full = textRange("Hello");
    expect(prepareSkinRanges(skin, [full, full])).toEqual([full, full]);
    const area = rect(10, 20);
    expect(prepareSkinRects(skin, [area, area])).toEqual([area, area]);
  });

  test("Fork keeps multi-line groups and merges intersecting paragraphs", () => {
    const first = [rect(10, 20), rect(10, 50)];
    const second = [rect(50, 50), rect(10, 80)];
    const disjoint = [rect(300, 20)];
    const groups = prepareSkinRectGroups(MARKER_SKINS.fork, [first, second, disjoint]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(3);
    expect(groups[0]?.[1]?.width).toBe(180);
    expect(groups[1]).toEqual(disjoint);
    expect(prepareSkinRects(MARKER_SKINS.underline, [rect(10, 20), rect(300, 20)])).toHaveLength(2);
  });

  test("keeps adjacent replacement ranges separate and merges nested ranges", () => {
    const full = textRange("Hello world!");
    const first = full.cloneRange();
    first.setEnd(full.endContainer, 5);
    const second = full.cloneRange();
    second.setStart(full.startContainer, 5);
    expect(prepareSkinRanges(MARKER_SKINS.lettering, [second, first])).toHaveLength(2);
    const nested = full.cloneRange();
    nested.setStart(full.startContainer, 2);
    nested.setEnd(full.endContainer, 4);
    const merged = prepareSkinRanges(MARKER_SKINS.lettering, [nested, full, full]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.startOffset).toBe(0);
    expect(merged[0]?.endOffset).toBe(12);
  });

  test("uses the underline fallback when replacement lettering cannot measure a Range", () => {
    applyHighlight("first", range(rect(10, 20)));
    setMarkerLetteringEnabled(true);
    refreshMarkerDecorations();

    expect(overlay.children.some((child) => child.tagName === "text")).toBe(false);
    expect(overlay.children.filter((child) => child.tagName === "path")).toHaveLength(3);
    expect(markerStyle.textContent).toContain("color: inherit");
  });

  test("keeps the Lens text marker background transparent", () => {
    setMarkerTheme("brush");

    expect(markerStyle.textContent).toContain("background: transparent;");
  });

  test("uses the selected skin color when Brush is applied as a component override", () => {
    setMarkerTheme("linusbio");
    setMarkerStyle("brush");
    applyHighlight("brush-override", textRange("Hello"));
    refreshMarkerDecorations();

    expect(overlay.children.some(child => child.tagName === "text")).toBe(true);
    expect(overlay.children.find(child => child.tagName === "text")?.attributes.get("fill")).toBe("#317ea6");
  });

});
