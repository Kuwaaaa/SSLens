import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lens } from "@lumen/schema";

import { fetchLensById } from "../../shared/api-proxy";
import { refsFromBody } from "../lens-model";
import type { ActiveLensStack } from "../types";
import { lensesForActiveStack } from "./active-stack";

interface ReferenceLookupInput {
  token: string | null;
  roomId: string;
  lenses: Lens[];
  clusterableLenses: Lens[];
  activeLens: ActiveLensStack | null;
  getRange: (id: string) => Range | null;
  composerBody?: string;
}

export function useLensReferenceLookup({
  token,
  roomId,
  lenses,
  clusterableLenses,
  activeLens,
  getRange,
  composerBody = "",
}: ReferenceLookupInput) {
  const [externalLenses, setExternalLenses] = useState<Lens[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [unavailableLensIds, setUnavailableLensIds] = useState<Set<string>>(new Set());
  const requestId = useRef(0);
  const prefetchingIds = useRef(new Set<string>());
  const failedPrefetchIds = useRef(new Set<string>());
  const prefetchContext = useRef("");
  const knownLenses = useMemo(() => [...lenses, ...externalLenses], [lenses, externalLenses]);
  const activeStackLenses = lensesForActiveStack(activeLens, knownLenses);
  const referencedLensIds = [...new Set([...activeStackLenses.map((lens) => lens.body), composerBody].flatMap((body) =>
    refsFromBody(body)
      .filter((ref) => ref.kind === "lens")
      .map((ref) => ref.target),
  ))];
  const referencedLensKey = referencedLensIds.join("\u0000");

  useEffect(() => {
    requestId.current += 1;
    prefetchContext.current = `${roomId}\u0000${token ?? ""}`;
    prefetchingIds.current.clear();
    failedPrefetchIds.current.clear();
    setExternalLenses([]);
    setUnavailableLensIds(new Set());
    setStatus(null);
  }, [roomId, token]);

  useEffect(() => {
    if (!token || referencedLensIds.length === 0) return;
    const context = `${roomId}\u0000${token}`;
    const knownIds = new Set(knownLenses.map((lens) => lens.id));

    for (const id of referencedLensIds) {
      if (knownIds.has(id) || prefetchingIds.current.has(id) || failedPrefetchIds.current.has(id)) continue;
      prefetchingIds.current.add(id);
      void fetchLensById(id, token)
        .then((lens) => {
          if (prefetchContext.current !== context) return;
          if (!lens) {
            failedPrefetchIds.current.add(id);
            setUnavailableLensIds((current) => new Set(current).add(id));
            return;
          }
          setExternalLenses((current) => [
            ...current.filter((item) => item.id !== lens.id),
            lens,
          ]);
        })
        .catch(() => {
          if (prefetchContext.current === context) failedPrefetchIds.current.add(id);
        })
        .finally(() => prefetchingIds.current.delete(id));
    }
  }, [token, roomId, referencedLensKey, knownLenses]);

  const resolveReference = useCallback(async (id: string): Promise<Lens | null> => {
    const request = ++requestId.current;
    const known = knownLenses.find((lens) => lens.id === id);
    if (known) {
      setStatus(null);
      return known;
    }
    if (!token) return null;
    failedPrefetchIds.current.delete(id);
    setStatus("Loading referenced Lens...");
    try {
      const lens = await fetchLensById(id, token);
      if (request !== requestId.current) return null;
      if (!lens) {
        setUnavailableLensIds((current) => new Set(current).add(id));
        setStatus(null);
        return null;
      }
      setExternalLenses((current) => [...current.filter((item) => item.id !== id), lens]);
      setStatus(null);
      return lens;
    } catch (error) {
      if (request === requestId.current) {
        setStatus(error instanceof Error && error.message.includes("429")
          ? "Too many lookups; try again shortly."
          : "Could not load the referenced Lens.");
      }
      return null;
    }
  }, [token, knownLenses]);

  return { knownLenses, unavailableLensIds, status, resolveReference };
}
