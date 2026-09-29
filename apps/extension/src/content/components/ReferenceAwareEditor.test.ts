import { describe, expect, test } from "bun:test";

import { selectionAfterInput, tokenizeComposerBody } from "./ReferenceAwareEditor";

describe("ReferenceAwareEditor tokenization", () => {
  test("keeps the raw Lens reference while exposing its id", () => {
    expect(tokenizeComposerBody("before [[lens:abc123]] after")).toEqual([
      { kind: "text", value: "before ", raw: "before " },
      { kind: "lens", value: "abc123", raw: "[[lens:abc123]]", label: undefined },
      { kind: "text", value: " after", raw: " after" },
    ]);
  });

  test("preserves a custom reference label", () => {
    expect(tokenizeComposerBody("[[lens:abc123|Useful context]]")).toEqual([
      { kind: "lens", value: "abc123", raw: "[[lens:abc123|Useful context]]", label: "Useful context" },
    ]);
  });

  test("advances the caret after text input", () => {
    expect(selectionAfterInput({ selection: [0, 0], inputType: "insertText", data: "a" }, [0, 0], 1)).toEqual([1, 1]);
    expect(selectionAfterInput({ selection: [2, 2], inputType: "insertText", data: "b" }, [0, 0], 3)).toEqual([3, 3]);
    expect(selectionAfterInput({ selection: [2, 5], inputType: "deleteContentBackward", data: "" }, [0, 0], 4)).toEqual([2, 2]);
  });
});
