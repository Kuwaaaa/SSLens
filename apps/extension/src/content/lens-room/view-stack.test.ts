import { describe, expect, test } from "bun:test";
import { createViewStack, hiddenCrumbs, reduceViewStack, stackCrumbs, truncateCrumbLabel } from "./view-stack";

describe("Lens card view stack", () => {
  test("pushes lens views and restores scroll positions when popping", () => {
    let stack = createViewStack("Passage quote");
    stack = reduceViewStack(stack, { type: "scroll", index: 0, scrollTop: 180 });
    stack = reduceViewStack(stack, { type: "push-lens", lensId: "one", label: "First note" });
    stack = reduceViewStack(stack, { type: "scroll", index: 1, scrollTop: 42 });
    stack = reduceViewStack(stack, { type: "pop" });
    expect(stack.views).toHaveLength(1);
    expect(stack.views[0].scrollTop).toBe(180);
  });

  test("pushing an existing lens pops to that level instead of duplicating it", () => {
    let stack = createViewStack("Thread");
    stack = reduceViewStack(stack, { type: "push-lens", lensId: "one", label: "One" });
    stack = reduceViewStack(stack, { type: "push-lens", lensId: "two", label: "Two" });
    stack = reduceViewStack(stack, { type: "push-lens", lensId: "one", label: "One" });
    expect(stack.views.map((view) => view.id)).toEqual(["thread", "lens:one"]);
  });

  test("pops to a breadcrumb and close discards the stack", () => {
    let stack = createViewStack("Thread");
    for (const id of ["one", "two", "three", "four"]) stack = reduceViewStack(stack, { type: "push-lens", lensId: id, label: id });
    expect(stackCrumbs(stack)).toEqual([
      { index: 0, label: "Thread", collapsed: false },
      { index: -1, label: "\u2026", collapsed: true },
      { index: 4, label: "four", collapsed: false },
    ]);
    expect(hiddenCrumbs(stack)).toEqual([
      { index: 1, label: "one" },
      { index: 2, label: "two" },
      { index: 3, label: "three" },
    ]);
    stack = reduceViewStack(stack, { type: "pop-to", index: 2 });
    expect(stack.views).toHaveLength(3);
    stack = reduceViewStack(stack, { type: "pop-to", index: 0 });
    expect(stack.views.map((view) => view.id)).toEqual(["thread"]);
    expect(reduceViewStack(stack, { type: "close" }).views).toEqual([]);
  });

  test("truncates crumbs at a word boundary with one ellipsis", () => {
    expect(truncateCrumbLabel("A longer referenced Lens label with context", 24)).toBe("A longer referenced…");
    expect(truncateCrumbLabel("Short label", 24)).toBe("Short label");
  });
});
