import { usePageInteraction } from "../../shared/usePageInteraction";
import { useEffect } from "react";

import { lensIdsAtPoint } from "../../marker";
import { isInsideLumenOverlay } from "./overlay-target";

interface UseMarkerClicksOptions {
  disabled: boolean;
  onMarkerLensIds: (lensIds: string[]) => void;
  onEmptyClick: () => void;
}

export function useMarkerClicks({
  disabled,
  onMarkerLensIds,
  onEmptyClick,
}: UseMarkerClicksOptions): void {
  const { accepts } = usePageInteraction();
  useEffect(() => {
    if (disabled) return;
    function onClick(e: MouseEvent) {
      if (isInsideLumenOverlay(e.target)) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length >= 3) {
        return;
      }
      const pointIds = lensIdsAtPoint(e.clientX, e.clientY);
      if (pointIds.length > 0) {
        if (!accepts(e)) return;
        e.preventDefault();
        e.stopPropagation();
        onMarkerLensIds(pointIds);
      } else {
        onEmptyClick();
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [disabled, onMarkerLensIds, onEmptyClick, accepts]);
}
