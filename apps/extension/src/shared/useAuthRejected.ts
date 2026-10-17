import { useCallback } from "react";
import { logoutIfCurrent } from "./storage";

/** Capture the request identity; storage listeners own local identity updates. */
export function useAuthRejected(token: string | null) {
  return useCallback(async () => { await logoutIfCurrent(token); }, [token]);
}
