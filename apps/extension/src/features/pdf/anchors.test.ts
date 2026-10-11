import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { hashBytes, pdfRoomIdFor, roomIdFor } from "@lumen/url";
import { makePdfAnchor, normalizePageText, pdfToViewport, resolvePageQuote, viewportToPdf } from "./anchors";

describe("PDF text anchors", () => {
  test("normalization keeps a raw UTF-16 map without rewriting glyphs", () => {
    const raw = "  A\t\nB\u00a0C \uD83D\uDE00  ";
    const normalized = normalizePageText(raw);
    expect(normalized.text).toBe("A B C \uD83D\uDE00");
    for (let i = 0; i < normalized.text.length; i++) {
      expect(raw.slice(normalized.starts[i], normalized.ends[i]).replace(/\s+/u, " ")).toBe(normalized.text[i]);
    }
    expect(normalizePageText("\n \t").text).toBe("");
  });
  test("verified position differentiates repeated quotes", () => {
    const text = "repeat first repeat last";
    const anchor = makePdfAnchor(0, text, 13, 19, [{ x: 0, y: 0, width: 10, height: 10 }]);
    expect(resolvePageQuote(text, anchor)).toEqual({ status: "resolved", start: 13, end: 19 });
  });
  test("quote/context recovery survives shifted text and rejects ambiguity", () => {
    const text = "before hello after";
    const anchor = makePdfAnchor(1, text, 7, 12, []);
    expect(resolvePageQuote("new " + text, anchor)).toEqual({ status: "resolved", start: 11, end: 16 });
    expect(resolvePageQuote("hello hello", { quote: { exact: "hello" } })).toEqual({ status: "unresolved" });
    expect(resolvePageQuote("changed", anchor)).toEqual({ status: "unresolved" });
    expect(resolvePageQuote("hello once", { quote: { exact: "hello" } })).toEqual({ status: "resolved", start: 0, end: 5 });
  });
  test("empty quotes are unresolved even with an empty position", () => {
    const anchor = makePdfAnchor(0, "text", 0, 0, []);
    expect(resolvePageQuote("text", anchor)).toEqual({ status: "unresolved" });
    expect(resolvePageQuote("text", { quote: { exact: "", prefix: "missing" } })).toEqual({ status: "unresolved" });
  });
  test("PDF rectangle round trips across zoom, quarter turns and nonzero crop origin", () => {
    const rect = { x: -20, y: 30, width: 80, height: 12 };
    for (const rotation of [0, 90, 180, 270]) for (const scale of [0.5, 1, 2]) {
      const rad = rotation * Math.PI / 180, cos = Math.round(Math.cos(rad)), sin = Math.round(Math.sin(rad));
      const viewport = {
        convertToViewportPoint: (x: number, y: number) => [scale * (cos * (x + 50) - sin * (y - 10)), scale * (sin * (x + 50) + cos * (y - 10))],
        convertToPdfPoint: (x: number, y: number) => [cos * x / scale + sin * y / scale - 50, -sin * x / scale + cos * y / scale + 10],
      };
      expect(viewportToPdf(pdfToViewport(rect, viewport), viewport)).toEqual(rect);
    }
  });
});

describe("Legacy byte hashing and PDF room namespace", () => {
  test("exact bytes determine identity, room namespace cannot collide with webpage hashing", async () => {
    const bytes = new TextEncoder().encode("%PDF identical bytes");
    const id = await hashBytes(bytes);
    expect(id).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(await hashBytes(bytes.slice())).toBe(id);
    expect(await hashBytes(new Uint8Array([...bytes, 0]))).not.toBe(id);
    expect(await pdfRoomIdFor(id)).toBe(createHash("sha256").update("pdf-document:" + id).digest("hex"));
    expect(await roomIdFor("https://example.com/a#part")).toBe(await roomIdFor("https://example.com/a"));
    await expect(pdfRoomIdFor("invalid")).rejects.toThrow();
  });
});
