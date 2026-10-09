import { describe, expect, test } from "bun:test";
import { emptyKeptStore, hasItem, keepItem, parseKeptStore, removeItem, type KeptItem } from "./kept-store";

const item = (lensId: string, keptAt: number): KeptItem => ({ lensId, label: lensId, pageTitle: "Page", url: "https://example.com", roomId: "room", keptAt });

describe("kept shelf store", () => {
  test("keeps idempotently, removes, and orders newest first", () => {
    let store = emptyKeptStore();
    store = keepItem(store, item("old", 1));
    store = keepItem(store, item("new", 2));
    store = keepItem(store, item("old", 3));
    expect(store.items.map((entry) => entry.lensId)).toEqual(["old", "new"]);
    expect(hasItem(store, "old")).toBe(true);
    expect(removeItem(store, "old").items.map((entry) => entry.lensId)).toEqual(["new"]);
  });

  test("caps at 500 items and rejects old versions or malformed rows", () => {
    const items = Array.from({ length: 505 }, (_, index) => item(String(index), index));
    const parsed = parseKeptStore({ v: 1, items });
    expect(parsed.items).toHaveLength(500);
    expect(parsed.items[0]?.lensId).toBe("504");
    expect(parseKeptStore({ v: 2, items })).toEqual(emptyKeptStore());
    expect(parseKeptStore({ v: 1, items: [{ lensId: "bad" }] })).toEqual(emptyKeptStore());
  });
});
