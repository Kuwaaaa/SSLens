import { describe, expect, test } from "bun:test";

import { companionEffectVisible, expireCompanionSends, failCompanionSend, isCompanionChatMessage, isOwnCompanionEvent, mergeCompanionMessages } from "./companion-model";
import type { CompanionChatMessage } from "./types";

describe("companion-model", () => {  test("keeps realistic history, live bursts, and resolved own sends grouped by author", () => {
    const history = [
      { id: "h1", userId: "u1", handle: "reader", body: "one", at: 1, history: true },
      { id: "h2", userId: "u1", handle: "reader", body: "two", at: 2, history: true },
    ];
    const live = [
      { id: "l1", userId: "u1", handle: "reader", body: "three", at: 3 },
      { id: "l2", userId: "u1", handle: "reader", body: "four", at: 4 },
      { id: "l3", userId: "u2", handle: "other", body: "break", at: 5 },
    ];
    const merged = mergeCompanionMessages(history, live);
    expect(merged.map(row => row.userId)).toEqual(["u1", "u1", "u1", "u1", "u2"]);
    const pending = { id: "p", clientId: "p", userId: "me", handle: "you", body: "hello", at: 6, delivery: "pending" as const };
    const confirmed = { id: "c", userId: "me", handle: "you", body: "hello", at: 7 };
    const resolved = mergeCompanionMessages(merged.concat(pending), [confirmed], "me");
    expect(resolved.at(-1)?.id).toBe("c");
    expect(resolved.at(-1)?.delivery).toBeUndefined();
  });
  const pending: CompanionChatMessage = { id: "nonce", clientId: "nonce", userId: "me", handle: "me", body: "keep this", at: 1, delivery: "pending" };
  test("matches the oldest recent identical send when the server drops or replaces clientId", () => {
    const newer = { ...pending, id: "newer", clientId: "newer", at: 100 };
    const echo = { ...pending, id: "server", clientId: undefined, at: 1000, delivery: undefined };
    const merged = mergeCompanionMessages([newer, pending], [echo], "me");
    expect(merged).toHaveLength(2);
    expect(merged.find(row => row.id === "server")?.clientId).toBe("nonce");
    expect(merged.some(row => row.id === "newer")).toBe(true);
    expect(mergeCompanionMessages([pending], [{ ...echo, clientId: "dropped" }], "me")).toHaveLength(1);
    expect(mergeCompanionMessages([pending], [{ ...echo, at: 15002 }], "me")).toHaveLength(2);
    expect(mergeCompanionMessages([pending], [{ ...echo, body: "different" }], "me")).toHaveLength(2);
    expect(mergeCompanionMessages([pending], [{ ...echo, userId: "other" }], "me")).toHaveLength(2);
    expect(mergeCompanionMessages([pending], [newer], "me")).toHaveLength(2);
  });
  test("resolves a send made before identity loads by clientId or the later known identity", () => {
    const local = { ...pending, userId: "" };
    const echo = { ...pending, id: "server", delivery: undefined, at: 1000 };
    expect(mergeCompanionMessages([local], [echo], null)).toEqual([echo]);
    expect(mergeCompanionMessages([local], [{ ...echo, clientId: undefined }], "me")).toEqual([echo]);
    expect(mergeCompanionMessages([local], [{ ...echo, clientId: undefined }], null)).toHaveLength(2);
    const beforeIdentity = mergeCompanionMessages([local], [{ ...echo, clientId: undefined }], null);
    expect(mergeCompanionMessages(beforeIdentity, beforeIdentity.filter(row => !row.delivery), "me")).toEqual([echo]);
  });
  test("preserves the message array until a pending row actually expires", () => {
    const rows = [pending];
    expect(expireCompanionSends(rows, 10001)).toBe(rows);
    const expired = expireCompanionSends(rows, 10002);
    expect(expired[0].delivery).toBe("failed");
    expect(expireCompanionSends(expired, 20000)).toBe(expired);
    const empty: CompanionChatMessage[] = [];
    expect(expireCompanionSends(empty, 20000)).toBe(empty);
  });
  test("keeps failed text and resolves pending or failed sends only with the same user's nonce", () => {
    const failed = failCompanionSend([pending], "nonce");
    expect(failed[0].delivery).toBe("failed");
    expect(failed[0].body).toBe("keep this");
    expect(failCompanionSend([pending], "different")).toEqual([pending]);
    const echo = { ...pending, id: "server", delivery: undefined };
    expect(mergeCompanionMessages([pending], [echo])).toEqual([echo]);
    expect(mergeCompanionMessages(failed, [echo])).toEqual([echo]);
    expect(mergeCompanionMessages([pending], [{ ...echo, userId: "other" }])).toHaveLength(2);
    expect(failCompanionSend([echo])).toEqual([echo]);
    const many = Array.from({ length: 50 }, (_, index) => ({ ...echo, id: String(index), clientId: String(index), at: index + 2 }));
    expect(mergeCompanionMessages(failed, many).find(message => message.id === "nonce")).toEqual(failed[0]);
  });

  test("recognizes self across tabs by identity and always shows own gestures in every reading mode", () => {
    expect(isOwnCompanionEvent("me", "me")).toBe(true);
    expect(isOwnCompanionEvent("other", "me")).toBe(false);
    expect(isOwnCompanionEvent(undefined, null)).toBe(false);
    for (const mode of ["quiet", "full"]) {
      expect(companionEffectVisible("me", "me", mode)).toBe(true);
      expect(companionEffectVisible("other", "me", mode)).toBe(mode === "full");
    }
  });
  test("guards complete chat messages", () => {
    expect(isCompanionChatMessage({ id: "1", userId: "u", handle: "h", body: "hi", at: 1 })).toBe(true);
    expect(isCompanionChatMessage({ id: "1", userId: "u", handle: "h", body: "hi" })).toBe(false);
    expect(isCompanionChatMessage(null)).toBe(false);
  });

  test("dedupes, sorts, and caps chat history", () => {
    const current = [{ id: "a", userId: "u", handle: "h", body: "old", at: 2 }];
    const incoming = [
      { id: "b", userId: "u", handle: "h", body: "new", at: 1 },
      { id: "a", userId: "u", handle: "h", body: "replace", at: 3 },
    ];
    expect(mergeCompanionMessages(current, incoming)).toEqual([
      { id: "b", userId: "u", handle: "h", body: "new", at: 1 },
      { id: "a", userId: "u", handle: "h", body: "replace", at: 3 },
    ]);

    const many = Array.from({ length: 45 }, (_, i) => ({ id: `${i}`, userId: "u", handle: "h", body: "m", at: i }));
    expect(mergeCompanionMessages([], many)).toHaveLength(40);
    expect(mergeCompanionMessages([], many)[0]?.id).toBe("5");
  });
});
