import { validateRegionAnchor, type RegionAnchor } from "./region";
export { validateRegionAnchor, type RegionAnchor, type RegionRect } from "./region";
import { validateImageAnnotation, validateImageIdentity, type ImageAnnotation, type ImageIdentity } from "./image-annotation";
export * from "./image-annotation";

export type LensType = "quick" | "fun" | "question" | "poll" | "knowledge" | "challenge" | "spoiler";
export const LENS_TYPES = ["quick", "fun", "question", "poll", "knowledge", "challenge", "spoiler"] as const;

// Free-form tag. Conventional categories:
//   topic:   "training", "debugging", "startup", "math", ...
//   mood:    "serious", "joke", "hot-take", "confused"
//   quality: "featured" (set by curator)
// Reading modes filter against tag presence/absence client-side.
export type LensTag = string;

export const REACTION_KINDS = [
  "\u{1F44D}", "\u{1F44E}", "\u2764\uFE0F", "\u{1F525}", "\u{1F970}", "\u{1F44F}", "\u{1F602}", "\u{1F601}",
  "\u{1F914}", "\u{1F92F}", "\u{1F631}", "\u{1F92C}", "\u{1F622}", "\u{1F389}", "\u{1F929}", "\u{1F92E}",
  "\u{1F4A9}", "\u{1F64F}", "\u{1F44C}", "\u{1F54A}\uFE0F", "\u{1F921}", "\u{1F971}", "\u{1F974}", "\u{1F60D}",
  "\u{1F433}", "\u2764\uFE0F\u200D\u{1F525}", "\u{1F31A}", "\u{1F32D}", "\u{1F4AF}", "\u{1F923}", "\u26A1", "\u{1F34C}",
  "\u{1F3C6}", "\u{1F494}", "\u{1F928}", "\u{1F610}", "\u{1F353}", "\u{1F37E}", "\u{1F48B}", "\u{1F608}",
  "\u{1F634}", "\u{1F62D}", "\u{1F913}", "\u{1F47B}", "\u{1F468}\u200D\u{1F4BB}", "\u{1F440}", "\u{1F383}", "\u{1F648}",
  "\u{1F607}", "\u{1F628}", "\u{1F91D}", "\u270D\uFE0F", "\u{1F917}", "\u{1FAE1}", "\u{1F5FF}", "\u{1F192}",
] as const;

export type ReactionKind = (typeof REACTION_KINDS)[number];

// User's declaration of how much social signal they want right now.
//   quiet     - minimal markers; only featured + saved + author=friend show
//   full      - show everything
export type ReadingMode = "quiet" | "full";

// A Lens body can cite other Lens or external URLs via [[lens:id]] / [[url:...]].
// LensRef is the parsed representation extracted from body at render time
// or stored alongside for fast lookup.
export interface LensRef {
  kind: "url" | "lens";
  target: string;       // URL string for kind=url; lens id for kind=lens
  label?: string;       // optional display override
}

export interface PdfDocumentTarget {
  kind: "pdf-document";
  documentId: string;
  pageCount: number;
  sourceUrl?: string;
}

export interface PdfPageAnchor {
  version: 1;
  normalizationVersion: 1;
  coordinateSpace: "pdf-user-space";
  pageIndex: number;
  textPosition: { start: number; end: number };
  rects: Array<{ x: number; y: number; width: number; height: number }>;
}

export interface LensAnchor {
  kind?: "pdf-document" | "image-annotation" | "region";
  region?: RegionAnchor;
  image?: ImageIdentity;
  pdf?: PdfPageAnchor;
  quote: {
    exact: string;
    prefix?: string;
    suffix?: string;
  };
  position?: {
    start: number;
    end: number;
  };
  domRange?: Record<string, unknown>;
}

export interface CreateLensInput {
  roomId: string;
  url?: string;
  target?: PdfDocumentTarget;
  pageTitle?: string;
  type: LensType;
  body: string;
  anchor: LensAnchor;
  imageAnnotation?: ImageAnnotation;
  tags?: string[];
  refs?: LensRef[];
  anonymous?: boolean;
}

const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 40;
const MAX_REFS = 32;
const MAX_REF_TARGET_LENGTH = 2048;
const MAX_REF_LABEL_LENGTH = 80;
const MAX_QUOTE_LENGTH = 4096;

