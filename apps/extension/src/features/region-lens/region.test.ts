import { describe, expect, test } from "bun:test";
import { anchorMatchesTarget, validateCreateLensInput, validateLensAnchor, validateRegionAnchor } from "@lumen/schema";
import { dragRect, fromFraction, toFraction } from "./geometry";
import { pdfToViewport, viewportToPdf } from "../pdf/anchors";

const web = { version: 1, coordinateSpace: "element-fraction", target: { kind: "web-element", selector: "#score", tag: "img" }, rect: { x: .1, y: .2, width: .5, height: .4 } } as const;
const page = { version: 1, coordinateSpace: "page-pixels", target: { kind: "web-page" }, rect: { x: 120, y: 240, width: 320, height: 180 } } as const;
const pdf = { version: 1, coordinateSpace: "pdf-user-space", target: { kind: "pdf-page", pageIndex: 0 }, rect: { x: -10, y: 24, width: 50, height: 60 } } as const;
const target = { kind: "pdf-document", documentId: "a".repeat(64), pageCount: 2 } as const;
const anchor = (region: unknown) => ({ kind: "region", region, quote: { exact: "not a text selector" } });
describe("shared region anchors", () => {
  test("accepts both hosts without fabricated text offsets, and isolates targets", () => {
    const w = validateLensAnchor(anchor(web))!, a = validateLensAnchor(anchor(page))!, p = validateLensAnchor(anchor(pdf))!;
    expect(w.quote.exact).toBe("Page region"); expect(p.quote.exact).toBe("Page 1 region");
    expect(anchorMatchesTarget(w)).toBe(true); expect(anchorMatchesTarget(a)).toBe(true); expect(anchorMatchesTarget(w, target)).toBe(false);
    expect(anchorMatchesTarget(p)).toBe(false); expect(anchorMatchesTarget(p, target)).toBe(true);
    const base = { roomId: "a".repeat(64), type: "quick", body: "Look here" };
    expect(validateCreateLensInput({ ...base, url: "https://example.org", anchor: anchor(web) })).not.toBeNull();
    expect(validateCreateLensInput({ ...base, target, anchor: anchor(pdf) })).not.toBeNull();
    expect(validateCreateLensInput({ ...base, url: "https://example.org", anchor: anchor(pdf) })).toBeNull();
    expect(validateCreateLensInput({ ...base, target, anchor: anchor(web) })).toBeNull();
    expect(validateCreateLensInput({ ...base, url: "https://example.org", anchor: anchor(page) })).not.toBeNull();
    expect(validateCreateLensInput({ ...base, target, anchor: anchor({ ...pdf, target: { kind: "pdf-page", pageIndex: 2 } }) })).toBeNull();
  });
  test("rejects invalid bounds, ambiguous host data and text-selector mixing", () => {
    for (const rect of [{ ...web.rect, width: 0 }, { ...web.rect, x: -.1 }, { ...web.rect, width: 2 }, { ...web.rect, y: NaN }, { ...web.rect, height: Infinity }]) expect(validateRegionAnchor({ ...web, rect })).toBeNull();
    expect(validateRegionAnchor({ ...pdf, coordinateSpace: "element-fraction" })).toBeNull();
    expect(validateRegionAnchor({ ...pdf, target: { kind: "pdf-page", pageIndex: .5 } })).toBeNull();
    expect(validateRegionAnchor({ ...web, target: { ...web.target, selector: "" } })).toBeNull();
    expect(validateRegionAnchor({ ...web, target: { ...web.target, mediaKey: "https://example.org/private" } })).toBeNull();
    expect(validateRegionAnchor({ ...web, target: { ...web.target, mediaKey: "1234abcd:80" } })?.target).toEqual({ ...web.target, mediaKey: "1234abcd:80" });
    expect(validateRegionAnchor({ ...page, rect: { ...page.rect, x: -1 } })).toBeNull();
    expect(validateRegionAnchor({ ...page, target: { kind: "web-element", selector: "#score", tag: "img" } })).toBeNull();
    expect(validateLensAnchor({ ...anchor(pdf), pdf: {} })).toBeNull();
    expect(validateLensAnchor({ ...anchor(pdf), position: { start: 0, end: 5 } })).toBeNull();
    expect(validateLensAnchor({ quote: { exact: "text" }, region: web })).toBeNull();
  });
  test("clips reverse drags and reprojects proportional webpage coordinates", () => {
    const box = { x: 10, y: 20, width: 100, height: 200 };
    expect(dragRect({ x: 80, y: 190 }, { x: -50, y: 10 }, box)).toEqual({ x: 10, y: 20, width: 70, height: 170 });
    const rect = { x: 30, y: 60, width: 40, height: 80 };
    expect(fromFraction(toFraction(rect, box), box)).toEqual(rect);
    expect(fromFraction(toFraction(rect, box), { x: 0, y: 0, width: 200, height: 400 })).toEqual({ x: 40, y: 80, width: 80, height: 160 });
  });
  test("PDF region survives scale and 90-degree rotation without text", () => {
    const viewport = { convertToPdfPoint: (x: number, y: number) => [y / 2 - 10, x / 2 + 20], convertToViewportPoint: (x: number, y: number) => [(y - 20) * 2, (x + 10) * 2] };
    const region = { x: 40, y: 60, width: 120, height: 80 };
    expect(pdfToViewport(viewportToPdf(region, viewport), viewport)).toEqual(region);
  });
});
