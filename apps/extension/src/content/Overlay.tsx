// Content script entry. Injected into normal HTTP(S) pages by the manifest.
//
// Responsibilities:
//   - render existing Lens as CSS Highlight markers (filtered by reading mode)
//   - capture user text selection -> show "Create Lens" button -> composer
//   - bridge live room events through the extension service worker
//   - mount React overlay inside Shadow DOM so page CSS doesn't leak in
//   - track anchor recovery; surface orphan Lens through info panel
//
// The service worker owns the real WebSocket so HTTPS pages do not directly
// connect to an insecure ws:// backend during the no-domain beta.

import { RegionLensSurface } from "../features/region-lens/RegionLensSurface";
import { webpageRegionAdapter } from "../features/region-lens/webpage";
import { createLens } from "../shared/api-proxy";
import { refsFromBody } from "./lens-model";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Lens, type LensType } from "@lumen/schema";

import { applyDraftHighlight, clearAllHighlights, clearDraftHighlight, highlightLensEntry } from "../marker";
import { BloomLayer } from "../shapes";
import { useBloomRuntime } from "./bloom/useBloomRuntime";
import { createAnchor, restoreAnchor } from "@lumen/anchoring";
import type { CompanionExpressionRecord, ListeningCommand } from "@lumen/schema";
import { useCompanionAudio } from "./companion/useCompanionAudio";
import { CompanionExpressionLayer } from "./components/CompanionExpressionLayer";
import { useCompanionRoom } from "./companion/useCompanionRoom";
import {
  ClusterHeatOverlay,
  CompanionEmojiLayer,
  Composer as ComposerPanel,
  CreateButton,
  InfoPanel,
  LensCard,
  NoTokenHint,
  Orb,
  ReanchorConfirm,
  RestoreTabButton,
} from "./components";
import {
  activeStackForLens,
  lensesForActiveStack,
  preferredLensIdAtPoint,
} from "./lens-room/active-stack";
import { useAnchorRegistry } from "./lens-room/anchor-registry";
import { useLensReferenceLookup } from "../features/lens-authoring/useLensReferenceLookup";
import { publishSelection } from "../features/lens-authoring/surface";
import { reanchorError as formatReanchorError } from "../features/lens-authoring/model";
import { webpageAuthoringSurface } from "./surface/webpage-authoring";
import { waitForLandingLens } from "./lens-room/lens-landing";
import { openLensSourcePage, takePendingLensLanding } from "../shared/lens-landing-proxy";
import { KEPT_STORE_KEY, type KeptItem, parseKeptStore } from "../shared/kept-store";
import { keepLens, listKept, removeKept } from "../shared/kept-shelf-proxy";
import { lensReferenceDisplayLabel } from "../reference-token";
import type { PendingLensLanding } from "../shared/pending-lens-landings";
import { useLensRoom } from "./lens-room/useLensRoom";
import { buildClusterHeatRects, buildClusterHeatSegments } from "./surface/clusters";
import { scrollRangeIntoView } from "./surface/anchors";
import { rangeIntersectsViewport } from "./surface/viewport";
import { useLayoutTick } from "./surface/useLayoutTick";
import { useMarkerClicks } from "./surface/useMarkerClicks";
import { useMarkerHighlights } from "./surface/useMarkerHighlights";
import { usePageSelection } from "./surface/usePageSelection";
import { useRoomEventDispatcher } from "./ws/useRoomEventDispatcher";
import { useWsBridge } from "./ws/useWsBridge";
import { useHiddenRuntimeReset } from "./visibility/useHiddenRuntimeReset";
import type {
  ActiveLensStack,
  SelectionDraft,
} from "./types";
import { ImageAnnotationSurface } from "./image-annotation/ImageAnnotationSurface";
import { useOverlaySettings } from "./settings/useOverlaySettings";

const COMPANION_EMOJI_CHOICES = [
  "\u{1F44B}",
  "\u{1F440}",
  "\u{1F602}",
  "\u{1F525}",
  "\u{1F914}",
  "\u{1F4AF}",
] as const;

