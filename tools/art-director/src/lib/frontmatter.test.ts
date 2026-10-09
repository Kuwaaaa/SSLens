import { describe, expect, test } from "bun:test";
import { parseCard, serializeCard } from "./frontmatter";

describe("card frontmatter", () => {
  test("adds and parses YAML without changing the markdown body", () => {
    const body = "# Example\r\n\r\n## Summary\r\n\r\nExact body\r\n";
    const rendered = serializeCard({ id: "example", kind: "element", title: "Example" }, body);
    const parsed = parseCard(rendered);
    expect(parsed.body).toBe(body);
    expect(parsed.data).toMatchObject({ id: "example", kind: "element" });
  });

  test("leaves a card without frontmatter untouched when parsed", () => {
    const body = "# Plain\n\nBody\n";
    expect(parseCard(body)).toEqual({ data: {}, body, hasFrontmatter: false });
  });
});
