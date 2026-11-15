import { useEffect } from "react";

import { clearAllHighlights } from "../../marker";

interface UseHiddenRuntimeResetInput {
  hidden: boolean;
  resetOverlayUi: () => void;
  resetCompanion: () => void;
  resetBlooms: () => void;
}

export function useHiddenRuntimeReset({
  hidden,
  resetOverlayUi,
  resetCompanion,
  resetBlooms,
}: UseHiddenRuntimeResetInput): void {
  useEffect(() => {
    if (!hidden) return;
    clearAllHighlights();
    resetOverlayUi();
    resetCompanion();
    resetBlooms();
  }, [hidden, resetOverlayUi, resetCompanion, resetBlooms]);
}
