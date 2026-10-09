import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Lens } from "@lumen/schema";

import { rectIntersectsViewport } from "../surface/viewport";
import { landingOriginDisplay, LensCard } from "./LensCard";

const viewport = { width: 1000, height: 800 };

describe("Passage thread shell", () => {
  test("renders one quote and the first three flat entries with an internal more row", () => {
    const lenses = Array.from({ length: 7 }, (_, index) => ({ id: "entry-" + index, body: "Note " + index, anchor: { quote: { exact: "Shared passage" } }, createdAt: 1, author: { handle: "reader" }, reactions: {} } as Lens));
    const html = renderToStaticMarkup(createElement(LensCard, {
      lenses, clusterCount: 7, currentRoomId: "room", rootAnchorRange: null,
      hasAnchor: () => true, onJumpToAnchor: () => undefined, onReact: () => undefined,
    }));
    expect(html.match(/data-entry-id=/g)).toHaveLength(3);
    expect(html.match(/thread-shared-quote/g)).toHaveLength(1);
    expect(html).toContain("4 more");
    expect(html).toContain("7 Lenses");
    expect(html).not.toContain("Same passage");
    expect(html).not.toContain("body-read-more");
    expect(html).not.toContain("view-header");
  });

  test("uses the origin title and falls back to its hostname", () => {
    expect(landingOriginDisplay({ url: "https://origin.example/article", title: "Origin field notes" })).toBe("Origin field notes");
    expect(landingOriginDisplay({ url: "https://origin.example/article", title: "  " })).toBe("origin.example");
  });
});

describe("LensCard anchor visibility", () => {
  test("keeps an orphaned landing Lens card visible without an anchor", () => {
    const html = renderToStaticMarkup(createElement(LensCard, {
      lenses: [{ id: "orphan", body: "Still readable.", type: "quick", reactions: {}, author: { handle: "reader" } } as Lens],
      clusterCount: 1,
      currentRoomId: "room",
      rootAnchorRange: null,
      hasAnchor: () => false,
      onJumpToAnchor: () => undefined,
      onReact: () => undefined,
    }));
    expect(html).toContain("Still readable.");
    expect(html).toContain("visibility:visible");
    expect(html).toContain('aria-hidden="false"');
  });

  test("hides a card when its anchor is completely outside the viewport", () => {
    expect(rectIntersectsViewport({ top: -120, right: 200, bottom: -20, left: 100 }, viewport.width, viewport.height)).toBe(false);
    expect(rectIntersectsViewport({ top: 820, right: 200, bottom: 900, left: 100 }, viewport.width, viewport.height)).toBe(false);
  });

  test("keeps a card visible while any part of the anchor intersects the viewport", () => {
    expect(rectIntersectsViewport({ top: -20, right: 200, bottom: 20, left: 100 }, viewport.width, viewport.height)).toBe(true);
    expect(rectIntersectsViewport({ top: 780, right: 200, bottom: 820, left: 100 }, viewport.width, viewport.height)).toBe(true);
  });

  test("does not treat an anchor outside the horizontal viewport as visible", () => {
    expect(rectIntersectsViewport({ top: 100, right: -10, bottom: 140, left: -80 }, viewport.width, viewport.height)).toBe(false);
    expect(rectIntersectsViewport({ top: 100, right: 1080, bottom: 140, left: 1020 }, viewport.width, viewport.height)).toBe(false);
  });
});
