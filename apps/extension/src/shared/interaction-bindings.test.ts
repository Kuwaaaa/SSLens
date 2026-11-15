import { describe, expect, test } from "bun:test";
import { INTERACTION_MODIFIERS, matchesInteraction, normalizeInteractionBindings } from "./interaction-bindings";
import { getInteractionBindings, KEY_INTERACTION_BINDINGS, setInteractionBindings } from "./storage";

describe("page interaction bindings", () => {
  test("uses plain left click for missing or corrupt preferences", () => {
    for (const value of [undefined, null, false, {}, { pageInteraction: null }, { pageInteraction: { modifiers: "ctrl" } }, { pageInteraction: { modifiers: ["unknown"] } }]) {
      expect(normalizeInteractionBindings(value)).toEqual({ pageInteraction: { modifiers: [] }, regionSelection: { modifiers: ["alt"] } });
    }
  });
  test("canonicalizes modifier order and duplicates", () => {
    expect(normalizeInteractionBindings({ pageInteraction: { modifiers: ["meta", "ctrl", "ctrl"] } })).toEqual({ pageInteraction: { modifiers: ["ctrl", "meta"] }, regionSelection: { modifiers: ["alt"] } });
  });
  test("matches all sixteen combinations exactly and rejects other mouse buttons", () => {
    for (let bindingMask = 0; bindingMask < 16; bindingMask++) {
      const binding = { modifiers: INTERACTION_MODIFIERS.filter((_, index) => bindingMask & (1 << index)) };
      for (let eventMask = 0; eventMask < 16; eventMask++) {
        const event = { button: 0, ctrlKey: !!(eventMask & 1), altKey: !!(eventMask & 2), shiftKey: !!(eventMask & 4), metaKey: !!(eventMask & 8) };
        expect(matchesInteraction(binding, event)).toBe(bindingMask === eventMask);
        expect(matchesInteraction(binding, { ...event, button: 1 })).toBe(false);
        expect(matchesInteraction(binding, { ...event, button: 2 })).toBe(false);
      }
    }
  });
  test("round trips local preferences and defaults after removal", async () => {
    const original = globalThis.chrome;
    const values: Record<string, unknown> = {};
    globalThis.chrome = { storage: { local: {
      get: async (key: string) => ({ [key]: values[key] }),
      set: async (next: Record<string, unknown>) => { Object.assign(values, next); },
    } } } as unknown as typeof chrome;
    try {
      expect((await getInteractionBindings()).pageInteraction.modifiers).toEqual([]);
      await setInteractionBindings({ pageInteraction: { modifiers: ["ctrl", "shift"] }, regionSelection: { modifiers: ["meta"] } });
      expect((await getInteractionBindings()).pageInteraction.modifiers).toEqual(["ctrl", "shift"]);
      expect((await getInteractionBindings()).regionSelection.modifiers).toEqual(["meta"]);
      delete values[KEY_INTERACTION_BINDINGS];
      expect((await getInteractionBindings()).pageInteraction.modifiers).toEqual([]);
      expect((await getInteractionBindings()).regionSelection.modifiers).toEqual(["alt"]);
    } finally { globalThis.chrome = original; }
  });
});
