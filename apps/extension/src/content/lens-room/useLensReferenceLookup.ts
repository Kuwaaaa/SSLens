import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Lens } from "@lumen/schema";

import { fetchLensById } from "../../shared/api-proxy";
import type { ActiveLensStack } from "../types";
import { openReferencedLensStack } from "./active-stack";

interface ReferenceLookupInput {
  token: string | null;
  roomId: string;
  lenses: Lens[];
  clusterableLenses: Lens[];
  getRange: (id: string) => Range | null;
  setActiveLens: Dispatch<SetStateAction<ActiveLensStack | null>>;
}

export function useLensReferenceLookup({
  token,
  roomId,
  lenses,
  clusterableLenses,
  getRange,
  setActiveLens,
}: ReferenceLookupInput) {
  const [externalLenses, setExternalLenses] = useState<Lens[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const requestId = useRef(0);
  const knownLenses = useMemo(() => [...lenses, ...externalLenses], [lenses, externalLenses]);

  useEffect(() => {
    requestId.current += 1;
    setExternalLenses([]);
    setStatus(null);
  }, [roomId, token]);

  const openReference = useCallback(async (id: string) => {
    const request = ++requestId.current;
    const known = knownLenses.find((lens) => lens.id === id);
    if (known) {
      setStatus(null);
      setActiveLens((current) => openReferencedLensStack(current, id, knownLenses, clusterableLenses, getRange));
      return;
    }
    if (!token) return;
    setStatus("Loading referenced Lens...");
    try {
      const lens = await fetchLensById(id, token);
      if (request !== requestId.current) return;
      if (!lens) {
        setStatus("Referenced Lens is unavailable or has been removed.");
        return;
      }
      setExternalLenses((current) => [...current.filter((item) => item.id !== id), lens]);
      setActiveLens((current) => openReferencedLensStack(current, id, [...knownLenses, lens], clusterableLenses, getRange));
      setStatus(null);
    } catch (error) {
      if (request === requestId.current) {
        setStatus(error instanceof Error && error.message.includes("429")
          ? "Too many lookups; try again shortly."
          : "Could not load the referenced Lens.");
      }
    }
  }, [token, knownLenses, clusterableLenses, getRange, setActiveLens]);

  return { knownLenses, status, openReference };
}
