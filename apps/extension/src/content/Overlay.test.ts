import { describe, expect, test } from "bun:test";

import { shouldPreserveComposerDraft } from "./Overlay";

describe("Composer outside interaction", () => {
  test("preserves an open composer after the user has written content", () => {
    expect(shouldPreserveComposerDraft(true, true)).toBe(true);
  });

  test("allows an empty composer or selection draft to close", () => {
    expect(shouldPreserveComposerDraft(true, false)).toBe(false);
    expect(shouldPreserveComposerDraft(false, true)).toBe(false);
  });
});
