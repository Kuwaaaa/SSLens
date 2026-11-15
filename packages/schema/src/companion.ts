import { validPeerFile, type PeerFile } from "./peer";
﻿import { validateLensAnchor, type LensAnchor } from "./index";

export const COMPANION_STICKERS = ["wave", "eye", "spark", "question", "bloom", "here"] as const;
export const COMPANION_FX = ["edge trail", "bloom", "ripple", "scatter", "caption"] as const;
export type EffectsPolicy = "all" | "stickers" | "off";
export type CompanionSticker = { kind: "builtin"; name: typeof COMPANION_STICKERS[number] } | { kind: "image"; name: string; data: string };
export interface CompanionFx {
  primitive: typeof COMPANION_FX[number]; intensity: number; duration: number; size: number;
  origin: "margin" | "selection"; caption: string; anchor?: LensAnchor;
}
export type CompanionExpression =
  | { kind: "sticker"; sticker: CompanionSticker; y: number }
  | { kind: "fx"; fx: CompanionFx }
  | { kind: "point"; anchor: LensAnchor };
export type CompanionExpressionRecord = CompanionExpression & { id: string; userId: string; handle: string; at: number };
export interface ListeningTrack { id: string; url: string; title: string; handle: string; peer?: PeerFile }
export interface CompanionListeningState {
  revision: number; current: ListeningTrack | null; queue: ListeningTrack[];
  playing: boolean; position: number; updatedAt: number;
}
export type ListeningCommand =
  | { action: "add"; url: string; title: string }
  | { action: "add-peer"; peer: PeerFile; title: string }
  | { action: "play" | "pause" | "skip"; revision: number };
export const EMPTY_LISTENING: CompanionListeningState = { revision: 0, current: null, queue: [], playing: false, position: 0, updatedAt: 0 };
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const bounded = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;

export function validatePointAnchor(input: unknown): LensAnchor | null {
  if (!object(input) || input.kind !== undefined) return null;
  const anchor = validateLensAnchor(input);
  return anchor?.quote?.exact && anchor.quote.exact.length <= 2000 ? anchor : null;
}

