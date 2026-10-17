import { describe, expect, test } from "bun:test";
import type { Lens } from "@lumen/schema";
import { mergeReferenceLenses, ReferenceLookup } from "./references";
const lens = (id: string, body = id) => ({ id, body } as Lens);
describe("shared reference lookup", () => {
  test("manual and prefetched lookups share one request", async () => {
    let calls = 0;
    const lookup = new ReferenceLookup(async id => { calls++; return lens(id); });
    const [prefetched, manual] = await Promise.all([lookup.lookup("a"), lookup.resolve("a")]);
    expect(calls).toBe(1); expect(manual).toBe(prefetched); expect(lookup.snapshot().external).toHaveLength(1);
  });
  test("different room/token generations cannot affect each other's requests or candidates", async () => {
    let finish!: (lens: Lens) => void;
    const old = new ReferenceLookup(() => new Promise(resolve => { finish = resolve; }));
    const current = new ReferenceLookup(async id => lens(id, "new"));
    const pending = old.lookup("a"); await Promise.resolve();
    await current.lookup("a"); finish(lens("a", "stale")); await pending;
    expect(current.snapshot().external[0].body).toBe("new");
  });
  test("404/403/null are unavailable, but 429/network can retry", async () => {
    for (const failure of [new Error("404"), new Error("403 Forbidden"), null]) {
      const lookup = new ReferenceLookup(async () => { if (failure) throw failure; return null; });
      expect(await lookup.resolve("a")).toBeNull(); expect(lookup.snapshot().unavailable.has("a")).toBe(true);
    }
    for (const message of ["429", "network offline"]) {
      let calls = 0;
      const lookup = new ReferenceLookup(async id => { if (++calls === 1) throw new Error(message); return lens(id); });
      expect(await lookup.resolve("a")).toBeNull(); expect(lookup.snapshot().unavailable.has("a")).toBe(false);
      expect((await lookup.resolve("a"))?.id).toBe("a"); expect(lookup.snapshot().status).toBeNull();
    }
  });
  test("current room version always wins and candidates are unique", () => {
    expect(mergeReferenceLenses([lens("a", "current")], [lens("a", "stale"), lens("b")])).toEqual([lens("a", "current"), lens("b")]);
  });
});
