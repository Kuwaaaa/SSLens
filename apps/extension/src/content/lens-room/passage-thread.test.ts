import { describe, expect, test } from "bun:test";
import type { Lens } from "@lumen/schema";
import { differsFromShared, passageEntries, relativeLensTime, sharedPassage, toggleExpandedEntry } from "./passage-thread";
import { activeStackForLens, lensesForActiveStack } from "./active-stack";

const text = "A forest beneath the water holds a city of its own.";
const container = {} as Node;
class TestRange {
  startContainer = container;
  endContainer = container;
  constructor(public startOffset: number, public endOffset: number) {}
  compareBoundaryPoints(how: number, other: TestRange) {
    const left = how === 1 || how === 2 ? this.endOffset : this.startOffset;
    const right = how === 2 || how === 3 ? other.endOffset : other.startOffset;
    return left - right;
  }
  cloneRange() { return new TestRange(this.startOffset, this.endOffset); }
  collapse(toStart: boolean) { if (toStart) this.endOffset = this.startOffset; else this.startOffset = this.endOffset; }
  setEnd(_container: Node, offset: number) { this.endOffset = offset; }
  toString() { return text.slice(this.startOffset, this.endOffset); }
}
function range(start: number, end: number) { return new TestRange(start, end) as unknown as Range; }
function lens(id: string, quote: string, createdAt = 1) { return { id, anchor: { quote: { exact: quote } }, body: id, createdAt } as Lens; }

describe("Passage thread model", () => {
  test("prefers the exact range shared by a strict majority, not a shorter sub-anchor", () => {
    const lenses = [lens("sub", "beneath"), lens("one", text), lens("two", text)];
    const ranges = new Map([["sub", range(9, 16)], ["one", range(0, text.length)], ["two", range(0, text.length)]]);
    const shared = sharedPassage(lenses, (id) => ranges.get(id) ?? null);
    expect(shared.quote).toBe(text);
    expect(differsFromShared(lenses[0], shared, ranges.get("sub")!)).toBe(true);
    expect(differsFromShared(lenses[1], shared, ranges.get("one")!)).toBe(false);
    expect(ranges.get("one")!.toString()).toBe(text);
  });

  test("uses the common intersection when different anchors overlap", () => {
    const shared = sharedPassage([lens("first", ""), lens("second", "")], (id) => id === "first" ? range(0, 20) : range(9, 30));
    expect(shared.quote).toBe(text.slice(9, 20));
    expect(differsFromShared(lens("first", ""), shared, range(0, 20))).toBe(true);
  });

  test("uses the union when no range is common to all entries", () => {
    const shared = sharedPassage([lens("one", ""), lens("two", ""), lens("three", "")], (id) => ({ one: range(0, 15), two: range(9, 30), three: range(20, 40) })[id as "one"]);
    expect(shared.quote).toBe(text.slice(0, 40));
    expect(shared.range!.toString()).toBe(text.slice(0, 40));
  });

  test("orphan/missing ranges use the modal quote with a stable first-entry tie break", () => {
    const lenses = [lens("sub", "beneath"), lens("one", text), lens("two", text)];
    const shared = sharedPassage(lenses, () => null);
    expect(shared).toEqual({ quote: text, range: null });
    expect(differsFromShared(lenses[0], shared, null)).toBe(true);
    expect(differsFromShared(lens("spaces", "  " + text + "\n"), shared, null)).toBe(false);
    expect(sharedPassage(lenses.slice(0, 2), () => null).quote).toBe("beneath");
    expect(sharedPassage([], () => null).quote).toBe("");
  });

  test("equal quote text at another location still differs from the shared passage", () => {
    expect(differsFromShared(lens("other", "same"), { quote: "same", range: range(0, 4) }, range(5, 9))).toBe(true);
  });

  test("preserves root-first, shortest-range then creation-time cluster ordering", () => {
    const lenses = [lens("root", text, 4), lens("long", text, 1), lens("new-short", "", 3), lens("old-short", "", 2), lens("reference", "", 0)];
    const ranges = new Map([["root", range(0, text.length)], ["long", range(0, 40)], ["new-short", range(9, 16)], ["old-short", range(9, 16)], ["reference", range(60, 70)]]);
    const originalRange = Object.getOwnPropertyDescriptor(globalThis, "Range");
    try {
      Object.defineProperty(globalThis, "Range", { configurable: true, value: { START_TO_START: 0, START_TO_END: 1, END_TO_END: 2, END_TO_START: 3 } });
      const stack = activeStackForLens("root", lenses, lenses, (id) => ranges.get(id) ?? null);
      const ordered = lensesForActiveStack(stack, lenses);
      expect(passageEntries(ordered, 4).map((item) => item.id)).toEqual(["root", "old-short", "new-short", "long"]);
      expect(lenses[1].id).toBe("long");
    } finally {
      if (originalRange) Object.defineProperty(globalThis, "Range", originalRange);
      else Reflect.deleteProperty(globalThis, "Range");
    }
  });

  test("expansion selects only one entry, replaces the selection and toggles it closed", () => {
    let expanded: string | null = null;
    expanded = toggleExpandedEntry(expanded, "one");
    expect(expanded).toBe("one");
    expanded = toggleExpandedEntry(expanded, "two");
    expect(expanded).toBe("two");
    expect(toggleExpandedEntry(expanded, "two")).toBeNull();
  });

  test("formats quiet relative times without future negative ages", () => {
    expect(relativeLensTime(1000, 1000)).toBe("just now");
    expect(relativeLensTime(0, 120000)).toBe("2m ago");
    expect(relativeLensTime(0, 7200000)).toBe("2h ago");
    expect(relativeLensTime(0, 172800000)).toBe("2d ago");
    expect(relativeLensTime(2000, 1000)).toBe("just now");
    expect(relativeLensTime(Number.NaN, 1000)).toBe("just now");
    expect(relativeLensTime(Number.POSITIVE_INFINITY, 1000)).toBe("just now");
  });
});
