import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Lens } from "@lumen/schema";
import { fetchLensById } from "../../shared/api-proxy";
import { tokenizeComposerBody } from "./editing";
import { mergeReferenceLenses, ReferenceLookup } from "./references";

interface ReferenceLookupInput {
  token: string | null;
  roomId: string;
  knownLenses: Lens[];
  referenceBodies: string[];
}
export function useLensReferenceLookup({ token, roomId, knownLenses: roomLenses, referenceBodies }: ReferenceLookupInput) {
  const lookup = useMemo(() => new ReferenceLookup(id => token ? fetchLensById(id, token) : Promise.resolve(null)), [roomId, token]);
  const currentLookup = useRef(lookup);
  currentLookup.current = lookup;
  const state = useSyncExternalStore(lookup.subscribe, lookup.snapshot, lookup.snapshot);
  const knownLenses = useMemo(() => mergeReferenceLenses(roomLenses, state.external), [roomLenses, state.external]);
  const ids = [...new Set(referenceBodies.flatMap(body => tokenizeComposerBody(body).filter(ref => ref.kind === "lens").map(ref => ref.value)))];
  const scanKey = ids.join("\u0000");
  const knownKey = roomLenses.map(lens => lens.id).join("\u0000");
  useEffect(() => {
    if (!token) return;
    const known = new Set(knownLenses.map(lens => lens.id));
    for (const id of ids) if (!known.has(id) && !state.unavailable.has(id)) void lookup.lookup(id).catch(() => {});
    // Scan sources change independently of fetched candidates. Do not recursively scan fetched bodies.
  }, [lookup, token, scanKey, knownKey]);
  const resolveReference = useCallback(async (id: string) => {
    if (currentLookup.current !== lookup) return null;
    const known = knownLenses.find(lens => lens.id === id);
    if (known) { lookup.clearStatus(); return known; }
    const lens = token ? await lookup.resolve(id) : null;
    return currentLookup.current === lookup ? lens : null;
  }, [knownLenses, token, lookup]);
  const unavailableLensIds = useMemo(() => {
    const known = new Set(knownLenses.map(lens => lens.id));
    return new Set([...state.unavailable].filter(id => !known.has(id)));
  }, [state.unavailable, knownLenses]);
  return { knownLenses, unavailableLensIds, status: state.status, resolveReference };
}
