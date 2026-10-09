import { describe, expect, test } from "bun:test";
import { parseIndex, renderIndex, upsertIndex } from "./index";

const empty = "# Art Director Library\n\n| Slug | Category | Tags | Source | Summary |\n| --- | --- | --- | --- | --- |\n";

describe("upsertIndex", () => {
  test("inserts and replaces a row without duplicating it", () => {
    const first = upsertIndex(empty, {
      slug: "sample",
      category: "motion",
      tags: ["scroll"],
      source: "https://example.com",
      summary: "A sample",
    });
    const second = upsertIndex(first, {
      slug: "sample",
      category: "layout",
      tags: ["dense", "grid"],
      source: "https://example.com",
      summary: "Updated",
    });
    expect(second.match(/^\| sample \|/gm)).toHaveLength(1);
    expect(second).toContain("| sample | layout | dense, grid |");
  });

  test("escapes pipes in cells", () => {
    const result = upsertIndex(empty, {
      slug: "sample",
      category: "motion",
      tags: [],
      source: "one|two",
      summary: "Summary",
    });
    expect(result).toContain("one\\|two");
  });

  test("round trips index entries", () => {
    const entries = [{ slug: "site-home", category: "motion", tags: ["quiet"], source: "https://site.test", summary: "A summary" }];
    expect(parseIndex(renderIndex(entries))).toEqual(entries);
  });
});
