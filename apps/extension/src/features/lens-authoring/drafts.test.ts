import { describe, expect, spyOn, test } from "bun:test";
import { createLens } from "../../shared/api";
import type { CreateLensInput } from "../../shared/api";
import { friendlyComposerError } from "./model";
import { DraftRepository, DraftSession, type DraftStorage } from "./drafts";
import { composerDraftKey } from "./model";
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const values: Record<string, unknown> = {};
  const events: string[] = [];
  const storage: DraftStorage = {
    async get(key) { events.push("get:" + key); return { [key]: values[key] }; },
    async set(next) { events.push("set:" + Object.keys(next)[0]); Object.assign(values, next); },
    async remove(key) { events.push("remove:" + key); delete values[key]; },
  };
  return { values, events, storage, repository: new DraftRepository(storage) };
}
const snapshot = (body: string, anonymous = false) => ({ body, anonymous });

describe("ordered authoring drafts", () => {
  test.each(["fetch", "response body"])("a timed-out %s settles, retains the draft and releases a same-key read", async stage => {
    const f = fixture(), session = new DraftSession("a", f.repository);
    session.edit(snapshot("retry after timeout", true));
    await session.flush();
    let expire!: () => void;
    let signal: AbortSignal | undefined;
    const timer = spyOn(globalThis, "setTimeout").mockImplementationOnce(((callback: () => void, delay?: number) => {
      expect(delay).toBe(30_000);
      expire = callback as () => void;
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    const request = spyOn(globalThis, "fetch").mockImplementationOnce(((_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      const pending = new Promise<Response>((_resolve, reject) => {
        signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
      return stage === "fetch" ? pending : Promise.resolve({ ok: true, json: () => pending } as unknown as Response);
    }) as typeof fetch);
    try {
      const finish = session.trackPublish();
      // Mirror the controller lifecycle, including its failure flush and finally.
      const publishing = (async () => {
        try {
          await createLens({ body: session.snapshot.body } as CreateLensInput, "token");
          await session.complete();
          return null;
        } catch (error) {
          await session.flush();
          return friendlyComposerError(error);
        } finally { finish(); }
      })();
      const reopened = new DraftSession("a", f.repository).restore();
      await Promise.resolve(); // Let a resolved fetch enter its response body read.
      expire();
      expect(await publishing).toContain("timed out");
      expect(signal?.aborted).toBe(true);
      expect(session.terminal).toBe(false);
      expect(f.values.a).toMatchObject(snapshot("retry after timeout", true));
      expect(await reopened).toEqual(snapshot("retry after timeout", true));
      expect(await f.repository.read("a")).toHaveProperty("a");
    } finally { request.mockRestore(); timer.mockRestore(); }
  });
  test("keeps the exact legacy key, full webpage scope, PDF scope and Unicode iteration", () => {
    const legacy = (scope: string, text: string) => {
      let hash = 2166136261;
      // Independent copy of HEAD Composer.tsx's removed draftKey hash.
      for (const character of scope + "|" + text) {
        hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
      }
      return "lumen.composerDraft." + (hash >>> 0).toString(36);
    };
    for (const scope of ["https://example.test/a?q=1#hello", "pdf:document"]) expect(composerDraftKey(scope, "中文🌱é")).toBe(legacy(scope, "中文🌱é"));
    expect(composerDraftKey("https://example.test/a#b", "text")).not.toBe(composerDraftKey("https://example.test/a", "text"));
  });
  test("unmount before debounce flushes the latest body and anonymous flag", async () => {
    const f = fixture(), session = new DraftSession("a", f.repository);
    session.edit(snapshot("last keystroke", true));
    await session.flush();
    expect(f.values.a).toMatchObject(snapshot("last keystroke", true));
    expect(f.events).toEqual(["set:a"]);
  });
  test("an untouched editor cannot overwrite a stored draft before restore", async () => {
    const f = fixture(); f.values.a = { ...snapshot("saved"), at: Date.now() };
    const session = new DraftSession("a", f.repository);
    await session.flush();
    expect(await session.restore()).toEqual(snapshot("saved"));
    expect(f.events).toEqual(["get:a"]);
  });
  test("late restore never overwrites user input", async () => {
    const f = fixture(), gate = deferred<Record<string, unknown>>();
    f.storage.get = () => gate.promise;
    const session = new DraftSession("a", f.repository), restoring = session.restore();
    session.edit(snapshot("typed first"));
    gate.resolve({ a: { ...snapshot("old"), at: Date.now() } });
    expect(await restoring).toBeNull();
    await session.flush();
    expect(f.values.a).toMatchObject(snapshot("typed first"));
  });
  test("TTL and malformed records preserve the empty editor", async () => {
    const f = fixture();
    for (const value of [{ body: "old", at: Date.now() - 31 * 86400000 }, { body: 42, at: Date.now() }, null]) {
      f.values.a = value;
      expect(await new DraftSession("a", f.repository).restore()).toBeNull();
    }
  });
  test("switching selection flushes to the original key", async () => {
    const f = fixture(), old = new DraftSession("a", f.repository), next = new DraftSession("b", f.repository);
    old.edit(snapshot("old")); next.edit(snapshot("next"));
    await Promise.all([old.flush(), next.flush()]);
    expect(f.values.a).toMatchObject(snapshot("old")); expect(f.values.b).toMatchObject(snapshot("next"));
  });
  test("fast same-key reopen waits for an in-flight flush", async () => {
    const f = fixture(), gate = deferred<void>(), original = f.storage.set;
    f.storage.set = async next => { await gate.promise; await original(next); };
    const old = new DraftSession("a", f.repository); old.edit(snapshot("latest"));
    const saving = old.flush();
    const reopened = new DraftSession("a", f.repository), restoring = reopened.restore();
    gate.resolve(); await saving;
    expect(await restoring).toEqual(snapshot("latest"));
    expect(f.events).toEqual(["set:a", "get:a"]);
  });
  test("a save failure leaves the editing session retryable (Cancel contract)", async () => {
    const f = fixture(), original = f.storage.set;
    f.storage.set = async () => { throw new Error("storage full"); };
    const session = new DraftSession("a", f.repository); session.edit(snapshot("keep me"));
    await expect(session.flush()).rejects.toThrow("storage full");
    expect(session.terminal).toBe(false); expect(session.snapshot.body).toBe("keep me");
    f.storage.set = original; await session.flush();
    expect(f.values.a).toMatchObject(snapshot("keep me"));
  });
  test("publish/Discard clears after previous writes, and terminal cleanup cannot resurrect", async () => {
    const f = fixture(), gate = deferred<void>(), original = f.storage.set;
    f.storage.set = async next => { await gate.promise; await original(next); };
    const session = new DraftSession("a", f.repository); session.edit(snapshot("published"));
    const saving = session.flush(), clearing = session.clear();
    session.edit(snapshot("late edit")); await session.flush(); gate.resolve(); await saving; await clearing;
    expect(f.events).toEqual(["set:a", "remove:a"]); expect(f.values.a).toBeUndefined();
  });
  test("unmount during publishing preserves until success then removes", async () => {
    const f = fixture(), session = new DraftSession("a", f.repository);
    session.edit(snapshot("in flight")); await session.flush();
    expect(f.values.a).toMatchObject(snapshot("in flight"));
    await session.clear(); await session.flush(); expect(f.values.a).toBeUndefined();
  });
  test("a failed publish after unmount keeps the draft", async () => {
    const f = fixture(), session = new DraftSession("a", f.repository);
    session.edit(snapshot("retry later")); await session.flush(); await session.flush();
    expect(await new DraftSession("a", f.repository).restore()).toEqual(snapshot("retry later"));
  });
  test("failed removal stays terminal so a successful Lens is not republished or saved", async () => {
    const f = fixture(); f.storage.remove = async () => { throw new Error("remove failed"); };
    const session = new DraftSession("a", f.repository); session.edit(snapshot("done"));
    await expect(session.clear()).rejects.toThrow("remove failed");
    expect(session.terminal).toBe(true); await session.flush(); expect(f.events).toEqual([]);
  });
  test("same-key reopen waits for an old publish and restores no published draft", async () => {
    const f = fixture(), old = new DraftSession("a", f.repository);
    old.edit(snapshot("published")); const finish = old.trackPublish(); await old.flush();
    const reopened = new DraftSession("a", f.repository), restoring = reopened.restore();
    await old.clear(); finish(); expect(await restoring).toBeNull();
  });
  test("old publish failure/cleanup cannot overwrite or remove a newer editing session", async () => {
    const f = fixture(), old = new DraftSession("a", f.repository);
    old.edit(snapshot("old")); await old.flush();
    const next = new DraftSession("a", f.repository); next.edit(snapshot("new")); await next.flush();
    await old.flush(); await old.clear();
    expect(f.values.a).toMatchObject(snapshot("new"));
  });

  test("a failed post-publish removal cannot restore the already-published draft", async () => {
    const f = fixture(), old = new DraftSession("a", f.repository);
    old.edit(snapshot("published")); await old.flush();
    f.storage.remove = async () => { throw new Error("remove failed"); };
    await expect(old.complete()).rejects.toThrow("remove failed");
    expect(await new DraftSession("a", f.repository).restore()).toBeNull();
    const next = new DraftSession("a", f.repository); next.edit(snapshot("new draft")); await next.flush();
    expect(await new DraftSession("a", f.repository).restore()).toEqual(snapshot("new draft"));
  });

});
