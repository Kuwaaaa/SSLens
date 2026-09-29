import { useEffect } from "react";
import type { Lens } from "@lumen/schema";

import {
  applyClusterHighlight,
  applyHighlight,
  clearAllClusterHighlights,
  clearAllHighlights,
  refreshMarkerDecorations,
} from "../../marker";
import type { ClusterHeatSegment } from "../types";

interface UseMarkerHighlightsOptions {
  visibleLenses: Lens[];
  clusterHeatSegments: ClusterHeatSegment[];
  getRange: (lensId: string) => Range | null;
  layoutTick: number;
}

export function useMarkerHighlights({
  visibleLenses,
  clusterHeatSegments,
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

  useEffect(() => {
    clearAllClusterHighlights();
    for (const segment of clusterHeatSegments) {
      if (segment.depth >= 2) {
        applyClusterHighlight(segment.key, segment.range, segment.depth);
      }
    }
    return () => clearAllClusterHighlights();
  }, [clusterHeatSegments]);
}
