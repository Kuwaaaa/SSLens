import { describe, expect, test } from "bun:test";

import { composerSubmitPayload, friendlyComposerError } from "./Composer";

describe("Composer errors", () => {
  test("turns authentication failures into an actionable message", () => {
    expect(friendlyComposerError(new Error("401 Unauthorized"))).toBe(
      "Your session expired. Sign in again, then retry.",
    );
  });

  test("keeps the draft in the generic failure message", () => {
    expect(friendlyComposerError(new Error("unexpected response"))).toBe(
      "Could not publish this Lens. Your draft is still here.",
    );
  });

  test("preserves the anonymous flag in the publish payload", () => {
    expect(composerSubmitPayload("  hello  ", true)).toEqual({ type: "quick", body: "hello", tags: [], anonymous: true });
    expect(composerSubmitPayload("hello", false).anonymous).toBe(false);
  });
});
