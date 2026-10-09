import { describe, expect, test } from "bun:test";
import { summarizeDomChange } from "./interactions";

describe("interaction DOM summaries", () => {
  test("reports appeared and disappeared visible content", () => {
    expect(summarizeDomChange(
      [{ selector: "#old", text: "Old" }, { selector: "#same", text: "Same" }],
      [{ selector: "#same", text: "Same" }, { selector: "#new", text: "New" }],
    )).toEqual({ appeared: [{ selector: "#new", text: "New" }], disappeared: [{ selector: "#old", text: "Old" }] });
  });
});
