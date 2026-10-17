import { useCallback, useEffect, useRef, useState } from "react";
import type { Lens, LensAnchor, ReactionKind, PdfDocumentTarget } from "@lumen/schema";
import { createLens, fetchLensById, fetchLensesForRoom, reportLens, toggleReaction, updateLensAnchor } from "../../shared/api-proxy";
import { refsFromBody } from "../../content/lens-model";
import { applyReactionResult, applyReactionUpdate } from "../../content/lens-room/lens-events";
import { useWsBridge } from "../../content/ws/useWsBridge";

interface Input { token: string | null; enabled: boolean; target: PdfDocumentTarget | null; roomId: string | null }
interface PublishInput { type: "quick"; body: string; tags: string[]; anonymous: boolean }

/** PDF room orchestration. No selection DOM, renderer or Companion state. */
export function usePdfRoom({ token, enabled, target, roomId }: Input) {
  const [lenses, setLenses] = useState<Lens[]>([]);
  const targetId = target?.documentId ?? "";
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const live = useRef(false);
  const session = useRef(0);
  const fullFlight = useRef<Promise<void> | null>(null);
  const deltas = useRef<Array<(items: Lens[]) => Lens[]>>([]);
  const revisions = useRef(new Map<string, number>());
  const bootstrap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionCounts = useRef(new Map<string, Partial<Record<ReactionKind, number>>>());
  function change(update: (items: Lens[]) => Lens[]) {
    if (fullFlight.current) deltas.current.push(update);
    setLenses(update);
  }
  function upsert(lens: Lens) {
    if (!target || !roomId || lens.target?.documentId !== target.documentId || lens.roomId !== roomId) return;
    const counts = reactionCounts.current.get(lens.id);
    change(items => {
      const next = [...items.filter(item => item.id !== lens.id), lens].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      return counts ? applyReactionUpdate(next, lens.id, counts) : next;
    });
  }
  const refresh = useCallback((): Promise<void> => {
    if (!token || !enabled || !live.current || !target || !roomId) return Promise.resolve();
    if (fullFlight.current) return fullFlight.current;
    const request = ++generation.current;
    deltas.current = []; setLoading(true);
    const operation = (async () => {
      try {
        const next = await fetchLensesForRoom(roomId, token);
        if (live.current && request === generation.current) {
          // Preserve changes arriving during this snapshot request.
          const merged = deltas.current.reduce((items, update) => update(items), next.filter(lens => lens.target?.documentId === target.documentId));
          setLenses(merged); setError(null);
        }
      } catch (err) {
        if (live.current && request === generation.current) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (request === generation.current) { fullFlight.current = null; deltas.current = []; setLoading(false); }
      }
    })();
    fullFlight.current = operation;
    return operation;
  }, [enabled, token, roomId, targetId]);
  useEffect(() => {
    session.current++;
    live.current = enabled;
    if (enabled) bootstrap.current = setTimeout(() => { bootstrap.current = null; void refresh(); }, 1500);
    else { generation.current++; fullFlight.current = null; setLenses([]); setError(null); setLoading(false); }
    return () => {
      if (bootstrap.current !== null) clearTimeout(bootstrap.current); bootstrap.current = null;
      live.current = false; generation.current++; session.current++; fullFlight.current = null;
      deltas.current = []; revisions.current.clear(); reactionCounts.current.clear();
    };
  }, [enabled, refresh]);
  async function refreshOne(id: string) {
    if (!token || !enabled || !live.current) return;
    if (!target || !roomId) return;
    const epoch = session.current, revision = (revisions.current.get(id) ?? 0) + 1;
    revisions.current.set(id, revision);
    try {
      // Only this Lens is fetched, with this viewer's personal flags.
      const lens = await fetchLensById(id, token);
      if (!live.current || epoch !== session.current || revisions.current.get(id) !== revision) return;
      if (lens) upsert(lens); else change(items => items.filter(item => item.id !== id));
    } catch (err) { if (live.current && epoch === session.current) setError(String(err)); }
  }
  const { connected } = useWsBridge({ token, roomId: roomId ?? "", disabled: !enabled || !roomId,
    onOpen: () => {
      // Subscribe first, then snapshot. HTTP fallback still works if WS is unavailable.
      if (bootstrap.current !== null) clearTimeout(bootstrap.current); bootstrap.current = null;
      void refresh();
    },
    onMessage: message => {
      if (["lens_created", "lens_anchor_updated"].includes(message.type)) {
        const lens = message.lens as { id?: unknown } | undefined;
        if (lens && typeof lens.id === "string") void refreshOne(lens.id);
      }
      if (message.type === "lens_deleted" && typeof message.lensId === "string") {
        const id = message.lensId;
        revisions.current.set(id, (revisions.current.get(id) ?? 0) + 1);
        reactionCounts.current.delete(id);
        change(items => items.filter(item => item.id !== id));
      }
      if (message.type === "reaction_updated" && typeof message.lensId === "string" && message.reactions && typeof message.reactions === "object") {
        const id = message.lensId, counts = message.reactions as Partial<Record<ReactionKind, number>>;
        reactionCounts.current.set(id, counts);
        change(items => applyReactionUpdate(items, id, counts));
      }
    },
  });
  function requireToken() {
    if (!token || !enabled || !live.current || !target || !roomId) throw new Error("Lens is still preparing or public Lens is not enabled.");
    return token;
  }
  return {
    lenses, error, loading, connected, refresh,
    async publish(input: PublishInput, anchor: LensAnchor) {
      const activeTarget = target;
      const activeRoomId = roomId;
      const epoch = session.current;
      requireToken();
      if (!activeTarget || !activeRoomId) throw new Error("Lens is still preparing.");
      const lens = await createLens({ ...input, tags: [], anchor, target: activeTarget, roomId: activeRoomId, pageTitle: "PDF document", refs: refsFromBody(input.body) }, requireToken());
      if (live.current && epoch === session.current) { revisions.current.set(lens.id, (revisions.current.get(lens.id) ?? 0) + 1); upsert(lens); }
      return lens;
    },
    async reanchor(lensId: string, anchor: LensAnchor) {
      const epoch = session.current;
      const lens = await updateLensAnchor(lensId, anchor, requireToken());
      if (live.current && epoch === session.current) { revisions.current.set(lens.id, (revisions.current.get(lens.id) ?? 0) + 1); upsert(lens); }
    },
    async react(lensId: string, kind: ReactionKind) {
      const epoch = session.current;
      const result = await toggleReaction(lensId, kind, requireToken());
      if (live.current && epoch === session.current) { reactionCounts.current.set(result.lensId, result.reactions); change(current => applyReactionResult(current, result)); }
    },
    async report(lensId: string) { await reportLens(lensId, requireToken()); },
  };
}
