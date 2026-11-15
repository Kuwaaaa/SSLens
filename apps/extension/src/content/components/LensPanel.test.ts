import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Lens } from "@lumen/schema";

import { LensPanel } from "./LensPanel";

describe("Lens source link fallback", () => {
  test("preserves SPA routes and fragment anchors in the accessible href", () => {
    for (const url of ["https://example.com/#/route", "https://example.com/article#chapter"]) {
      const html = renderToStaticMarkup(createElement(LensPanel, {
        lens: { id: "target", body: "A note.", type: "quick", url, pageTitle: "Source", author: { handle: "reader" }, reactions: {} } as Lens,
        depth: 1,
        stackLabel: "Referenced Lens",
        hasAnchor: false,
        external: true,
        onReact: () => undefined,
        onJumpToAnchor: () => undefined,
      }));
      expect(html).toContain(`href="${url}"`);
      expect(html).not.toContain("lumen-lens=");
      expect(html).toContain('target="_blank"');
      expect(html).not.toContain('class="pill">quick');
    }
  });
});

describe("Lens card actions", () => {
  test("renders reaction and keep actions for a Lens with no existing reactions", () => {
    const html = renderToStaticMarkup(createElement(LensPanel, {
      lens: { id: "target", body: "A note.", type: "quick", author: { handle: "reader" }, reactions: {} } as Lens,
      depth: 0,
      stackLabel: "",
      hasAnchor: true,
      onReact: () => undefined,
      onJumpToAnchor: () => undefined,
      onKeepToggle: () => undefined,
    }));

    expect(html).toContain('class="entry-react-button"');
    expect(html).toContain('class="entry-keep-button"');
    expect(html).toContain('aria-pressed="false"');
  });
});
