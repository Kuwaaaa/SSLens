import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { RenderBody } from "./refs";

describe("Lens Markdown body", () => {
  test("renders formatting and nested references in the shared renderer", () => {
    const html = renderToStaticMarkup(createElement(RenderBody, {
      body: "**Bold [[url:https://example.com|link]]** and *italic*",
    }));

    expect(html).toContain("<strong>Bold ");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain('href="https://example.com"');
  });

  test("does not turn unsafe URL references into links", () => {
    const html = renderToStaticMarkup(createElement(RenderBody, {
      body: "[[url:javascript:alert(1)|unsafe]]",
    }));

    expect(html).not.toContain("href=");
  });
});
