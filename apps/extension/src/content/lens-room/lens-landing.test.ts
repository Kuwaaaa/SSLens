import { describe, expect, test } from "bun:test";
import type { Lens } from "@lumen/schema";

import { waitForLandingLens } from "./lens-landing";

const target = { id: "target", anchor: { quote: { exact: "missing anchor" } } } as Lens;
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

describe("source page Lens landing", () => {
  test("waits for late room Lenses and opens the target only once, even if orphaned", async () => {
    const opened: Lens[] = [];
    let timedOut = false;
    const request = waitForLandingLens("target", (lens) => opened.push(lens), () => { timedOut = true; }, 200);
    try {
      request.update([]);
      request.update([{ id: "another" } as Lens]);
      await delay(10);
      expect(opened).toHaveLength(0);
      request.update([target]);
      request.update([target]);
      expect(opened).toEqual([target]);
      expect(timedOut).toBe(false);
    } finally {
      request.cancel();
    }
  });

  test("stops after timeout or cancellation rather than reopening the page later", async () => {
    let opens = 0;
    let timeouts = 0;
    const request = waitForLandingLens("target", () => { opens += 1; }, () => { timeouts += 1; }, 5);
    await delay(25);
    request.update([target]);
    expect(timeouts).toBe(1);
    expect(opens).toBe(0);
    const cancelled = waitForLandingLens("target", () => { opens += 1; }, () => { timeouts += 1; }, 5);
    cancelled.cancel();
    cancelled.update([target]);
    await delay(25);
    expect(timeouts).toBe(1);
    expect(opens).toBe(0);
  });
});
