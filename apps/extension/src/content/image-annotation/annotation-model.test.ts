import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { ImageAnnotationObject } from "@lumen/schema";
import { commitObjects, hitObject, normalizeRotation, redoObjects, rotatePoint, undoObjects } from "./annotation-model";
import { AnnotationArtwork } from "./AnnotationArtwork";
import { ImageAnnotationEditor } from "./ImageAnnotationEditor";
import { fitImageRect, intersectsViewport, resolveImageIdentity, captureImageIdentity } from "./image-target";

const stroke: ImageAnnotationObject = { id: "s", type: "stroke", x: 0.2, y: 0.3, rotation: 0, color: "#7c3aed", width: 0.004, points: [{ x: 0, y: 0 }, { x: 0.2, y: 0 }] };
const text: ImageAnnotationObject = { id: "t", type: "text", x: 0.2, y: 0.3, rotation: 0, color: "#ef4444", text: "Hello", fontSize: 0.04 };
describe("vector editing and rendering", () => {
  test("rotation uses an isotropic image coordinate space on wide and tall images", () => {
    expect(rotatePoint({ x: 0.1, y: 0 }, 90, 2).y).toBeCloseTo(0.2);
    expect(rotatePoint({ x: 0.1, y: 0 }, 90, 0.5).y).toBeCloseTo(0.05);
    expect(normalizeRotation(370)).toBe(10);
    expect(normalizeRotation(-190)).toBe(170);
  });
  test("selects topmost object and rotated stroke without selecting the whole image", () => {
    expect(hitObject([stroke, text], { x: 0.22, y: 0.29 }, 1)?.id).toBe("t");
    expect(hitObject([{ ...stroke, rotation: 90 }], { x: 0.2, y: 0.5 }, 2)?.id).toBe("s");
    expect(hitObject([stroke], { x: 0.8, y: 0.8 }, 1)).toBeNull();
  });
  test("undo and redo preserve immutable snapshots and clear redo after a new edit", () => {
    const empty = { past: [], present: [], future: [] };
    const first = commitObjects(empty, [stroke]);
    const second = commitObjects(first, [stroke, text]);
    expect(undoObjects(second).present).toEqual([stroke]);
    expect(redoObjects(undoObjects(second)).present).toEqual([stroke, text]);
    expect(commitObjects(undoObjects(second), [text]).future).toEqual([]);
    expect(empty.present).toEqual([]);
  });
  test("draws points as vectors, transforms each object, and escapes user text", () => {
    const markup = renderToStaticMarkup(createElement("svg", null, createElement(AnnotationArtwork, { objects: [stroke, { ...text, rotation: 15, text: "<script>evil</script>" }], ratio: 2 })));
    expect(markup).toContain("polyline"); expect(markup).toContain("rotate(15)");
    expect(markup).toContain("&lt;script&gt;"); expect(markup).not.toContain("<script>");
    expect(markup).not.toContain("<image");
  });
});

describe("image geometry and restore", () => {
  test("maps contain and cover without treating empty space or crop as image coordinates", () => {
    const box = { left: 10, top: 20, width: 200, height: 200 };
    expect(fitImageRect(box, 2, "contain")?.image).toEqual({ left: 10, top: 70, width: 200, height: 100 });
    expect(fitImageRect(box, 2, "cover")?.image).toEqual({ left: -90, top: 20, width: 400, height: 200 });
    expect(fitImageRect(box, 2, "cover", "0% 100%")?.image.left).toBe(10);
    expect(fitImageRect(box, 2, "cover", "10px 20px")).toBeNull();
    expect(fitImageRect(box, 2, "none")).toBeNull();
  });
  test("normalized targets survive resize and viewport checks exclude offscreen images", () => {
    const small = fitImageRect({ left: 0, top: 0, width: 100, height: 50 }, 2, "fill")!;
    const large = fitImageRect({ left: 0, top: 0, width: 800, height: 400 }, 2, "fill")!;
    expect(small.image.width * stroke.x / large.image.width).toBeCloseTo(stroke.x / 8);
    expect(intersectsViewport({ left: 900, top: 10, width: 100, height: 100 }, 800, 600)).toBe(false);
    expect(intersectsViewport({ left: -50, top: 10, width: 100, height: 100 }, 800, 600)).toBe(true);
  });
  function image(src: string, currentSrc = src, width = 1000, height = 500) {
    return { src, currentSrc, naturalWidth: width, naturalHeight: height, complete: true, alt: "Photo", closest: () => null } as unknown as HTMLImageElement;
  }
  test("distinguishes repeated images and accepts responsive resolution, not art-direction crops", () => {
    const src = "https://example.com/image.jpg";
    const first = image(src), second = image(src);
    const identity = captureImageIdentity(second, [first, second]);
    expect(identity.occurrence).toBe(1);
    expect(resolveImageIdentity(identity, [first, second])).toBe(second);
    expect(resolveImageIdentity(identity, [first])).toBeNull();
    const responsive = image(src, "https://example.com/image-large.jpg", 2000, 1000);
    expect(resolveImageIdentity({ ...identity, occurrence: 0 }, [responsive])).toBe(responsive);
    expect(resolveImageIdentity({ ...identity, occurrence: 0 }, [image(src, src, 1000, 1000)])).toBeNull();
  });
});


describe("image authoring presentation", () => {
  test("keeps accessible tools and immutable publish guidance in the art-directed shell", () => {
    const markup = renderToStaticMarkup(createElement(ImageAnnotationEditor, {
      image: { src: "https://example.com/image.jpg", sources: [], occurrence: 0, alt: "Photo", naturalWidth: 1000, naturalHeight: 600 },
      onCancel: () => {}, onPublish: async () => {},
    }));
    expect(markup).not.toContain('aria-modal="true"');
    expect(markup).not.toContain("image-editor-backdrop");
    expect(markup).toContain('aria-label="Annotation tools"');
    expect(markup).toContain('aria-label="Annotation canvas"');
    expect(markup).toContain('image-annotation-eyebrow');
    expect(markup).toContain('image-inspector-heading');
    expect(markup).toContain('value="#317ea6"');
    expect(markup).toContain('Published annotations cannot be edited.');
    expect(markup).toContain('Publish Lens');
    expect(markup).not.toContain('type="file"');
  });
});