function isObject(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}

function isLensType(input: unknown): input is LensType {
  return typeof input === "string" && (LENS_TYPES as readonly string[]).includes(input);
}

function cleanOptionalString(input: unknown, max: number): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > max) return undefined;
  return trimmed;
}

function isHttpUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function validatePosition(input: unknown): LensAnchor["position"] | undefined {
  if (!isObject(input)) return undefined;
  const start = input.start;
  const end = input.end;
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return undefined;
  if (start < 0 || end < start) return undefined;
  return { start, end };
}

export function validatePdfTarget(input: unknown): PdfDocumentTarget | null {
  if (!isObject(input) || input.kind !== "pdf-document") return null;
  if (typeof input.documentId !== "string" || !/^[a-f0-9]{64}$/.test(input.documentId)) return null;
  if (!Number.isSafeInteger(input.pageCount) || (input.pageCount as number) < 1) return null;
  let sourceUrl: string | undefined;
  if (input.sourceUrl !== undefined) {
    if (typeof input.sourceUrl !== "string" || input.sourceUrl.length > 2048 || !isHttpUrl(input.sourceUrl)) return null;
    const url = new URL(input.sourceUrl);
    if (url.username || url.password || url.search || url.hash) return null;
    sourceUrl = url.href;
  }
  return { kind: "pdf-document", documentId: input.documentId, pageCount: input.pageCount as number, ...(sourceUrl ? { sourceUrl } : {}) };
}

function validatePdfPageAnchor(input: unknown): PdfPageAnchor | null {
  if (!isObject(input) || input.version !== 1 || input.normalizationVersion !== 1 || input.coordinateSpace !== "pdf-user-space") return null;
  if (!Number.isSafeInteger(input.pageIndex) || (input.pageIndex as number) < 0) return null;
  const textPosition = validatePosition(input.textPosition);
  if (!textPosition || textPosition.end <= textPosition.start || textPosition.end > 10_000_000) return null;
  if (!Array.isArray(input.rects) || !input.rects.length || input.rects.length > 256) return null;
  const rects: PdfPageAnchor["rects"] = [];
  for (const rect of input.rects) {
    if (!isObject(rect)) return null;
    if (![rect.x, rect.y, rect.width, rect.height].every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1_000_000)) return null;
    if ((rect.width as number) <= 0 || (rect.height as number) <= 0) return null;
    rects.push({ x: rect.x as number, y: rect.y as number, width: rect.width as number, height: rect.height as number });
  }
  return { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: input.pageIndex as number, textPosition, rects };
}

export function validateLensAnchor(input: unknown): LensAnchor | null {
  if (isObject(input) && input.kind === "region") {
    const region = validateRegionAnchor(input.region);
    if (!region || input.pdf !== undefined || input.image !== undefined || input.position !== undefined || input.domRange !== undefined) return null;
    // Display label only: region anchors never claim to quote readable text.
    return { kind: "region", region, quote: { exact: region.target.kind === "pdf-page" ? `Page ${region.target.pageIndex + 1} region` : "Page region" } };
  }
  if (isObject(input) && input.region !== undefined) return null;
  if (isObject(input) && input.kind === "image-annotation") {
    const image = validateImageIdentity(input.image);
    if (!image || input.pdf !== undefined || input.position !== undefined) return null;
    // quote is a backwards-compatible display label, never a text selector.
    return { kind: "image-annotation", image, quote: { exact: image.alt || "Image annotation" } };
  }
  if (!isObject(input) || !isObject(input.quote)) return null;
  const exact = cleanOptionalString(input.quote.exact, MAX_QUOTE_LENGTH);
  if (!exact) return null;

  const anchor: LensAnchor = {
    quote: { exact },
  };
  // PDF context is an exact normalized-text slice, including boundary spaces.
  // Keep the legacy webpage cleaner unchanged.
  if (input.kind === "pdf-document" && [input.quote.prefix, input.quote.suffix].some(
    value => value !== undefined && (typeof value !== "string" || value.length > 512),
  )) return null;
  const prefix = input.kind === "pdf-document" ? input.quote.prefix as string | undefined : cleanOptionalString(input.quote.prefix, 512);
  const suffix = input.kind === "pdf-document" ? input.quote.suffix as string | undefined : cleanOptionalString(input.quote.suffix, 512);
  if (prefix) anchor.quote.prefix = prefix;
  if (suffix) anchor.quote.suffix = suffix;

  if (input.kind !== undefined && input.kind !== "pdf-document") return null;
  if (input.kind === "pdf-document") {
    const pdf = validatePdfPageAnchor(input.pdf);
    if (!pdf || pdf.textPosition.end - pdf.textPosition.start !== exact.length || input.quote.exact !== exact) return null;
    anchor.kind = "pdf-document";
    anchor.pdf = pdf;
  } else if (input.pdf !== undefined) return null;

  const position = validatePosition(input.position);
  if (position) anchor.position = position;

  return anchor;
}

