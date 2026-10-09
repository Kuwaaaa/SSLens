import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Lens } from "@lumen/schema";
import { ReferenceToken, referencePresentation } from "./reference-token";

import { isReferenceList, lensReferenceDisplayLabel, lensReferenceLabel, RenderBody } from "./refs";

describe("Lens Markdown body", () => {
  test("shares readable fallback labels with the composer", () => {
    expect(lensReferenceDisplayLabel()).toBe("Referenced Lens");
    expect(lensReferenceDisplayLabel({ pageTitle: "  Source page  " })).toBe("Lens on Source page");
    expect(lensReferenceDisplayLabel({ body: "", pageTitle: "Source page" })).toBe("Lens on Source page");
    expect(lensReferenceDisplayLabel({ body: "A useful note.", pageTitle: "Source page" })).toBe("A useful note.");
  });

  test("renders all mixed same-page and cross-page refs without undefined", () => {
    const body = "Compare [[lens:cross-one]] and [[lens:cross-two]] plus [[lens:same-page]] and [[url:https://example.com|source]]";
    const html = renderToStaticMarkup(createElement(RenderBody, { body, onLensClick: () => undefined }));
    expect(html.match(/reference-token ref-lens/g)).toHaveLength(3);
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain("undefined");
  });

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

  test("uses the first readable sentence for a Lens reference label", () => {
    expect(lensReferenceLabel("## Heading with **emphasis**. More detail follows.")).toBe("Heading with emphasis.");
    expect(lensReferenceLabel("\n- A list item without punctuation\n- Another item")).toBe("A list item without punctuation");
  });

  test("renders unknown Lens references without exposing their hash", () => {
    const html = renderToStaticMarkup(createElement(RenderBody, {
      body: "See [[lens:01HXABCDEFGHIJK]]",
      onLensClick: () => undefined,
    }));

    expect(html).toContain("Referenced Lens");
    expect(html).not.toContain("01HXABC");
  });
});

describe("Unified reference states", () => {
  const local = { id: "local", roomId: "here", body: "The local note.", pageTitle: "Current page" } as Lens;
  const remote = { id: "remote", roomId: "elsewhere", body: "A distant note.", pageTitle: "Kelp forests", url: "https://example.com/forest" } as Lens;
  const render = (body: string, unavailableLensIds = new Set<string>()) => renderToStaticMarkup(createElement(RenderBody, {
    body, knownLenses: [local, remote], currentRoomId: "here", unavailableLensIds, onLensClick: () => undefined,
  }));

  test("same-page refs use the enclosure and excerpt without a scope suffix", () => {
    const html = render("See [[lens:local]].");
    expect(html).toContain('aria-label="Lens reference: The local note."');
    expect(html).toContain('viewBox="0 0 14 10"');
    expect(html).not.toContain("reference-scope");
    expect(html).not.toContain("reference-pill");
  });

  test("same room wins over missing page title or URL fallback", () => {
    const presentation = referencePresentation({
      kind: "lens",
      value: "local",
      lens: { body: "Local note.", roomId: "room-1", url: "https://example.com/page" },
      currentRoomId: "room-1",
    });
    expect(presentation.scope).toBe("");
    expect(presentation.accessibleName).toBe("Lens reference: Local note.");
  });

  test("cross-page refs include a muted page scope and accessible name", () => {
    const html = render("See [[lens:remote]].");
    expect(html).toContain("reference-scope");
    expect(html).toContain(" · Kelp forests");
    expect(html).toContain('title="Kelp forests"');
    expect(html).toContain('class="reference-tail"');
    expect(html).toContain('aria-label="Lens reference: A distant note., on Kelp forests"');
    const domain = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "remote", lens: { ...remote, pageTitle: undefined }, currentRoomId: "here" }));
    expect(domain).toContain(" · example.com");
  });

  test("URL refs share the link glyph and use title or domain", () => {
    const html = render("See [[url:https://example.com/path]] and [[url:https://example.com/path|Read this]].");
    expect(html).toContain('viewBox="0 0 16 16"');
    expect(html).toContain('aria-label="URL reference: example.com"');
    expect(html).toContain('aria-label="URL reference: Read this"');
    expect(html).toContain('href="https://example.com/path"');
  });

  test("unresolved refs never expose ids and prefer known page metadata", () => {
    const html = render("See [[lens:private-raw-id]].");
    expect(html).toContain("Referenced Lens");
    expect(html).not.toContain("private-raw-id");
    const named = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "private-raw-id", lens: { pageTitle: "Tide pools" } }));
    expect(named).toContain("Lens on Tide pools");
    expect(named).not.toContain("private-raw-id");
  });

  test("deleted refs are unavailable spans rather than buttons or a top banner", () => {
    const html = render("See [[lens:remote]].", new Set(["remote"]));
    expect(html).toContain("unavailable");
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain("<button");
    expect(html).not.toContain('role="button"');
    expect(html).not.toContain("href=");
    expect(html).not.toContain("unavailable or has been removed");
  });

  test("only reference-only paragraphs get compact pills; mixed prose and formatting remain inline", () => {
    expect(isReferenceList("[[lens:local]]\n [[url:https://example.com]]")).toBe(true);
    expect(isReferenceList("See [[lens:local]]")).toBe(false);
    const html = render("[[lens:local]] [[lens:remote]]\n\nSee **[[lens:remote]]**.");
    expect(html.match(/reference-pill/g)).toHaveLength(2);
    expect(html).toContain('class="reference-list"');
    expect(html).toContain('<strong><span role="button"');
  });
});