export function Overlay({ url, roomId, canonical }: { url: string; roomId: string; canonical: string }) {
  const {
    token,
    currentUser,
    readingMode,
    themeId,
    tabHidden,
    settingsReady,
    lumenHidden,
    hideTab,
    restoreTab,
    handleAuthRejected,
  } = useOverlaySettings({ url, canonical });
  // --- Orphan handling ---
  // When restoreAnchor() returns null (DOM has shifted too much for any of
  // TextPosition / TextQuote+context / fuzzy fallback to find the text),
  // we mark the Lens as orphan and surface it through InfoPanel.
  //
  // MANUAL VERIFICATION DEFERRED. The path is implemented but not yet
  // confirmed end-to-end on a live page. Test recipes (in priority order):
  //   1. /admin console: create a Lens with a `Quote` that doesn't appear
  //      on the page (e.g. "ZZZ_NOT_ON_PAGE"). Reload the extension page;
  //      it should land in InfoPanel's "Orphan lens" section.
  //   2. Chrome DevTools "Sources -> Overrides" to persist hand-edits that
  //      scramble previously-anchored quotes.
  //   3. Direct SQLite: UPDATE lenses SET anchor='{"quote":{"exact":"NX"}}'
  //      WHERE id='...';
  //
  // Re-anchor flow: user starts from an orphan row, selects replacement
  // text, confirms, then the client patches the Lens anchor on the server.
  const {
    orphanIds,
    getRange,
    hasRange,
    clearRanges,
    removeLens,
    restoreLensAnchor,
    restoreLensAnchorWithFallback,
    restoreLensBatch,
  } = useAnchorRegistry();
  const [activeLens, setActiveLens] = useState<ActiveLensStack | null>(null);
  const [draft, setDraft] = useState<SelectionDraft | null>(null);
  const [imageEditorOpen, setImageEditorOpen] = useState(false);
  const [regionBusy, setRegionBusy] = useState(false);
  const regionAdapter = useMemo(webpageRegionAdapter, []);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerHasContent, setComposerHasContent] = useState(false);
  const [composerReferenceBody, setComposerReferenceBody] = useState("");
  const [reanchorTargetId, setReanchorTargetId] = useState<string | null>(null);
  const [reanchorBusy, setReanchorBusy] = useState(false);
  const [reanchorError, setReanchorError] = useState<string | null>(null);
  const [keptItems, setKeptItems] = useState<KeptItem[]>([]);
  const [pointReturnAvailable, setPointReturnAvailable] = useState(false);
  const pointReturnRef = useRef<{ x: number; y: number } | null>(null);
  const {
    expressions: companionExpressions,
    active: companionActive,
    visibility: companionVisibility,
    emojiBursts,
    announcement: companionAnnouncement,
    messages: companionMessages,
    count: companionCount,
    occupied: companionOccupied,
    reset: resetCompanion,
    handleBridgeClose: handleCompanionBridgeClose,
    handleBeforeBridgeDisconnect: handleBeforeCompanionBridgeDisconnect,
    handleEvent: handleCompanionEvent,
    join: joinCompanion,
    leave: leaveCompanion,
    tossEmoji: tossCompanionEmoji,
    sendChat: sendCompanionChat,
  } = useCompanionRoom(currentUser?.userId ?? null, readingMode);
  const {
    lenses,
    visibleLenses,
    clusterableLenses,
    handleLensCreated,
    handleLensAnchorUpdated,
    handleLensDeleted,
    handleReactionUpdated,
    publish: publishLensDraft,
    reanchor: reanchorLensDraft,
    react: reactToLens,
    report: reportLensById,
  } = useLensRoom({
    token,
    roomId,
    canonical,
    lumenHidden,
    readingMode,
    anchorRegistry: {
      orphanIds,
      getRange,
      hasRange,
      clearRanges,
      removeLens,
      restoreLensAnchor,
      restoreLensAnchorWithFallback,
      restoreLensBatch,
    },
    onAuthRejected: handleAuthRejected,
  });
  const webpageDraftScope = window.location.href;
  const authoringSurface = useMemo(() => webpageAuthoringSurface(webpageDraftScope, getRange, orphanIds), [getRange, orphanIds, webpageDraftScope]);
  const draftOverlapLenses = useMemo(() => draft ? lenses.filter(lens => authoringSurface.overlaps(draft, lens)) : [], [draft, lenses, authoringSurface]);
  const roomActiveLensStack = useMemo(() => lensesForActiveStack(activeLens, lenses), [activeLens, lenses]);
  const { knownLenses, unavailableLensIds, resolveReference } = useLensReferenceLookup({
    token,
    roomId,
    knownLenses: lenses,
    referenceBodies: [...roomActiveLensStack.map(lens => lens.body), composerReferenceBody],
  });
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    let active = true;
    void listKept().then((store) => { if (active) setKeptItems(store.items); }).catch(() => {});
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes[KEPT_STORE_KEY]) return;
      setKeptItems(parseKeptStore(changes[KEPT_STORE_KEY].newValue).items);
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => { active = false; chrome.storage.onChanged.removeListener(onChanged); };
  }, []);
  const layoutTick = useLayoutTick(lumenHidden);
  const { blooms, triggerBloom, removeBloom, resetBlooms } = useBloomRuntime(themeId);
  const lensFlashTimer = useRef<number | null>(null);
  const flashLensRange = useCallback((range: Range) => {
    if (lensFlashTimer.current !== null) window.clearTimeout(lensFlashTimer.current);
    highlightLensEntry(range);
    lensFlashTimer.current = window.setTimeout(() => {
      highlightLensEntry(null);
      lensFlashTimer.current = null;
    }, 900);
  }, []);
  const bloomRestoredMarker = useCallback((range: Range) => {
    window.setTimeout(() => {
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        triggerBloom(rect, "marker");
      }
    }, 80);
  }, [triggerBloom]);
  useEffect(() => () => {
    if (lensFlashTimer.current !== null) window.clearTimeout(lensFlashTimer.current);
  }, []);
  const landingRequest = useRef<ReturnType<typeof waitForLandingLens> | null>(null);
  const pendingLandingRequest = useRef<Promise<PendingLensLanding | null> | null>(null);
  const [pendingLanding, setPendingLanding] = useState<PendingLensLanding | null>(null);
  const openedLanding = useRef<PendingLensLanding | null>(null);
  useEffect(() => {
    let cancelled = false;
    pendingLandingRequest.current ??= takePendingLensLanding();
    void pendingLandingRequest.current.then((landing) => {
      if (!cancelled) setPendingLanding(landing);
    }).catch((error) => console.warn("[lumen] could not retrieve a pending Lens landing:", error));
    return () => { cancelled = true; };
  }, [roomId]);
  useEffect(() => {
    if (!pendingLanding || !token || lumenHidden || openedLanding.current === pendingLanding
      || pendingLanding.expiresAt <= Date.now()) return;
    const request = waitForLandingLens(pendingLanding.lensId, (lens) => {
      openedLanding.current = pendingLanding;
      setDraft(null);
      setActiveLens({ rootId: lens.id, clusterIds: [] });
      const range = getRange(lens.id);
      if (range) {
        scrollRangeIntoView(range);
        flashLensRange(range);
      }
    }, () => console.warn("[lumen] timed out waiting for the source page Lens"));
    landingRequest.current = request;
    request.update(lenses);
    return () => {
      request.cancel();
      if (landingRequest.current === request) landingRequest.current = null;
    };
  }, [pendingLanding, token, lumenHidden, getRange, flashLensRange]);
  useEffect(() => {
    landingRequest.current?.update(lenses);
  }, [lenses]);
  const handleDeletedLensEvent = useCallback((lensId: string) => {
    handleLensDeleted(lensId);
    setActiveLens((prev) => prev && (prev.rootId === lensId || prev.clusterIds.includes(lensId))
      ? null
      : prev);
  }, [handleLensDeleted]);
  const handleWsMessage = useRoomEventDispatcher({
    onCompanionEvent: handleCompanionEvent,
    onLensCreated: handleLensCreated,
    onLensAnchorUpdated: handleLensAnchorUpdated,
    onLensDeleted: handleDeletedLensEvent,
    onReactionUpdated: handleReactionUpdated,
    onRestoredMarker: bloomRestoredMarker,
  });
  const wsBridge = useWsBridge({
    token,
    roomId,
    disabled: lumenHidden,
    onClose: handleCompanionBridgeClose,
    onBeforeDisconnect: handleBeforeCompanionBridgeDisconnect,
    onMessage: handleWsMessage,
  });

  useEffect(() => {
    if (panelOpen && !companionActive) joinCompanion(wsBridge.send);
  }, [panelOpen, companionActive, joinCompanion, wsBridge.send]);

  useEffect(() => {
    if (companionActive && companionVisibility === "visible" && wsBridge.connected) {
      try { wsBridge.send({ type: "companion_join", visibility: "visible" }); } catch { /* Keep visibility for reconnect. */ }
    }
  }, [companionActive, companionVisibility, wsBridge.connected, wsBridge.send]);

  const closeCompanionPanel = () => {
    if (companionActive && companionVisibility === "lurk") leaveCompanion(wsBridge.send);
    setPanelOpen(false);
  };

  const resetOverlayUi = useCallback(() => {
    setPanelOpen(false);
    setActiveLens(null);
    setDraft(null);
    setComposerOpen(false);
    setComposerHasContent(false);
    setReanchorTargetId(null);
    setReanchorError(null);
  }, []);
  useHiddenRuntimeReset({
    hidden: lumenHidden,
    resetOverlayUi,
    resetCompanion,
    resetBlooms,
  });

  const visibleLensIds = useMemo(
    () => new Set(visibleLenses.map((lens) => lens.id)),
    [visibleLenses],
  );

  const clusterHeatSegments = useMemo(
    () => buildClusterHeatSegments(clusterableLenses, visibleLensIds, getRange),
    [clusterableLenses, visibleLensIds, getRange],
  );

  const clusterHeatRects = useMemo(
    () => buildClusterHeatRects(clusterHeatSegments, layoutTick),
    [clusterHeatSegments, layoutTick],
  );

  useMarkerHighlights({
    visibleLenses,
    clusterHeatSegments,
    getRange,
    layoutTick,
  });
  useEffect(() => {
    if (!token || lumenHidden) return;
    return () => clearAllHighlights();
  }, [token, roomId, lumenHidden]);

  useEffect(() => {
    if (composerOpen && draft) applyDraftHighlight(draft.range);
    else clearDraftHighlight();
    return () => clearDraftHighlight();
  }, [composerOpen, draft]);

  // Auto-close only if the root Lens disappears. Ref children may be hidden
  // by the current reading mode and should stay readable inside the stack.
  useEffect(() => {
    if (activeLens && !lenses.find((l) => l.id === activeLens.rootId)) {
      setActiveLens(null);
    }
  }, [activeLens, lenses]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        setActiveLens(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSelectionDraft = useCallback((nextDraft: SelectionDraft) => {
    if (shouldPreserveComposerDraft(composerOpen, composerHasContent)) return;
    setComposerOpen(false);
    setDraft(nextDraft);
  }, [composerOpen, composerHasContent]);
  const clearDraft = useCallback(() => {
    if (shouldPreserveComposerDraft(composerOpen, composerHasContent)) return;
    setComposerOpen(false);
    setDraft(null);
  }, [composerOpen, composerHasContent]);
  const openMarkerLensIds = useCallback((pointIds: string[]) => {
    const id = preferredLensIdAtPoint(pointIds, lenses, getRange);
    if (id) {
      setActiveLens(activeStackForLens(id, lenses, clusterableLenses, getRange));
      setDraft(null);
    }
  }, [lenses, clusterableLenses, getRange]);
  const clearActiveLens = useCallback(() => {
    setActiveLens(null);
  }, []);

  usePageSelection({
    disabled: lumenHidden || imageEditorOpen || regionBusy,
    onDraft: handleSelectionDraft,
    onClearDraft: clearDraft,
  });
  useMarkerClicks({
    disabled: lumenHidden || imageEditorOpen || regionBusy,
    onMarkerLensIds: openMarkerLensIds,
    onEmptyClick: clearActiveLens,
  });

  async function publish(input: { type: LensType; body: string; tags: string[]; anonymous: boolean }) {
    if (!token) throw new Error("401 Unauthorized");
    if (!draft) throw new Error("Select text before publishing.");
    await publishSelection(authoringSurface, draft, input, publishLensDraft, handleAuthRejected);
  }

  function finishPublish() {
    setComposerOpen(false);
    setComposerHasContent(false);
    setDraft(null);
    window.getSelection()?.removeAllRanges();
  }

  async function confirmReanchor() {
    if (!token || !draft || !reanchorTargetId) return;
    setReanchorBusy(true);
    setReanchorError(null);
    try {
      await reanchorLensDraft(reanchorTargetId, draft.range);
      setReanchorTargetId(null);
      setDraft(null);
      window.getSelection()?.removeAllRanges();
    } catch (e) {
      setReanchorError(formatReanchorError(e));
    } finally {
      setReanchorBusy(false);
    }
  }

  const sendListening = useCallback((command: ListeningCommand) => {
    if (companionActive && wsBridge.connected) {
      try { wsBridge.send({type:"companion_listening", command}); } catch { /* Reconnect will refresh listening state. */ }
    }
  }, [companionActive, wsBridge.connected, wsBridge.send]);
  const companionAudio = useCompanionAudio(companionExpressions.listening, companionActive && !lumenHidden, wsBridge.connected, companionExpressions.serverOffset, sendListening);
  const selectionAnchor = useMemo(() => {
    if (!draft || !companionActive || draft.text.length > 2000) return null;
    try { return createAnchor(draft.range); } catch { return null; }
  }, [draft, companionActive]);

  const highlightEntry = useCallback((id: string | null) => highlightLensEntry(id ? getRange(id) : null), [getRange]);

  if (!settingsReady) return null;
  if (tabHidden) return <RestoreTabButton onClick={restoreTab} />;
  if (lumenHidden) return null;
  if (!token) return <NoTokenHint />;

  const activeLensStack = activeLens
    ? [activeLens.rootId, ...activeLens.clusterIds]
        .map(id => roomActiveLensStack.find(lens => lens.id === id) ?? knownLenses.find(lens => lens.id === id))
        .filter((lens): lens is Lens => !!lens)
    : [];
  const activeLensRange = activeLens ? getRange(activeLens.rootId) : null;
  const activeLensClusterCount = activeLens ? activeLens.clusterIds.length + 1 : 0;
  const companionConnected = wsBridge.connected;
  const locatePoint = (event: CompanionExpressionRecord) => {
    if (event.kind !== "point" || companionExpressions.policy !== "all") return;
    const range = restoreAnchor(event.anchor);
    if (range) {
      pointReturnRef.current = { x: window.scrollX, y: window.scrollY };
      setPointReturnAvailable(true);
      scrollRangeIntoView(range);
      companionExpressions.replay(event);
    }
  };
  const returnFromPoint = () => {
    const position = pointReturnRef.current;
    if (!position) return;
    window.scrollTo({ left: position.x, top: position.y, behavior: "smooth" });
    pointReturnRef.current = null;
    setPointReturnAvailable(false);
    if (companionExpressions.pointBubble) companionExpressions.dismissPoint(companionExpressions.pointBubble.id);
  };
  const acknowledgePoint = (pointId: string) => {
    if (companionActive && companionConnected) {
      try { wsBridge.send({type:"companion_point_seen", pointId}); } catch { /* The point remains available after reconnect. */ }
    }
  };

  function jumpToLensAnchor(id: string) {
    const range = getRange(id);
    if (!range) return;
    scrollRangeIntoView(range);
    flashLensRange(range);
    setActiveLens(activeStackForLens(id, lenses, clusterableLenses, getRange));
  }

  async function toggleKept(lens: Lens) {
    try {
      if (keptItems.some((item) => item.lensId === lens.id)) {
        const next = await removeKept(lens.id);
        setKeptItems(next.items);
        return;
      }
      const next = await keepLens({
        lensId: lens.id,
        label: lensReferenceDisplayLabel(lens),
        pageTitle: lens.pageTitle || document.title,
        url: lens.url || window.location.href,
        roomId: lens.roomId || roomId,
        keptAt: Date.now(),
      });
      setKeptItems(next.items);
    } catch (error) {
      console.error("[lumen] kept shelf update failed", error);
    }
  }

  function startReanchor(id: string) {
    setReanchorTargetId(id);
    setPanelOpen(true);
    setReanchorError(null);
    setComposerOpen(false);
    setDraft(null);
    setActiveLens(null);
  }

  return (
    <>
      <Orb
        occupied={companionConnected ? companionOccupied : null}
        expanded={panelOpen}
        onToggle={() => panelOpen ? closeCompanionPanel() : setPanelOpen(true)}
      />
      <ClusterHeatOverlay rects={clusterHeatRects} />
      <RegionLensSurface key={`region:${roomId}`} adapter={regionAdapter} lenses={lenses} roomId={roomId} token={token}
        authorHandle={currentUser?.handle} readingMode={readingMode} draftScope={webpageDraftScope}
        layoutTick={layoutTick} keptItems={keptItems}
        disabled={composerOpen || imageEditorOpen || !!activeLens || !!reanchorTargetId || panelOpen} onBusyChange={setRegionBusy}
        onAuthRejected={handleAuthRejected} onReact={reactToLens} onReport={reportLensById}
        publish={async (input, anchor) => {
          if (!token) throw new Error("401 Unauthorized");
          const lens = await createLens({ ...input, anchor, roomId, url: canonical, pageTitle: document.title, refs: refsFromBody(input.body) }, token);
          handleLensCreated(lens); return lens;
        }} />
      <ImageAnnotationSurface
        key={roomId}
        lenses={lenses}
        token={token}
        roomId={roomId}
        canonical={canonical}
        readingMode={readingMode}
        layoutTick={layoutTick}
        disabled={composerOpen || regionBusy || !!reanchorTargetId}
        onCreated={handleLensCreated}
        onAuthRejected={handleAuthRejected}
        onEditing={setImageEditorOpen}
        onReact={reactToLens}
        onReport={reportLensById}
        onOpenLens={(id) => setActiveLens(activeStackForLens(id, lenses, clusterableLenses, getRange))}
      />
      {panelOpen && (
        <InfoPanel
          companionControls={{
            selection: selectionAnchor, policy: companionExpressions.policy, setPolicy: companionExpressions.setPolicy,
            muted: companionExpressions.muted, toggleMute: companionExpressions.toggleMute,
            history: companionExpressions.history, seen: companionExpressions.seen,
            onExpression: expression => companionExpressions.sendExpression(wsBridge.send, companionConnected, expression),
            onReplay: companionExpressions.replay, onLocate: locatePoint, onSeen: acknowledgePoint,
            onPreview: fx => companionExpressions.replay({kind:"fx", fx, id:crypto.randomUUID(), userId:currentUser?.userId ?? "local", handle:"you", at:Date.now()}),
            listening: companionExpressions.listening, listeningError: companionExpressions.listeningError,
            onListening: sendListening, audio: companionAudio,
          }}
          total={lenses.length}
          orphanLenses={lenses.filter((l) => orphanIds.has(l.id))}
          currentLens={activeLensStack[activeLensStack.length - 1] ?? null}
          canonical={canonical}
          roomId={roomId}
          reanchorTargetId={reanchorTargetId}
          companionActive={companionActive}
          companionVisibility={companionVisibility}
          companionCount={companionCount}
          companionConnected={companionConnected}
          companionEmojiChoices={COMPANION_EMOJI_CHOICES}
          companionAnnouncement={companionAnnouncement}
          companionMessages={companionMessages}
          currentUserId={currentUser?.userId ?? null}
          onClose={closeCompanionPanel}
          onHideTab={hideTab}
          onFindCompanion={() => joinCompanion(wsBridge.send)}
          onLeaveCompanion={() => { leaveCompanion(wsBridge.send); setPanelOpen(false); }}
          onTossCompanionEmoji={(emoji) => tossCompanionEmoji(wsBridge.send, companionConnected, emoji)}
          onRetryCompanionChat={message => sendCompanionChat(wsBridge.send, companionConnected, message.body, message.clientId)}
          onSendCompanionChat={(body) => sendCompanionChat(wsBridge.send, companionConnected, body)}
          onReport={reportLensById}
          onReanchor={startReanchor}
          onCancelReanchor={() => {
            setReanchorTargetId(null);
            setReanchorError(null);
          }}
          keptItems={keptItems}
          onRemoveKept={async (lensId) => { const next = await removeKept(lensId); setKeptItems(next.items); }}
          onOpenKept={(item) => {
            const local = knownLenses.find((lens) => lens.id === item.lensId && item.roomId === roomId);
            if (local) { setActiveLens(activeStackForLens(local.id, lenses, clusterableLenses, getRange)); setPanelOpen(false); }
            else if (item.url) void openLensSourcePage(item.url, item.lensId);
          }}
          unavailableLensIds={new Set(keptItems.filter((item) => !knownLenses.some((lens) => lens.id === item.lensId)).map((item) => item.lensId))}
        />
      )}
      {draft && !composerOpen && !reanchorTargetId && (
        <CreateButton draft={draft} onClick={() => setComposerOpen(true)} />
      )}
      {reanchorTargetId && draft && (
        <ReanchorConfirm
          draft={draft}
          busy={reanchorBusy}
          error={reanchorError}
          onCancel={() => {
            setReanchorTargetId(null);
            setReanchorError(null);
            setDraft(null);
          }}
          onConfirm={() => void confirmReanchor()}
        />
      )}
      {composerOpen && draft && !reanchorTargetId && (
        <ComposerPanel
          authorHandle={token ? currentUser?.handle : null}
          draft={draft}
          draftScope={authoringSurface.draftScope}
          referenceLenses={lenses}
          knownLenses={knownLenses}
          currentRoomId={roomId}
          unavailableLensIds={unavailableLensIds}
          onReferenceBodyChange={setComposerReferenceBody}
          overlapLenses={draftOverlapLenses}
          onContentStateChange={setComposerHasContent}
          keptItems={keptItems}
          onCancel={() => {
            setComposerOpen(false);
            setComposerHasContent(false);
            setDraft(null);
          }}
          onSubmit={publish}
          onPublished={finishPublish}
        />
      )}
      {activeLens && activeLensStack.length > 0 && (
        <LensCard
          key={activeLens.rootId}
          lenses={activeLensStack}
          clusterCount={activeLensClusterCount}
          currentRoomId={roomId}
          rootAnchorRange={activeLensRange}
          hasAnchor={hasRange}
          onJumpToAnchor={jumpToLensAnchor}
          getRange={getRange}
          onHighlight={highlightEntry}
          onReport={reportLensById}
          onReanchor={startReanchor}
          knownLenses={knownLenses}
          unavailableLensIds={unavailableLensIds}
          resolveReference={resolveReference}
          onFlashLens={(id) => {
            const range = getRange(id);
            if (!range) return;
            if (!rangeIntersectsViewport(range)) scrollRangeIntoView(range);
            flashLensRange(range);
          }}
          origin={{ url: window.location.href, title: document.title }}
          landingOrigin={pendingLanding?.origin}
          onMount={pendingLanding ? undefined : (rect) => triggerBloom(rect, "card-open")}
          onReact={reactToLens}
          keptIds={new Set(keptItems.map((item) => item.lensId))}
          onKeepToggle={toggleKept}
        />
      )}
      {blooms.map((b) => (
        <BloomLayer key={b.id} spec={b.spec} onComplete={() => removeBloom(b.id)} />
      ))}
      <CompanionEmojiLayer bursts={companionActive ? emojiBursts : []} />
      <CompanionExpressionLayer live={companionActive ? companionExpressions.live : []} pointBubble={companionActive ? companionExpressions.pointBubble : null} pointSeenNotice={companionActive ? companionExpressions.pointSeenNotice : null} onLocate={locatePoint} onSeen={acknowledgePoint} onDismissPoint={companionExpressions.dismissPoint} onCloseSeenNotice={companionExpressions.clearPointSeenNotice} returnAvailable={pointReturnAvailable} onReturn={returnFromPoint} />
    </>
  );
}

export function shouldPreserveComposerDraft(composerOpen: boolean, composerHasContent: boolean): boolean {
  return composerOpen && composerHasContent;
}

