import { useCallback, useEffect, useMemo, useState } from "react";
import type { Lens, LensType, ReactionKind, ReadingMode } from "@lumen/schema";

import { fetchLensesForRoom } from "../../shared/api-proxy";
import { mergeLensLists, shouldShowInMode } from "../lens-model";
import {
  appendCreatedLens,
  applyReactionResult,
  applyReactionUpdate,
  removeDeletedLens,
  upsertAnchorUpdatedLens,
} from "./lens-events";
import {
  publishLensAtAnchor,
  reanchorLens,
  reportLensById as reportLensCommand,
  toggleLensReaction,
} from "./lens-commands";

interface AnchorRegistryApi {
  orphanIds: Set<string>;
  getRange: (lensId: string) => Range | null;
  hasRange: (lensId: string) => boolean;
  clearRanges: () => void;
  removeLens: (lensId: string) => void;
  restoreLensAnchor: (lens: Lens) => Range | null;
  restoreLensAnchorWithFallback: (lensId: string, anchor: Lens["anchor"], fallbackRange: Range) => Range;
  restoreLensBatch: (lenses: Lens[]) => Set<string>;
}

interface UseLensRoomInput {
  token: string | null;
  roomId: string;
  canonical: string;
  lumenHidden: boolean;
  readingMode: ReadingMode;
  anchorRegistry: AnchorRegistryApi;
  onAuthRejected: () => void | Promise<void>;
}

interface PublishInput {
  type: LensType;
  body: string;
  tags: string[];
  anonymous: boolean;
}

export function useLensRoom({
  token,
  roomId,
  canonical,
  lumenHidden,
  readingMode,
  anchorRegistry,
  onAuthRejected,
}: UseLensRoomInput) {
  const [lenses, setLenses] = useState<Lens[]>([]);
  const {
    orphanIds,
    getRange,
    hasRange,
    clearRanges,
    removeLens,
    restoreLensAnchor,
    restoreLensAnchorWithFallback,
    restoreLensBatch,
  } = anchorRegistry;

  useEffect(() => {
    if (!token || lumenHidden) return;
    let cancelled = false;
    fetchLensesForRoom(roomId, token)
      .then((nextLenses) => {
        if (cancelled) return;
        restoreLensBatch(nextLenses);
        setLenses((prev) => mergeLensLists(prev, nextLenses));
      })
      .catch(async (err) => {
        if (err instanceof Error && err.message.includes("fetchLenses 401")) {
          console.warn("[lumen] token was rejected by the server; logging out:", err);
          if (!cancelled) {
            await onAuthRejected();
          }
          return;
        }
        console.warn("[lumen] fetchLenses failed:", err);
      });
    return () => {
      cancelled = true;
      clearRanges();
    };
  }, [token, roomId, lumenHidden, onAuthRejected, clearRanges, restoreLensBatch]);

  const visibleLenses = useMemo(
    () => lumenHidden ? [] : lenses.filter((lens) => lens.anchor.kind !== "image-annotation" && lens.anchor.kind !== "region" && !orphanIds.has(lens.id) && shouldShowInMode(lens, readingMode)),
    [lenses, lumenHidden, orphanIds, readingMode],
  );

  const clusterableLenses = useMemo(
    () => lumenHidden ? [] : lenses.filter((lens) => lens.anchor.kind !== "image-annotation" && lens.anchor.kind !== "region" && !orphanIds.has(lens.id)),
    [lenses, lumenHidden, orphanIds],
  );

  const handleLensCreated = useCallback((lens: Lens): Range | null => {
    let restoredRange: Range | null = null;
    if (!hasRange(lens.id)) {
      restoredRange = restoreLensAnchor(lens);
    }
    setLenses((prev) => appendCreatedLens(prev, lens));
    return restoredRange;
  }, [hasRange, restoreLensAnchor]);

  const handleLensAnchorUpdated = useCallback((lens: Lens) => {
    restoreLensAnchor(lens);
    setLenses((prev) => upsertAnchorUpdatedLens(prev, lens));
  }, [restoreLensAnchor]);

  const handleLensDeleted = useCallback((lensId: string) => {
    removeLens(lensId);
    setLenses((prev) => removeDeletedLens(prev, lensId));
  }, [removeLens]);

  const handleReactionUpdated = useCallback((
    lensId: string,
    reactions: Partial<Record<ReactionKind, number>>,
  ) => {
    setLenses((prev) => applyReactionUpdate(prev, lensId, reactions));
  }, []);

  const publish = useCallback(async (input: PublishInput, anchor: Lens["anchor"]) => {
    if (!token) throw new Error("401 Unauthorized");
    await publishLensAtAnchor({ ...input, token, roomId, canonical }, anchor);
  }, [token, roomId, canonical]);

  const reanchor = useCallback(async (lensId: string, range: Range): Promise<Lens | null> => {
    if (!token) return null;
    const lens = await reanchorLens(lensId, range, token);
    restoreLensAnchorWithFallback(lens.id, lens.anchor, range);
    setLenses((prev) => prev.map((item) => (item.id === lens.id ? lens : item)));
    return lens;
  }, [token, restoreLensAnchorWithFallback]);

  const react = useCallback(async (id: string, kind: ReactionKind) => {
    if (!token) return;
    const result = await toggleLensReaction(id, kind, token);
    setLenses((prev) => applyReactionResult(prev, result));
  }, [token]);

  const report = useCallback(async (id: string) => {
    if (!token) return;
    await reportLensCommand(id, token);
  }, [token]);

  return {
    lenses,
    visibleLenses,
    clusterableLenses,
    handleLensCreated,
    handleLensAnchorUpdated,
    handleLensDeleted,
    handleReactionUpdated,
    publish,
    reanchor,
    react,
    report,
  };
}
