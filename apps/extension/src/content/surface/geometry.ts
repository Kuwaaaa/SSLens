/** Screen geometry is transient; persisted anchors remain surface-specific. */
export interface AnchorGeometry {
  getRect(): DOMRect | null;
  isVisible(): boolean;
}
