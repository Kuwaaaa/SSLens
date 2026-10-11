import { describe, expect, test } from "bun:test";
import { validateCreateLensInput, validateImageAnnotation, validateImageIdentity, validateLensAnchor } from "./index";

const image = { src: "https://example.com/photo.jpg", sources: ["https://example.com/photo.jpg"], occurrence: 0, alt: "Photo", naturalWidth: 1200, naturalHeight: 800 };
const stroke = { id: "stroke-1", type: "stroke" as const, x: 0.3, y: 0.2, rotation: 15, color: "#7c3aed", width: 0.004, points: [{ x: 0, y: 0 }, { x: 0.2, y: 0.1 }] };
const text = { id: "text-1", type: "text" as const, x: 0.6, y: 0.7, rotation: -20, color: "#ef4444", text: "A detail", fontSize: 0.04 };
const annotation = { version: 1 as const, objects: [stroke, text] };
const create = { roomId: "a".repeat(64), url: "https://example.com/page", type: "quick", body: "Look here", anchor: { kind: "image-annotation", image }, imageAnnotation: annotation };

describe("image annotation payload boundaries", () => {
  test("stores ordered vector strokes and free text together, separate from anchor", () => {
    const result = validateCreateLensInput(create)!;
    expect(result.imageAnnotation).toEqual(annotation);
    expect(result.anchor.image).toEqual(image);
    expect(result.anchor.quote.exact).toBe("Photo");
    expect(result.imageAnnotation?.objects).not.toBe(annotation.objects);
  });
  test("validates image identity without fetching pixels or accepting unsafe sources", () => {
    expect(validateImageIdentity(image)).toEqual(image);
    for (const src of ["data:image/png;base64,AA", "javascript:alert(1)", "file:///photo.jpg", "https://user:pass@example.com/a.jpg"]) expect(validateImageIdentity({ ...image, src })).toBeNull();
    for (const naturalWidth of [0, -1, 1.2, Infinity, NaN]) expect(validateImageIdentity({ ...image, naturalWidth })).toBeNull();
    expect(validateImageIdentity({ ...image, occurrence: -1 })).toBeNull();
  });
  test("rejects malformed objects and excessive point or text budgets", () => {
    for (const patch of [{ x: NaN }, { y: -0.1 }, { rotation: Infinity }, { color: "url(evil)" }, { width: 0 }, { type: "bitmap" }, { points: [{ x: 0, y: 0 }] }, { points: [{ x: 0, y: 0 }, { x: 2, y: 0 }] }]) expect(validateImageAnnotation({ version: 1 as const, objects: [{ ...stroke, ...patch }] })).toBeNull();
    expect(validateImageAnnotation({ version: 2, objects: [stroke] })).toBeNull();
    expect(validateImageAnnotation({ version: 1 as const, objects: [] })).toBeNull();
    expect(validateImageAnnotation({ version: 1 as const, objects: [stroke, stroke] })).toBeNull();
    expect(validateImageAnnotation({ version: 1 as const, objects: [{ ...text, text: " " }] })).toBeNull();
    expect(validateImageAnnotation({ version: 1 as const, objects: Array.from({ length: 11 }, (_, i) => ({ ...stroke, id: String(i), points: Array(2000).fill({ x: 0, y: 0 }) })) })).toBeNull();
    expect(validateImageAnnotation({ version: 1 as const, objects: Array.from({ length: 11 }, (_, i) => ({ ...text, id: String(i), text: "x".repeat(500) })) })).toBeNull();
  });
  test("does not allow orphan vector content, PDF mixing, or image anchors with text offsets", () => {
    expect(validateCreateLensInput({ ...create, imageAnnotation: undefined })).toBeNull();
    expect(validateCreateLensInput({ ...create, anchor: { quote: { exact: "text" } } })).toBeNull();
    expect(validateCreateLensInput({ ...create, imageAnnotation: { version: 1 as const, objects: [] } })).toBeNull();
    expect(validateLensAnchor({ ...create.anchor, position: { start: 0, end: 5 } })).toBeNull();
    expect(validateCreateLensInput({ ...create, url: undefined, target: { kind: "pdf-document", documentId: "b".repeat(64), pageCount: 1 } })).toBeNull();
    expect(validateCreateLensInput({ ...create, anchor: { quote: { exact: "text" } }, imageAnnotation: undefined })?.anchor.kind).toBeUndefined();
  });
});