export function validateLensTags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const tag of input) {
    const cleaned = cleanOptionalString(tag, MAX_TAG_LENGTH);
    if (!cleaned || out.includes(cleaned)) continue;
    out.push(cleaned);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export function validateLensRefs(input: unknown): LensRef[] {
  if (!Array.isArray(input)) return [];
  const out: LensRef[] = [];
  for (const ref of input) {
    if (!isObject(ref)) continue;
    const kind = ref.kind === "lens" || ref.kind === "url" ? ref.kind : null;
    const target = cleanOptionalString(ref.target, MAX_REF_TARGET_LENGTH);
    if (!kind || !target) continue;
    if (kind === "url" && !isHttpUrl(target)) continue;
    const label = cleanOptionalString(ref.label, MAX_REF_LABEL_LENGTH);
    out.push({ kind, target, ...(label ? { label } : {}) });
    if (out.length >= MAX_REFS) break;
  }
  return out;
}

export function validateCreateLensInput(input: unknown): CreateLensInput | null {
  if (!isObject(input)) return null;
  if (typeof input.roomId !== "string" || !/^[a-f0-9]{64}$/.test(input.roomId)) return null;
  const target = input.target === undefined ? undefined : validatePdfTarget(input.target);
  if (target === null) return null;
  if (!target && (typeof input.url !== "string" || !isHttpUrl(input.url))) return null;
  if (target && input.url !== undefined) return null;
  if (!isLensType(input.type)) return null;
  if (typeof input.body !== "string" || !input.body.trim() || input.body.length > 4096) return null;
  const anchor = validateLensAnchor(input.anchor);
  if (!anchor) return null;
  if (!anchorMatchesTarget(anchor, target ?? undefined)) return null;

  const imageAnnotation = input.imageAnnotation === undefined ? undefined : validateImageAnnotation(input.imageAnnotation);
  if (anchor.kind === "image-annotation" ? !imageAnnotation : imageAnnotation !== undefined) return null;

  return {
    ...(imageAnnotation ? { imageAnnotation } : {}),
    roomId: input.roomId,
    ...(target ? { target } : { url: input.url as string }),
    ...(cleanOptionalString(input.pageTitle, 256) ? { pageTitle: cleanOptionalString(input.pageTitle, 256) } : {}),
    type: input.type,
    body: input.body,
    anchor,
    tags: validateLensTags(input.tags),
    refs: validateLensRefs(input.refs),
    anonymous: input.anonymous === true,
  };
}

export interface SkillLink {
  skillId: string;
  label: string;
  confidence: number;
  source: "official" | "ai_suggested" | "user";
}

// Lens body is Markdown. [[lens:id]] and [[url:...]] are the inline ref syntaxes.
export interface LensContent {
  title?: string;
  body: string;
  emoji?: string;
  question?: string;
  options?: string[];
  concept?: string;
  challenge?: string;
}

export interface LensAuthor {
  id: string;
  handle: string;
  name?: string;
  avatar?: string;
  githubLogin?: string | null;
  role?: "official" | "host" | "member" | "ai";
}

export interface Lens {
  id: string;
  target?: PdfDocumentTarget;
  url?: string;
  pageTitle?: string;
  roomId?: string;
  type: LensType;
  tags: LensTag[];
  refs?: LensRef[];
  anchor: LensAnchor;
  imageAnnotation?: ImageAnnotation;
  body: string;                 // Markdown; supports [[lens:id]] / [[url:...]]
  content?: LensContent;        // Reserved for richer content types (poll options, challenge prompts); currently unused
  author: LensAuthor;
  anonymous?: boolean;          // when true, UI displays author as "Anonymous"
  skillLinks?: SkillLink[];
  reactions: Partial<Record<ReactionKind, number>>;
  myReactions?: ReactionKind[];
  replyCount: number;
  saveCount: number;
  createdAt: number;
  featured?: boolean;
  viewerIsAuthor?: boolean;     // true for the current viewer, even when anonymous display is used
  canEditAnchor?: boolean;      // viewer may repair this Lens anchor
}

export interface UserPreferences {
  readingMode: ReadingMode;                          // default mode
  perSiteOverrides?: Record<string, ReadingMode>;    // host -> mode (P1)
  customTagFilters?: LensTag[];                      // P1 user-defined filter
}

// ---- Companion mode ----
// Opt-in real-time matching: a user clicks a "Find companion" button while
// reading; server matches them with anyone else on the same room (canonical
// URL) who has the button currently on. Sessions are ephemeral.

export type CompanionEventKind = "emoji" | "chat";

export interface CompanionEvent {
  id: string;
  kind: CompanionEventKind;
  authorId: string;
  body: string;             // single emoji for kind=emoji; text for kind=chat
  createdAt: string;
}

export interface CompanionSession {
  id: string;
  roomId: string;           // SHA256(canonical_url)
  participantIds: string[];
  startedAt: string;
  endedAt?: string;
}

export type CompanionClientMessage =
  | { type: "companion_join"; visibility?: "lurk" | "visible" }
  | { type: "companion_leave" }
  | { type: "companion_emoji"; emoji: string; edge: "left" | "right"; y: number }
  | { type: "companion_chat"; body: string; clientId?: string }
  | { type: "companion_expression"; expression: import("./companion").CompanionExpression }
  | { type: "companion_point_seen"; pointId: string }
  | { type: "companion_listening"; command: import("./companion").ListeningCommand };

export type CompanionServerMessage =
  | CompanionRichServerMessage
  | { type: "companion_status"; occupied: boolean }
  | { type: "companion_presence"; users: string[] }
  | { type: "companion_joined"; userId: string; users: string[] }
  | { type: "companion_left"; userId: string; users: string[] }
  | { type: "companion_emoji"; userId: string; handle?: string; emoji: string; edge: "left" | "right"; y: number; at: number }
  | { type: "companion_chat"; id: string; userId: string; handle: string; body: string; at: number; clientId?: string }
  | { type: "companion_chat_failed"; clientId?: string }
  | { type: "companion_chat_history"; messages: Array<{ id: string; userId: string; handle: string; body: string; at: number; clientId?: string }> };

export type CompanionRichServerMessage =
  | { type: "companion_expression"; event: import("./companion").CompanionExpressionRecord }
  | { type: "companion_expression_history"; events: import("./companion").CompanionExpressionRecord[] }
  | { type: "companion_point_seen"; pointId: string; userId: string; handle: string }
  | { type: "companion_listening_state"; state: import("./companion").CompanionListeningState; serverAt: number; error?: string };

export interface LiveMessage {
  id: string;
  author: LensAuthor;
  body: string;
  createdAt: string;
  promotedLensId?: string;
}

export interface SkillNode {
  id: string;
  name: string;
  domain: string;
  color: string;
  progress: number;
  state: "locked" | "seen" | "sparked" | "contributed" | "recognized";
}

export * from "./companion";

/** Keep create and repair on the same host boundary. */
export function anchorMatchesTarget(anchor: LensAnchor, target?: PdfDocumentTarget): boolean {
  if (anchor.kind === "region") {
    const host = anchor.region?.target;
    return target ? host?.kind === "pdf-page" && host.pageIndex < target.pageCount : host?.kind === "web-element" || host?.kind === "web-page";
  }
  return target ? anchor.kind === "pdf-document" && !!anchor.pdf && anchor.pdf.pageIndex < target.pageCount : anchor.kind === undefined || anchor.kind === "image-annotation";
}

export * from "./peer";
