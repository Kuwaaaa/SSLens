import { describe, expect, test } from "bun:test";
import { createInitialComposerState, updateComposerState, hasComposerContent, friendlyComposerError, NotSignedInError } from "./model";
import { insertMarkdown, insertReference } from "./editing";
import { publishSelection, type AuthoringSurface } from "./surface";
describe("shared authoring model and command", () => {
  test("unsigned publish has distinct copy and does not reject an existing identity", async () => {
    const error = new NotSignedInError();
    expect(friendlyComposerError(error)).toBe("Sign in from the extension popup to publish. Your draft is kept.");
    expect(friendlyComposerError(new Error("createLens 401: Unauthorized"))).toContain("session expired");
    let rejected = 0;
    const surface: AuthoringSurface<number, number> = { draftScope: "pdf:test", getTarget: value => value, overlaps: () => false };
    await expect(publishSelection(surface, 1, "draft", async () => { throw error; }, () => { rejected++; })).rejects.toBe(error);
    expect(rejected).toBe(0);
  });
  test("editing and UI transitions keep independent state", () => {
    const empty = createInitialComposerState();
    let next = updateComposerState(empty, "body", "hello");
    next = updateComposerState(next, "anonymous", true);
    next = updateComposerState(next, "previewOpen", value => !value);
    next = updateComposerState(next, "lensPanelMode", "reference");
    expect(empty.body).toBe(""); expect(next).toMatchObject({ body: "hello", anonymous: true, previewOpen: true, lensPanelMode: "reference" });
    expect(hasComposerContent(next)).toBe(true); expect(hasComposerContent({ body: " ", anonymous: true })).toBe(false);
  });
  test("formatting preserves selected text and insertion restores the source caret", () => {
    expect(insertMarkdown("hello world", [6, 11], "**", "**", "bold")).toEqual({ value: "hello **world**", selection: [8, 13] });
    expect(insertMarkdown("", [0, 0], "[", "](https://)", "link").selection).toEqual([1, 5]);
    expect(insertReference("hello [[a", [9, 9], "one")).toEqual({ value: "hello [[lens:one]]", selection: [18, 18] });
  });
  test("target is serialized synchronously on publish and the host type is open", async () => {
    const calls: string[] = [];
    const surface: AuthoringSurface<{ custom: number }, { position: number }> = { draftScope: "future", getTarget: value => { calls.push("target"); return { position: value.custom }; }, overlaps: () => false };
    const result = publishSelection(surface, { custom: 3 }, "body", async (input, target) => { calls.push(input); return target.position; });
    expect(calls).toEqual(["target", "body"]); expect(await result).toBe(3);
  });
  test("auth rejection is handled once while the publish error remains retryable", async () => {
    let rejected = 0;
    const surface: AuthoringSurface<number, number> = { draftScope: "test", getTarget: value => value, overlaps: () => false };
    await expect(publishSelection(surface, 1, "draft", async () => { throw new Error("createLens 401"); }, () => { rejected++; })).rejects.toThrow("401");
    expect(rejected).toBe(1);
  });
});
