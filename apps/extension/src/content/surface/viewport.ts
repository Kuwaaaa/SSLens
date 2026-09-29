export function rectIntersectsViewport(
  rect: Pick<DOMRect, "top" | "right" | "bottom" | "left">,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  return (
    rect.bottom > 0 &&
    rect.top < viewportHeight &&
    rect.right > 0 &&
    rect.left < viewportWidth
  );
}

export function rangeIntersectsViewport(range: Range): boolean {
  const rects = Array.from(range.getClientRects());
  const candidates = rects.length > 0 ? rects : [range.getBoundingClientRect()];
  return candidates.some((rect) => rectIntersectsViewport(rect, window.innerWidth, window.innerHeight));
}
