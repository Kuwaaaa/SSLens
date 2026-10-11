import type { ImageIdentity } from "@lumen/schema";

export interface ImageRect { left: number; top: number; width: number; height: number }
export interface ImageGeometry { image: ImageRect; clip: ImageRect }
function sources(image: HTMLImageElement): string[] {
  return [...new Set([image.currentSrc, image.src].filter((src) => {
    try { return ["http:", "https:"].includes(new URL(src).protocol); } catch { return false; }
  }))];
}
export function eligibleImage(image: HTMLImageElement): boolean {
  return !image.closest("#lumen-root, [data-lumen-overlay]") && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0 && sources(image).length > 0;
}
export function captureImageIdentity(image: HTMLImageElement, images: HTMLImageElement[]): ImageIdentity {
  const aliases = sources(image);
  const matching = images.filter((candidate) => sources(candidate).some((src) => aliases.includes(src)));
  return { src: image.currentSrc || image.src, sources: aliases, occurrence: Math.max(0, matching.indexOf(image)), alt: image.alt.slice(0, 512), naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight };
}
export function resolveImageIdentity(identity: ImageIdentity, images: HTMLImageElement[]): HTMLImageElement | null {
  const aliases = [identity.src, ...identity.sources];
  const candidates = images.filter((image) => sources(image).some((src) => aliases.includes(src)));
  const candidate = candidates[identity.occurrence];
  if (!candidate || !eligibleImage(candidate)) return null;
  const expected = identity.naturalWidth / identity.naturalHeight;
  const actual = candidate.naturalWidth / candidate.naturalHeight;
  // Responsive resolutions are safe; art-directed crops are not.
  return Math.abs(actual / expected - 1) <= 0.01 ? candidate : null;
}

// Full intrinsic image rect and the element's visible content box are separate:
// contain adds empty space; cover clips the full image. Both map the same vectors.
export function fitImageRect(box: ImageRect, ratio: number, fit: string, position = "50% 50%"): ImageGeometry | null {
  const parts = position.split(/\s+/);
  if (parts.length !== 2 || !parts.every((part) => /^-?\d+(\.\d+)?%$/.test(part))) return null;
  let width = box.width, height = box.height;
  if (fit === "contain" || fit === "cover") {
    const useWidth = fit === "contain" ? box.width / box.height < ratio : box.width / box.height > ratio;
    width = useWidth ? box.width : box.height * ratio;
    height = width / ratio;
  } else if (fit !== "fill") return null;
  const left = box.left + (box.width - width) * parseFloat(parts[0]) / 100;
  const top = box.top + (box.height - height) * parseFloat(parts[1]) / 100;
  return { image: { left, top, width, height }, clip: box };
}
export function imageGeometry(image: HTMLImageElement): ImageGeometry | null {
  const rect = image.getBoundingClientRect();
  const style = getComputedStyle(image);
  if (style.visibility === "hidden" || style.display === "none" || rect.width < 48 || rect.height < 48 || Number(style.opacity) === 0) return null;
  // Avoid guessing rotated/skewed image or ancestor coordinate systems.
  for (let element: Element | null = image; element; element = element.parentElement) {
    const transform = getComputedStyle(element).transform;
    if (transform !== "none") {
      const matrix = new DOMMatrixReadOnly(transform);
      if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.a <= 0 || matrix.d <= 0) return null;
    }
  }
  const sx = rect.width / (image.offsetWidth || rect.width), sy = rect.height / (image.offsetHeight || rect.height);
  const inset = (name: string, scale: number) => (parseFloat(style.getPropertyValue(name)) || 0) * scale;
  const left = inset("border-left-width", sx) + inset("padding-left", sx);
  const top = inset("border-top-width", sy) + inset("padding-top", sy);
  const box = { left: rect.left + left, top: rect.top + top, width: rect.width - left - inset("border-right-width", sx) - inset("padding-right", sx), height: rect.height - top - inset("border-bottom-width", sy) - inset("padding-bottom", sy) };
  if (box.width <= 0 || box.height <= 0) return null;
  const geometry = fitImageRect(box, image.naturalWidth / image.naturalHeight, style.objectFit, style.objectPosition);
  if (!geometry) return null;
  // Do not put markers over hidden carousel slides or clipped scroll regions.
  for (let ancestor = image.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const css = getComputedStyle(ancestor);
    if (Number(css.opacity) === 0) return null;
    if (ancestor === document.body || ancestor === document.documentElement) continue;
    const bounds = ancestor.getBoundingClientRect();
    const clip = geometry.clip;
    if (["hidden", "clip", "auto", "scroll"].includes(css.overflowX)) {
      const right = Math.min(clip.left + clip.width, bounds.right);
      clip.left = Math.max(clip.left, bounds.left); clip.width = right - clip.left;
    }
    if (["hidden", "clip", "auto", "scroll"].includes(css.overflowY)) {
      const bottom = Math.min(clip.top + clip.height, bounds.bottom);
      clip.top = Math.max(clip.top, bounds.top); clip.height = bottom - clip.top;
    }
    if (clip.width < 1 || clip.height < 1) return null;
  }
  return geometry;
}
export function intersectsViewport(rect: ImageRect, width: number, height: number): boolean {
  return rect.left < width && rect.top < height && rect.left + rect.width > 0 && rect.top + rect.height > 0;
}
