import { expect, test } from "bun:test";
import { COMPANION_MUTE_PREFIX, KEY_COMPANION_POLICY, parseCompanionPreferences, saveCompanionMute } from "./storage";

test("persists mutes by stable userId and restores receiver preferences", async () => {
  const saved: Record<string, unknown> = { [KEY_COMPANION_POLICY]: "stickers" };
  const previous = globalThis.chrome;
  globalThis.chrome = { storage: { local: { async set(values: Record<string, unknown>) { Object.assign(saved, values); } } } } as unknown as typeof chrome;
  try {
    await saveCompanionMute("user-1", true);
    await saveCompanionMute("user-2", true);
    expect(saved[COMPANION_MUTE_PREFIX + "user-1"]).toBe(true);
    expect(parseCompanionPreferences(saved)).toEqual({ policy: "stickers", muted: ["user-1", "user-2"] });
    await saveCompanionMute("user-1", false);
    expect(parseCompanionPreferences(saved).muted).toEqual(["user-2"]);
    expect(parseCompanionPreferences({ [KEY_COMPANION_POLICY]: "invalid", [COMPANION_MUTE_PREFIX + "bad"]: "true" })).toEqual({ policy: "all", muted: [] });
  } finally { globalThis.chrome = previous; }
});
