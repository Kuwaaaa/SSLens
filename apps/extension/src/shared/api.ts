import type { Lens, LensAnchor, LensType, PdfDocumentTarget, ReactionKind } from "@lumen/schema";
import { API_BASE } from "./config";

export interface RedeemResult {
  userId: string;
  handle: string;
  token: string;
}

export async function redeem(handle: string, code?: string): Promise<RedeemResult> {
  const res = await fetch(`${API_BASE}/api/redeem`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle, ...(code?.trim() ? { code: code.trim() } : {}) }),
  });
  if (!res.ok) {
    const txt = await res.text();
    let message = txt;
    try {
      const parsed = JSON.parse(txt) as { error?: string };
      message = parsed.error ?? txt;
    } catch {
      // Keep the raw response text.
    }
    throw new Error(`redeem ${res.status}: ${message}`);
  }
  return (await res.json()) as RedeemResult;
}

export async function fetchLensesForRoom(roomId: string, token: string): Promise<Lens[]> {
  const res = await fetch(`${API_BASE}/api/lenses?room=${roomId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`fetchLenses ${res.status}`);
  const data = (await res.json()) as { lenses: Lens[] };
  return data.lenses;
}

export async function fetchLensById(lensId: string, token: string): Promise<Lens | null> {
  const res = await fetch(API_BASE + "/api/lenses/" + encodeURIComponent(lensId), {
    headers: { Authorization: "Bearer " + token },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("fetchLensById " + res.status);
  const data = (await res.json()) as { lens: Lens };
  return data.lens;
}

export interface CreateLensInput {
  roomId: string;
  url?: string;
  target?: PdfDocumentTarget;
  pageTitle?: string;
  type: LensType;
  body: string;
  anchor: LensAnchor;
  imageAnnotation?: import("@lumen/schema").ImageAnnotation;
  tags?: string[];
  refs?: unknown[];
  anonymous?: boolean;
}

export async function createLens(input: CreateLensInput, token: string): Promise<Lens> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${API_BASE}/api/lenses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`createLens ${res.status}: ${txt}`);
    }
    const data = (await res.json()) as { lens: Lens };
    return data.lens;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Lens publish request timed out. Your draft is kept.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function updateLensAnchor(
  lensId: string,
  anchor: LensAnchor,
  token: string,
): Promise<Lens> {
  const res = await fetch(`${API_BASE}/api/lenses/${encodeURIComponent(lensId)}/anchor`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ anchor }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`updateLensAnchor ${res.status}: ${txt}`);
  }
  const data = (await res.json()) as { lens: Lens };
  return data.lens;
}

export interface DeleteLensResult {
  lensId: string;
  deleted: boolean;
}

export async function deleteLens(lensId: string, token: string): Promise<DeleteLensResult> {
  const res = await fetch(`${API_BASE}/api/lenses/${encodeURIComponent(lensId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`deleteLens ${res.status}: ${txt}`);
  }
  return (await res.json()) as DeleteLensResult;
}

export interface ReactionResult {
  lensId: string;
  kind: ReactionKind;
  selected: boolean;
  reactions: Partial<Record<ReactionKind, number>>;
  myReactions: ReactionKind[];
}

export async function toggleReaction(
  lensId: string,
  kind: ReactionKind,
  token: string,
): Promise<ReactionResult> {
  const res = await fetch(`${API_BASE}/api/reactions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ lensId, kind }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`toggleReaction ${res.status}: ${txt}`);
  }
  return (await res.json()) as ReactionResult;
}

export interface ReportResult {
  reportId: string;
  lensId: string;
}

export async function reportLens(lensId: string, token: string): Promise<ReportResult> {
  const res = await fetch(`${API_BASE}/api/reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ lensId, reason: "user_report" }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`reportLens ${res.status}: ${txt}`);
  }
  return (await res.json()) as ReportResult;
}