// Inspect static WebP headers on both sides; never relay arbitrary SVG or remote images.
export function validateCompanionSticker(input: unknown): CompanionSticker | null {
  if (!object(input)) return null;
  if (input.kind === "builtin" && COMPANION_STICKERS.includes(input.name as typeof COMPANION_STICKERS[number])) return { kind: "builtin", name: input.name as typeof COMPANION_STICKERS[number] };
  if (input.kind !== "image" || typeof input.name !== "string" || !input.name.trim() || input.name.length > 48 || typeof input.data !== "string") return null;
  const prefix = "data:image/webp;base64,";
  if (!input.data.startsWith(prefix)) return null;
  const payload = input.data.slice(prefix.length);
  if (payload.length > 136536 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  let bytes: string;
  try { bytes = atob(payload); } catch { return null; }
  if (bytes.length > 100 * 1024 || bytes.length < 30 || bytes.slice(0, 4) !== "RIFF" || bytes.slice(8, 12) !== "WEBP") return null;
  const u32 = (i: number) => (bytes.charCodeAt(i) | bytes.charCodeAt(i+1) << 8 | bytes.charCodeAt(i+2) << 16 | bytes.charCodeAt(i+3) << 24) >>> 0;
  const u24 = (i: number) => bytes.charCodeAt(i) | bytes.charCodeAt(i+1) << 8 | bytes.charCodeAt(i+2) << 16;
  if (u32(4) + 8 !== bytes.length) return null;
  let width = 0, height = 0, frame = false;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.slice(offset, offset + 4), length = u32(offset + 4), p = offset + 8;
    if (p + length > bytes.length || kind === "ANIM" || kind === "ANMF") return null;
    if (kind === "VP8X") {
      if (length < 10 || (bytes.charCodeAt(p) & 2)) return null;
      width = u24(p + 4) + 1; height = u24(p + 7) + 1;
    } else if (kind === "VP8L") {
      if (length < 5 || bytes.charCodeAt(p) !== 0x2f) return null;
      const bits = u32(p + 1);
      width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; frame = true;
    } else if (kind === "VP8 ") {
      if (length < 10 || bytes.slice(p + 3, p + 6) !== "\x9d\x01\x2a") return null;
      width = (bytes.charCodeAt(p+6) | bytes.charCodeAt(p+7) << 8) & 0x3fff;
      height = (bytes.charCodeAt(p+8) | bytes.charCodeAt(p+9) << 8) & 0x3fff; frame = true;
    }
    if (width > 256 || height > 256) return null;
    offset = p + length + (length % 2);
  }
  return frame && width > 0 && height > 0 ? { kind: "image", name: input.name.trim(), data: input.data } : null;
}
export function validateCompanionFx(input: unknown): CompanionFx | null {
  if (!object(input) || !COMPANION_FX.includes(input.primitive as typeof COMPANION_FX[number]) || !bounded(input.intensity, 10, 100) || !bounded(input.duration, 600, 3000) || !bounded(input.size, 32, 160) || !["margin", "selection"].includes(String(input.origin)) || typeof input.caption !== "string" || input.caption.length > 24) return null;
  const anchor = input.origin === "selection" ? validatePointAnchor(input.anchor) : null;
  if (input.origin === "selection" && !anchor) return null;
  return { primitive: input.primitive as CompanionFx["primitive"], intensity: input.intensity, duration: input.duration, size: input.size, origin: input.origin as CompanionFx["origin"], caption: input.caption, ...(anchor ? { anchor } : {}) };
}
export function validateCompanionExpression(input: unknown): CompanionExpression | null {
  if (!object(input)) return null;
  if (input.kind === "sticker") { const sticker = validateCompanionSticker(input.sticker); return sticker && bounded(input.y, .12, .88) ? { kind: "sticker", sticker, y: input.y } : null; }
  if (input.kind === "fx") { const fx = validateCompanionFx(input.fx); return fx ? { kind: "fx", fx } : null; }
  if (input.kind === "point") { const anchor = validatePointAnchor(input.anchor); return anchor ? { kind: "point", anchor } : null; }
  return null;
}
export function validateExpressionRecord(input: unknown): CompanionExpressionRecord | null {
  if (!object(input) || typeof input.id !== "string" || input.id.length > 100 || typeof input.userId !== "string" || typeof input.handle !== "string" || !bounded(input.at, 0, Number.MAX_SAFE_INTEGER)) return null;
  const expression = validateCompanionExpression(input);
  return expression ? { ...expression, id: input.id, userId: input.userId, handle: input.handle.slice(0, 64), at: input.at } : null;
}
export function directAudioUrl(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 2048) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || !/\.(mp3|ogg|wav|m4a|aac|webm|opus|flac)$/i.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}
export function validateListeningCommand(input: unknown): ListeningCommand | null {
  if (!object(input)) return null;
  if (input.action === "add-peer") return validPeerFile(input.peer) && typeof input.title === "string" && !!input.title.trim() && input.title.length <= 100 ? { action: "add-peer", peer: {digest:input.peer.digest,size:input.peer.size,mime:input.peer.mime,source:input.peer.source}, title: input.title.trim() } : null;
  if (input.action === "add") { const url = directAudioUrl(input.url); return url && typeof input.title === "string" && input.title.trim().length > 0 && input.title.length <= 100 ? { action: "add", url, title: input.title.trim() } : null; }
  return ["play", "pause", "skip"].includes(String(input.action)) && bounded(input.revision, 0, Number.MAX_SAFE_INTEGER) && Number.isInteger(input.revision) ? { action: input.action as "play" | "pause" | "skip", revision: input.revision } : null;
}
export function validateListeningState(input: unknown): CompanionListeningState | null {
  if (!object(input) || !bounded(input.revision, 0, Number.MAX_SAFE_INTEGER) || !bounded(input.position, 0, 86400) || !bounded(input.updatedAt, 0, Number.MAX_SAFE_INTEGER) || typeof input.playing !== "boolean" || !Array.isArray(input.queue) || input.queue.length > 20) return null;
  const track = (x: unknown): x is ListeningTrack => object(x) && typeof x.id === "string" && typeof x.title === "string" && x.title.length <= 100 && typeof x.handle === "string" && (x.peer ? validPeerFile(x.peer) && x.url === "" && x.handle === "" : !!directAudioUrl(x.url));
  if (input.current !== null && !track(input.current) || !input.queue.every(track)) return null;
  return input as unknown as CompanionListeningState;
}
export function listeningPosition(state: CompanionListeningState, serverNow: number): number {
  return Math.min(86400, Math.max(0, state.position + (state.playing ? (serverNow - state.updatedAt) / 1000 : 0)));
}
export function allowsCompanionEffect(policy: EffectsPolicy, kind: "sticker" | "fx" | "point"): boolean {
  return policy === "all" || policy === "stickers" && kind === "sticker";
}
/** Omitted visibility preserves the legacy visible join. Invalid values reject the join. */
export function validateCompanionVisibility(value: unknown): "lurk" | "visible" | null {
  return value === undefined ? "visible" : value === "lurk" || value === "visible" ? value : null;
}

