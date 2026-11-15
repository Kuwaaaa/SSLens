import { useEffect } from "react";
import type { Lens } from "@lumen/schema";

import {
  applyHighlight,
  clearAllHighlights,
  refreshMarkerDecorations,
} from "../../marker";

interface UseMarkerHighlightsOptions {
  visibleLenses: Lens[];
  getRange: (lensId: string) => Range | null;
  layoutTick: number;
}

export function useMarkerHighlights({
  visibleLenses,
  getRange,
  layoutTick,
}: UseMarkerHighlightsOptions): void {
  useEffect(() => {
    clearAllHighlights();
    for (const lens of visibleLenses) {
      const range = getRange(lens.id);
      if (range) applyHighlight(lens.id, range);
    }
    refreshMarkerDecorations();
    return () => clearAllHighlights();
  }, [visibleLenses, getRange, layoutTick]);

}
