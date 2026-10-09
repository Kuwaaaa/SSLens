import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReferenceToken } from "../../reference-token";

import { deleteReferenceAtSelection, replaceReferenceInBody, selectionAfterInput, serializeEditor, tokenizeComposerBody } from "./ReferenceAwareEditor";

describe("ReferenceAwareEditor tokenization", () => {
  test("round-trips mixed Lens chips and URL refs using source rather than display labels", () => {
    const body = "Compare [[lens:cross-one]] and [[lens:cross-two|Other page]] plus [[lens:same-page]] and [[url:https://example.com|Source]]";
    const tokens = tokenizeComposerBody(body);
    expect(tokens.map((token) => token.raw).join("")).toBe(body);
    const originalNode = Object.getOwnPropertyDescriptor(globalThis, "Node");
    const originalElement = Object.getOwnPropertyDescriptor(globalThis, "HTMLElement");
    class Chip {
      nodeType = 1;
      tagName = "SPAN";
      dataset: { referenceRaw: string };
      textContent = "Referenced Lens";
      constructor(raw: string) { this.dataset = { referenceRaw: raw }; }
    }
    try {
      Object.defineProperty(globalThis, "Node", { configurable: true, value: { TEXT_NODE: 3 } });
      Object.defineProperty(globalThis, "HTMLElement", { configurable: true, value: Chip });
      const editor = {
        childNodes: tokens.map((token) => token.kind !== "text"
          ? new Chip(token.raw)
          : { nodeType: 3, nodeValue: token.raw }),
      } as unknown as HTMLElement;
      const serialized = serializeEditor(editor);
      expect(serialized).toBe(body);
      expect(serialized).not.toContain("undefined");
    } finally {
      if (originalNode) Object.defineProperty(globalThis, "Node", originalNode);
      else Reflect.deleteProperty(globalThis, "Node");
      if (originalElement) Object.defineProperty(globalThis, "HTMLElement", originalElement);
      else Reflect.deleteProperty(globalThis, "HTMLElement");
    }
  });

  test("preserves deliberately written undefined rather than masking pasted text", () => {
    expect(tokenizeComposerBody("plus undefined").map((token) => token.raw).join("")).toBe("plus undefined");
  });

  test("serializes a punctuation run without changing the source", () => {
    const originalNode = Object.getOwnPropertyDescriptor(globalThis, "Node");
    try {
      Object.defineProperty(globalThis, "Node", { configurable: true, value: { TEXT_NODE: 3 } });
      const editor = { childNodes: [{ nodeType: 3, nodeValue: "[[lens:remote]]." }] } as unknown as HTMLElement;
      expect(serializeEditor(editor)).toBe("[[lens:remote]].");
    } finally {
      if (originalNode) Object.defineProperty(globalThis, "Node", originalNode);
      else Reflect.deleteProperty(globalThis, "Node");
    }
  });

  test("keeps the raw Lens reference while exposing its id", () => {
    expect(tokenizeComposerBody("before [[lens:abc123]] after")).toEqual([
      { kind: "text", value: "before ", raw: "before " },
      { kind: "lens", value: "abc123", raw: "[[lens:abc123]]", label: undefined },
      { kind: "text", value: " after", raw: " after" },
    ]);
  });

  test("preserves a custom reference label", () => {
    expect(tokenizeComposerBody("[[lens:abc123|Useful context]]")).toEqual([
      { kind: "lens", value: "abc123", raw: "[[lens:abc123|Useful context]]", label: "Useful context" },
    ]);
  });

  test("advances the caret after text input", () => {
    expect(selectionAfterInput({ selection: [0, 0], inputType: "insertText", data: "a" }, [0, 0], 1)).toEqual([1, 1]);
    expect(selectionAfterInput({ selection: [2, 2], inputType: "insertText", data: "b" }, [0, 0], 3)).toEqual([3, 3]);
    expect(selectionAfterInput({ selection: [2, 5], inputType: "deleteContentBackward", data: "" }, [0, 0], 4)).toEqual([2, 2]);
  });
});

describe("Atomic editor reference tokens", () => {
  test("URL references tokenize atomically without changing markdown", () => {
    expect(tokenizeComposerBody("[[url:https://example.com|Read this]]")).toEqual([
      { kind: "url", value: "https://example.com", label: "Read this", raw: "[[url:https://example.com|Read this]]" },
    ]);
  });

  test("Backspace removes an entire Lens token and leaves adjacent prose intact", () => {
    const body = "Before [[lens:local]] after";
    const end = "Before [[lens:local]]".length;
    expect(deleteReferenceAtSelection(body, [end, end], "backward")).toEqual({ value: "Before  after", selection: [7, 7] });
    expect(deleteReferenceAtSelection(body, [3, 3], "backward")).toBeNull();
  });

  test("forward deletion and partial selections remove URL tokens as a whole", () => {
    const body = "Before [[url:https://example.com]] after";
    expect(deleteReferenceAtSelection(body, [7, 7], "forward")).toEqual({ value: "Before  after", selection: [7, 7] });
    expect(deleteReferenceAtSelection(body, [10, 16], "backward")).toEqual({ value: "Before  after", selection: [7, 7] });
  });

  test("replaces one reference atomically and leaves surrounding prose intact", () => {
    const body = "before [[lens:old]] after [[lens:keep]].";
    expect(replaceReferenceInBody(body, "[[lens:old]]", "[[lens:new]]")).toEqual({
      value: "before [[lens:new]] after [[lens:keep]].",
      start: 7,
    });
  });

  test("editor and picker use the same state labels, scope and glyph as prose", () => {
    for (const variant of ["editor", "picker"] as const) {
      const local = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "local", lens: { body: "Local note.", roomId: "here" }, currentRoomId: "here", variant }));
      expect(local).toContain("Local note.");
      expect(local).not.toContain("reference-scope");
      const remote = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "remote", lens: { body: "Remote note.", roomId: "other", pageTitle: "Source page" }, currentRoomId: "here", variant }));
      expect(remote).toContain(" · Source page");
      const unresolved = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "raw-private-id", variant }));
      expect(unresolved).toContain("Referenced Lens");
      expect(unresolved).not.toContain("raw-private-id");
      const deleted = renderToStaticMarkup(createElement(ReferenceToken, { kind: "lens", value: "raw-private-id", unavailable: true, variant }));
      expect(deleted).toContain("unavailable");
      expect(deleted).toContain('aria-disabled="true"');
      expect(deleted).not.toContain('role="button"');
      expect(deleted).not.toContain("raw-private-id");
      const url = renderToStaticMarkup(createElement(ReferenceToken, { kind: "url", value: "https://example.com", variant }));
      expect(url).toContain('viewBox="0 0 16 16"');
      expect(url).toContain("example.com");
      expect(url).not.toContain("<button");
    }
  });
});
