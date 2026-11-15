import type { Server } from "bun";
import {
  REACTION_KINDS,
  anchorMatchesTarget,
  validateCreateLensInput,
  validateLensAnchor,
  type ReactionKind,
} from "@lumen/schema";
import { db } from "./db.ts";
import { recordOperatorAction, listOperatorActions } from "./operator-audit.ts";
import { recordActivity, readActivity, ACTIVITY_KINDS } from "./operator-analytics.ts";
import { ulid } from "./ulid.ts";
import { revokeTokensForUser, signToken, type TokenPayload } from "./auth.ts";
import { pdfRoomIdFor, roomIdFor } from "@lumen/url";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });

// --- POST /api/redeem -------------------------------------------------------

const INVITES_REQUIRED = /^(1|true|yes)$/i.test(process.env.LUMEN_INVITES_REQUIRED ?? "");
const ALLOWED_REACTIONS = new Set<string>(REACTION_KINDS);

const findInvite = db.query<
  { code: string; issued_by: string | null; consumed_at: number | null },
  [string]
>("SELECT code, issued_by, consumed_at FROM invite_codes WHERE code = ?");

const consumeInvite = db.query<unknown, [string, number, string]>(
  "UPDATE invite_codes SET consumed_by = ?, consumed_at = ? WHERE code = ? AND consumed_at IS NULL",
);

const createUser = db.query<unknown, [string, string, string | null, number]>(
  "INSERT INTO users (id, handle, invited_by, created_at) VALUES (?, ?, ?, ?)",
);

const findUserByHandle = db.query<{ id: string }, [string]>(
  "SELECT id FROM users WHERE handle = ?",
);

const findUserById = db.query<{ id: string; handle: string }, [string]>(
  "SELECT id, handle FROM users WHERE id = ?",
);

export async function handleRedeem(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { code?: string; handle?: string } | null;
  if (!body?.handle) return json({ error: "handle required" }, 400);
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(body.handle)) return json({ error: "invalid handle" }, 400);
  if (body.handle.toLowerCase() === "anonymous") return json({ error: "reserved handle" }, 400);

  const code = body.code?.trim();
  if (INVITES_REQUIRED && !code) return json({ error: "invite code required" }, 400);

  const invite = code ? findInvite.get(code) : null;
  if (code && !invite) return json({ error: "invalid code" }, 404);
  if (invite?.consumed_at !== null && invite?.consumed_at !== undefined) {
    return json({ error: "code already used" }, 409);
  }

  const existingUser = findUserByHandle.get(body.handle);
  if (existingUser) {
    return json({ error: "handle already registered" }, 409);
  }

  const userId = ulid();
  const now = Date.now();
  db.transaction(() => {
    if (invite && code) consumeInvite.run(userId, now, code);
    createUser.run(userId, body.handle!, invite?.issued_by ?? null, now);
  })();

  const token = await signToken(userId);
  return json({ userId, handle: body.handle, token });
}

// --- GET /api/lenses?room=<hash> --------------------------------------------

interface LensRow {
  id: string;
  room_id: string;
  url: string;
  page_title: string | null;
  target: string | null;
  author_id: string;
  anonymous: number;
  type: string;
  tags: string;
  body: string;
  refs: string;
  anchor: string;
  image_annotation: string | null;
  created_at: number;
  handle: string;
  github_login: string | null;
}

const listLensesByRoom = db.query<LensRow, [string]>(`
  SELECT l.*, u.handle, u.github_login
  FROM lenses l
  JOIN users u ON l.author_id = u.id
  WHERE l.room_id = ?
  ORDER BY l.created_at ASC
`);

const fetchLensById = db.query<LensRow, [string]>(`
  SELECT l.*, u.handle, u.github_login
  FROM lenses l
  JOIN users u ON l.author_id = u.id
  WHERE l.id = ?
`);

const reactionCountsByLens = db.query<{ kind: string; count: number }, [string]>(`
  SELECT kind, COUNT(*) AS count
  FROM reactions
  WHERE lens_id = ?
  GROUP BY kind
  ORDER BY count DESC, kind ASC
`);

const userReactionsByLens = db.query<{ kind: string }, [string, string]>(`
  SELECT kind
  FROM reactions
  WHERE lens_id = ? AND user_id = ?
  ORDER BY kind ASC
`);

const reactionCountsByRoom = db.query<{ lens_id: string; kind: string; count: number }, [string]>(`
  SELECT r.lens_id, r.kind, COUNT(*) AS count
  FROM reactions r
  JOIN lenses l ON l.id = r.lens_id
  WHERE l.room_id = ?
  GROUP BY r.lens_id, r.kind
  ORDER BY r.lens_id ASC, count DESC, r.kind ASC
`);

const userReactionsByRoom = db.query<{ lens_id: string; kind: string }, [string, string]>(`
  SELECT r.lens_id, r.kind
  FROM reactions r
  JOIN lenses l ON l.id = r.lens_id
  WHERE l.room_id = ? AND r.user_id = ?
  ORDER BY r.lens_id ASC, r.kind ASC
`);

function reactionsForLens(lensId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of reactionCountsByLens.all(lensId)) {
    out[row.kind] = row.count;
  }
  return out;
}

function isOperatorUser(userId: string): boolean {
  const ids = new Set(
    (process.env.LUMEN_OPERATOR_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (ids.has(userId)) return true;

  const handles = new Set(
    (process.env.LUMEN_OPERATOR_HANDLES ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  if (handles.size === 0) return false;

  const user = findUserById.get(userId);
  return user ? handles.has(user.handle.toLowerCase()) : false;
}

export function isOperator(userId: string): boolean {
  return isOperatorUser(userId);
}

function canEditLensAnchor(r: LensRow, viewerId?: string): boolean {
  if (!viewerId) return false;
  return r.author_id === viewerId || isOperatorUser(viewerId);
}

function rowToLens(
  r: LensRow,
  viewerId?: string,
  reactions: Record<string, number> = reactionsForLens(r.id),
  myReactions: ReactionKind[] = viewerId ? myReactionsForLens(r.id, viewerId) : [],
  viewerIsOperator: boolean = viewerId ? isOperatorUser(viewerId) : false,
) {
  const isAnon = r.anonymous === 1;
  return {
    id: r.id,
    type: r.type,
    tags: JSON.parse(r.tags),
    refs: JSON.parse(r.refs),
    anchor: JSON.parse(r.anchor),
    ...(r.image_annotation ? { imageAnnotation: JSON.parse(r.image_annotation) } : {}),
    body: r.body,
    anonymous: isAnon,
    author: isAnon
      ? { id: "anonymous", handle: "Anonymous" }
      : { id: r.author_id, handle: r.handle, githubLogin: r.github_login },
    ...(r.target ? { target: JSON.parse(r.target) } : { url: r.url }),
    pageTitle: r.page_title ?? (r.target ? "PDF document" : new URL(r.url).hostname),
    roomId: r.room_id,
    createdAt: r.created_at,
    reactions,
    myReactions,
    replyCount: 0,
    saveCount: 0,
    viewerIsAuthor: viewerId ? r.author_id === viewerId : false,
    canEditAnchor: !r.image_annotation && (viewerId ? r.author_id === viewerId || viewerIsOperator : false),
  };
}

function rowToLensReferencePreview(r: LensRow) {
  const {
    reactions: _reactions,
    myReactions: _myReactions,
    replyCount: _replyCount,
    saveCount: _saveCount,
    viewerIsAuthor: _viewerIsAuthor,
    canEditAnchor: _canEditAnchor,
    ...lens
  } = rowToLens(r, undefined, {});
  return lens;
}

function reactionsByLensForRoom(roomId: string): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  for (const row of reactionCountsByRoom.all(roomId)) {
    const existing = out.get(row.lens_id) ?? {};
    existing[row.kind] = row.count;
    out.set(row.lens_id, existing);
  }
  return out;
}

function myReactionsByLensForRoom(roomId: string, userId: string): Map<string, ReactionKind[]> {
  const out = new Map<string, ReactionKind[]>();
  for (const row of userReactionsByRoom.all(roomId, userId)) {
    if (!ALLOWED_REACTIONS.has(row.kind)) continue;
    const existing = out.get(row.lens_id) ?? [];
    existing.push(row.kind as ReactionKind);
    out.set(row.lens_id, existing);
  }
  return out;
}

export function handleGetLensById(lensId: string, user: TokenPayload): Response {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(lensId)) return json({ error: "not_found" }, 404);
  const row = fetchLensById.get(lensId);
  if (!row) return json({ error: "not_found" }, 404);

  return json({ lens: rowToLensReferencePreview(row) });
}

export function handleListLenses(req: Request, user: TokenPayload): Response {
  const url = new URL(req.url);
  const room = url.searchParams.get("room");
  if (!room || !/^[a-f0-9]{64}$/.test(room)) {
    return json({ error: "invalid room" }, 400);
  }
  const rows = listLensesByRoom.all(room);
  const reactionsByLens = reactionsByLensForRoom(room);
  const myReactionsByLens = myReactionsByLensForRoom(room, user.sub);
  const viewerIsOperator = isOperatorUser(user.sub);
  return json({
    lenses: rows.map((r) => rowToLens(
      r,
      user.sub,
      reactionsByLens.get(r.id) ?? {},
      myReactionsByLens.get(r.id) ?? [],
      viewerIsOperator,
    )),
  });
}

// --- GET /api/admin/* read models ------------------------------------------

function parseJsonArray(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseJsonObject(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function boundedLimit(url: URL, fallback = 100, max = 500): number {
  const raw = Number(url.searchParams.get("limit") ?? fallback);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(Math.trunc(raw), max));
}

function likeTerm(value: string): string {
  return `%${value}%`;
}

interface AdminLensRow extends LensRow {
  reaction_count: number;
  report_count: number;
  open_report_count: number;
}

function rowToAdminLens(row: AdminLensRow) {
  return {
    id: row.id,
    type: row.type,
    tags: parseJsonArray(row.tags),
    refs: parseJsonArray(row.refs),
    anchor: parseJsonObject(row.anchor),
    pageTitle: row.page_title,
    target: row.target ? JSON.parse(row.target) : undefined,
    imageAnnotation: row.image_annotation ? JSON.parse(row.image_annotation) : undefined,
    body: row.body,
    anonymous: row.anonymous === 1,
    author: { id: row.author_id, handle: row.handle, githubLogin: row.github_login },
    url: row.url,
    roomId: row.room_id,
    createdAt: row.created_at,
    reactionCount: row.reaction_count,
    reportCount: row.report_count,
    openReportCount: row.open_report_count,
  };
}

// Batch report context so a full queue does not perform one query per Lens.
function loadAdminLenses(ids: string[]): Map<string, AdminLensRow> {
  if (!ids.length) return new Map();
  const rows = db.query<AdminLensRow, string[]>(`
    SELECT l.*, u.handle, u.github_login,
      (SELECT COUNT(*) FROM reactions WHERE lens_id = l.id) AS reaction_count,
      (SELECT COUNT(*) FROM reports WHERE lens_id = l.id) AS report_count,
      (SELECT COUNT(*) FROM reports WHERE lens_id = l.id AND status = 'open') AS open_report_count
    FROM lenses l JOIN users u ON u.id = l.author_id
    WHERE l.id IN (${ids.map(() => "?").join(",")})
  `).all(...ids);
  return new Map(rows.map(row => [row.id, row]));
}

export function handleAdminGetLens(lensId: string, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);
  const row = loadAdminLenses([lensId]).get(lensId);
  if (row) return json({ lens: rowToAdminLens(row) });
  const evidence = db.query<{ snapshot: string }, [string]>("SELECT snapshot FROM deleted_lens_evidence WHERE lens_id = ?").get(lensId);
  return evidence ? json({ lens: JSON.parse(evidence.snapshot) }) : json({ error: "lens not found" }, 404);
}

export function handleAdminListLenses(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const url = new URL(req.url);
  const limit = boundedLimit(url);
  const where: string[] = [];
  const params: (string | number)[] = [];

  const room = url.searchParams.get("room")?.trim();
  if (room) {
    if (!/^[a-f0-9]{64}$/.test(room)) return json({ error: "invalid room" }, 400);
    where.push("l.room_id = ?");
    params.push(room);
  }

  const author = url.searchParams.get("author")?.trim();
  if (author) {
    where.push("(l.author_id = ? OR u.handle LIKE ?)");
    params.push(author, likeTerm(author));
  }

  const q = url.searchParams.get("q")?.trim();
  if (q) {
    where.push("(l.id = ? OR l.body LIKE ? OR l.url LIKE ? OR l.type LIKE ?)");
    params.push(q, likeTerm(q), likeTerm(q), likeTerm(q));
  }

  const type = url.searchParams.get("type")?.trim();
  if (type) {
    where.push("l.type = ?");
    params.push(type);
  }

  const anchorKind = url.searchParams.get("anchorKind")?.trim();
  if (anchorKind) {
    if (!["text", "image-annotation", "pdf-document", "region"].includes(anchorKind)) {
      return json({ error: "invalid anchor kind" }, 400);
    }
    where.push("COALESCE(json_extract(l.anchor, '$.kind'), 'text') = ?");
    params.push(anchorKind);
  }

  const reported = url.searchParams.get("reported");
  if (reported === "1" || reported === "true") {
    where.push("EXISTS (SELECT 1 FROM reports r WHERE r.lens_id = l.id)");
  }

  params.push(limit);
  const rows = db.query<AdminLensRow, (string | number)[]>(`
    SELECT
      l.*,
      u.handle,
      u.github_login,
      (SELECT COUNT(*) FROM reactions WHERE lens_id = l.id) AS reaction_count,
      (SELECT COUNT(*) FROM reports WHERE lens_id = l.id) AS report_count,
      (SELECT COUNT(*) FROM reports WHERE lens_id = l.id AND status = 'open') AS open_report_count
    FROM lenses l
    JOIN users u ON u.id = l.author_id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    GROUP BY l.id
    ORDER BY l.created_at DESC
    LIMIT ?
  `).all(...params);

  return json({ lenses: rows.map(rowToAdminLens) });
}

interface AdminPageRow {
  room_id: string;
  url: string;
  page_title: string | null;
  lens_count: number;
  author_count: number;
  anonymous_count: number;
  reaction_count: number;
  report_count: number;
  open_report_count: number;
  first_lens_at: number;
  last_lens_at: number;
}

function rowToAdminPage(row: AdminPageRow) {
  return {
    roomId: row.room_id,
    url: row.url,
    pageTitle: row.page_title,
    lensCount: row.lens_count,
    authorCount: row.author_count,
    anonymousCount: row.anonymous_count,
    reactionCount: row.reaction_count,
    reportCount: row.report_count,
    openReportCount: row.open_report_count,
    firstLensAt: row.first_lens_at,
    lastLensAt: row.last_lens_at,
  };
}

export function handleAdminListPages(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const url = new URL(req.url);
  const limit = boundedLimit(url, 50, 200);
  const where: string[] = [];
  const params: (string | number)[] = [];

  const q = url.searchParams.get("q")?.trim();
  if (q) {
    where.push(`(l.room_id = ? OR EXISTS (
      SELECT 1 FROM lenses matched WHERE matched.room_id = l.room_id
        AND (matched.url LIKE ? OR matched.page_title LIKE ?)
    ))`);
    params.push(q, likeTerm(q), likeTerm(q));
  }

  params.push(limit);
  const rows = db.query<AdminPageRow, (string | number)[]>(`
    SELECT
      l.room_id,
      MIN(l.url) AS url,
      (SELECT title.page_title FROM lenses title WHERE title.room_id = l.room_id
        AND title.page_title IS NOT NULL AND title.page_title != '' ORDER BY title.created_at DESC, title.id DESC LIMIT 1) AS page_title,
      COUNT(DISTINCT l.id) AS lens_count,
      COUNT(DISTINCT l.author_id) AS author_count,
      SUM(CASE WHEN l.anonymous = 1 THEN 1 ELSE 0 END) AS anonymous_count,
      (SELECT COUNT(*) FROM reactions r JOIN lenses context ON context.id = r.lens_id
        WHERE context.room_id = l.room_id) AS reaction_count,
      (SELECT COUNT(*) FROM reports r JOIN lenses context ON context.id = r.lens_id
        WHERE context.room_id = l.room_id) AS report_count,
      (SELECT COUNT(*) FROM reports r JOIN lenses context ON context.id = r.lens_id
        WHERE context.room_id = l.room_id AND r.status = 'open') AS open_report_count,
      MIN(l.created_at) AS first_lens_at,
      MAX(l.created_at) AS last_lens_at
    FROM lenses l
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    GROUP BY l.room_id
    ORDER BY last_lens_at DESC
    LIMIT ?
  `).all(...params);

  return json({ pages: rows.map(rowToAdminPage) });
}

interface AdminUserRow {
  id: string;
  handle: string;
  github_login: string | null;
  invited_by: string | null;
  created_at: number;
  revoked_before: number | null;
  lens_count: number;
  anonymous_lens_count: number;
  reaction_count: number;
  reports_made_count: number;
  reports_received_count: number;
  last_lens_at: number | null;
}

function rowToAdminUser(row: AdminUserRow) {
  return {
    id: row.id,
    handle: row.handle,
    githubLogin: row.github_login,
    invitedBy: row.invited_by,
    createdAt: row.created_at,
    revokedBefore: row.revoked_before,
    lensCount: row.lens_count,
    anonymousLensCount: row.anonymous_lens_count,
    reactionCount: row.reaction_count,
    reportsMadeCount: row.reports_made_count,
    reportsReceivedCount: row.reports_received_count,
    lastLensAt: row.last_lens_at,
  };
}

export function handleAdminListUsers(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const url = new URL(req.url);
  const limit = boundedLimit(url, 100, 500);
  const where: string[] = [];
  const params: (string | number)[] = [];

  const q = url.searchParams.get("q")?.trim();
  if (q) {
    where.push("(u.id = ? OR u.handle LIKE ? OR u.github_login LIKE ?)");
    params.push(q, likeTerm(q), likeTerm(q));
  }

  params.push(limit);
  const rows = db.query<AdminUserRow, (string | number)[]>(`
    SELECT
      u.id,
      u.handle,
      u.github_login,
      u.invited_by,
      u.created_at,
      tr.revoked_before,
      (SELECT COUNT(*) FROM lenses l WHERE l.author_id = u.id) AS lens_count,
      (SELECT COUNT(*) FROM lenses l WHERE l.author_id = u.id AND l.anonymous = 1) AS anonymous_lens_count,
      (SELECT COUNT(*) FROM reactions r WHERE r.user_id = u.id) AS reaction_count,
      (SELECT COUNT(*) FROM reports r WHERE r.reporter_id = u.id) AS reports_made_count,
      (
        SELECT COUNT(*)
        FROM reports r
        JOIN lenses l ON l.id = r.lens_id
        WHERE l.author_id = u.id
      ) AS reports_received_count,
      (SELECT MAX(l.created_at) FROM lenses l WHERE l.author_id = u.id) AS last_lens_at
    FROM users u
    LEFT JOIN token_revocations tr ON tr.user_id = u.id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY COALESCE(last_lens_at, u.created_at) DESC
    LIMIT ?
  `).all(...params);

  return json({ users: rows.map(rowToAdminUser) });
}

function countRows(sql: string): number {
  return db.query<{ count: number }, []>(sql).get()?.count ?? 0;
}

export function handleAdminAnalytics(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const url = new URL(req.url);
  const days = Number(url.searchParams.get("days") ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 365) return json({ error: "days must be an integer from 1 to 365" }, 400);
  const activity = readActivity(days);
  const since = activity.since;

  const lensTypeRows = db.query<{ type: string; count: number }, [number]>(`
    SELECT type, COUNT(*) AS count
    FROM lenses
    WHERE created_at >= ?
    GROUP BY type
    ORDER BY count DESC, type ASC
  `).all(since);

  const dailyLensRows = db.query<{ day: string; count: number }, [number]>(`
    SELECT strftime('%Y-%m-%d', created_at / 1000, 'unixepoch') AS day, COUNT(*) AS count
    FROM lenses
    WHERE created_at >= ?
    GROUP BY day
    ORDER BY day ASC
  `).all(since);

  const reportStatusRows = db.query<{ status: string; count: number }, []>(`
    SELECT status, COUNT(*) AS count
    FROM reports
    GROUP BY status
    ORDER BY status ASC
  `).all();

  // Aggregate each child relation separately to avoid multiplying Lens counts.
  const topPages = db.query<AdminPageRow, [number]>(`
    WITH reaction_counts AS (
      SELECT lens_id, COUNT(*) AS count FROM reactions GROUP BY lens_id
    ), report_counts AS (
      SELECT lens_id, COUNT(*) AS count,
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count
      FROM reports GROUP BY lens_id
    )
    SELECT l.room_id, MIN(l.url) AS url,
      COUNT(*) AS lens_count, COUNT(DISTINCT l.author_id) AS author_count,
      SUM(l.anonymous) AS anonymous_count,
      SUM(COALESCE(reactions.count, 0)) AS reaction_count,
      SUM(COALESCE(reports.count, 0)) AS report_count,
      SUM(COALESCE(reports.open_count, 0)) AS open_report_count,
      MIN(l.created_at) AS first_lens_at, MAX(l.created_at) AS last_lens_at
    FROM lenses l
    LEFT JOIN reaction_counts reactions ON reactions.lens_id = l.id
    LEFT JOIN report_counts reports ON reports.lens_id = l.id
    WHERE l.created_at >= ?
    GROUP BY l.room_id
    ORDER BY lens_count DESC, last_lens_at DESC
    LIMIT 10
  `).all(since);

  return json({
    windowDays: days,
    activity,
    totals: {
      lenses: countRows("SELECT COUNT(*) AS count FROM lenses"),
      users: countRows("SELECT COUNT(*) AS count FROM users"),
      reactions: countRows("SELECT COUNT(*) AS count FROM reactions"),
      reports: countRows("SELECT COUNT(*) AS count FROM reports"),
      openReports: countRows("SELECT COUNT(*) AS count FROM reports WHERE status = 'open'"),
      anonymousLenses: countRows("SELECT COUNT(*) AS count FROM lenses WHERE anonymous = 1"),
      lensesWithRefs: countRows("SELECT COUNT(*) AS count FROM lenses WHERE refs != '[]'"),
    },
    lensTypes: lensTypeRows,
    dailyLenses: dailyLensRows,
    reportStatuses: reportStatusRows,
    topPages: topPages.map(rowToAdminPage),
    eventModel: {
      implemented: ACTIVITY_KINDS,
      planned: [
        "lens_marker_seen",
        "lens_card_opened",
        "lens_card_closed",
        "lens_body_expanded",
        "lens_ref_clicked",
        "lens_anchor_failed",
        "lens_anchor_recovered",
      ],
    },
  });
}

// --- POST /api/lenses -------------------------------------------------------

const insertLens = db.query<
  unknown,
  [string, string, string, string | null, string, number, string, string, string, string, string, number, string | null, string | null]
>(`
  INSERT INTO lenses (id, room_id, url, page_title, author_id, anonymous, type, tags, body, refs, anchor, created_at, target, image_annotation)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

export async function handleCreateLens(
  req: Request,
  user: TokenPayload,
  server: Server<unknown>,
): Promise<Response> {
  const rawBody = await req.json().catch(() => null);
  const body = validateCreateLensInput(rawBody);
  if (!body) return json({ error: "invalid body" }, 400);

  let expectedRoomId: string;
  try {
    expectedRoomId = body.target ? await pdfRoomIdFor(body.target.documentId) : await roomIdFor(body.url!);
  } catch {
    return json({ error: "invalid url" }, 400);
  }
  if (expectedRoomId !== body.roomId) return json({ error: "roomId does not match target" }, 400);

  const id = ulid();
  const now = Date.now();
  db.transaction(() => {
    insertLens.run(
      id,
      body.roomId,
      body.url ?? "",
      body.pageTitle ?? null,
      user.sub,
      body.anonymous ? 1 : 0,
      body.type,
      JSON.stringify(body.tags ?? []),
      body.body,
      JSON.stringify(body.refs ?? []),
      JSON.stringify(body.anchor),
      now,
      body.target ? JSON.stringify(body.target) : null,
      body.imageAnnotation ? JSON.stringify(body.imageAnnotation) : null,
    );
    recordActivity("lens_created", now);
  })();

  const row = fetchLensById.get(id);
  if (!row) return json({ error: "internal" }, 500);
  const lens = rowToLens(row, user.sub);

  server.publish(body.roomId, JSON.stringify({ type: "lens_created", lens }));

  return json({ lens }, 201);
}

// --- PATCH /api/lenses/:id/anchor ------------------------------------------

const updateLensAnchor = db.query<unknown, [string, string]>(
  "UPDATE lenses SET anchor = ? WHERE id = ?",
);

export async function handleUpdateLensAnchor(
  req: Request,
  user: TokenPayload,
  server: Server<unknown>,
  lensId: string,
): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { anchor?: unknown } | null;
  const anchor = validateLensAnchor(body?.anchor);
  if (!anchor) return json({ error: "invalid anchor" }, 400);

  const row = fetchLensById.get(lensId);
  if (!row) return json({ error: "lens not found" }, 404);
  if (!canEditLensAnchor(row, user.sub)) return json({ error: "forbidden" }, 403);
  if (row.image_annotation || anchor.kind === "image-annotation") return json({ error: "published image annotations are immutable" }, 400);
  const target = row.target ? JSON.parse(row.target) : null;
  if (!anchorMatchesTarget(anchor, target ?? undefined)) {
    return json({ error: "anchor does not match target" }, 400);
  }

  updateLensAnchor.run(JSON.stringify(anchor), lensId);

  const updated = fetchLensById.get(lensId);
  if (!updated) return json({ error: "internal" }, 500);
  const lens = rowToLens(updated, user.sub);

  server.publish(updated.room_id, JSON.stringify({ type: "lens_anchor_updated", lens }));

  return json({ lens });
}

// --- DELETE /api/lenses/:id -------------------------------------------------

const deleteLensReactions = db.query<unknown, [string]>(
  "DELETE FROM reactions WHERE lens_id = ?",
);

const archiveLensEvidence = db.query<unknown, [string, string, string, number]>(
  "INSERT INTO deleted_lens_evidence (lens_id, snapshot, deleted_by, deleted_at) VALUES (?, ?, ?, ?)",
);

const deleteLensById = db.query<unknown, [string]>(
  "DELETE FROM lenses WHERE id = ?",
);

export async function handleDeleteLens(
  user: TokenPayload,
  server: Server<unknown>,
  lensId: string,
  note: string | null = null,
): Promise<Response> {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const row = loadAdminLenses([lensId]).get(lensId);
  if (!row) return json({ error: "lens not found" }, 404);

  db.transaction(() => {
    const deletedAt = Date.now();
    const evidence = { ...rowToAdminLens(row), deletedAt, deletedBy: user.sub };
    archiveLensEvidence.run(lensId, JSON.stringify(evidence), user.sub, deletedAt);
    recordOperatorAction(user.sub, "lens.delete", lensId, note, { roomId: row.room_id });
    deleteLensReactions.run(lensId);
    deleteLensById.run(lensId);
    recordActivity("lens_deleted", deletedAt);
  })();

  server.publish(row.room_id, JSON.stringify({ type: "lens_deleted", lensId }));

  return json({ lensId, deleted: true });
}

// --- POST /api/reactions ----------------------------------------------------

function myReactionsForLens(lensId: string, userId: string): ReactionKind[] {
  return userReactionsByLens.all(lensId, userId)
    .map((r) => r.kind)
    .filter((kind): kind is ReactionKind => ALLOWED_REACTIONS.has(kind));
}

const findLensRoom = db.query<{ id: string; room_id: string }, [string]>(
  "SELECT id, room_id FROM lenses WHERE id = ?",
);

const findReaction = db.query<{ kind: string }, [string, string, string]>(
  "SELECT kind FROM reactions WHERE lens_id = ? AND user_id = ? AND kind = ?",
);

const insertReaction = db.query<unknown, [string, string, string, number]>(
  "INSERT INTO reactions (lens_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)",
);

const deleteReaction = db.query<unknown, [string, string, string]>(
  "DELETE FROM reactions WHERE lens_id = ? AND user_id = ? AND kind = ?",
);

export async function handleToggleReaction(
  req: Request,
  user: TokenPayload,
  server: Server<unknown>,
): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { lensId?: string; kind?: string } | null;
  if (!body?.lensId || !body?.kind) return json({ error: "lensId and kind required" }, 400);
  if (!ALLOWED_REACTIONS.has(body.kind)) return json({ error: "unsupported reaction" }, 400);

  const lens = findLensRoom.get(body.lensId);
  if (!lens) return json({ error: "lens not found" }, 404);

  const existing = findReaction.get(body.lensId, user.sub, body.kind);
  const selected = !existing;
  db.transaction(() => {
    if (existing) {
      deleteReaction.run(body.lensId!, user.sub, body.kind!);
      recordActivity("reaction_removed");
    } else {
      insertReaction.run(body.lensId!, user.sub, body.kind!, Date.now());
      recordActivity("reaction_added");
    }
  })();

  const reactions = reactionsForLens(body.lensId);
  const myReactions = myReactionsForLens(body.lensId, user.sub);
  const payload = {
    type: "reaction_updated",
    lensId: body.lensId,
    reactions,
  };
  server.publish(lens.room_id, JSON.stringify(payload));

  return json({ lensId: body.lensId, kind: body.kind, selected, reactions, myReactions });
}

// --- POST /api/reports ------------------------------------------------------

const findLens = db.query<{ id: string }, [string]>(
  "SELECT id FROM lenses WHERE id = ?",
);

const insertReport = db.query<unknown, [string, string, string, string, number]>(
  "INSERT INTO reports (id, lens_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)",
);

type ReportStatus = "open" | "reviewed" | "dismissed";

interface ReportRow {
  id: string; lens_id: string; reporter_id: string; reporter_handle: string;
  reason: string; status: ReportStatus; created_at: number;
  reviewed_by: string | null; reviewed_at: number | null; review_note: string | null;
  snapshot: string | null;
}

const REPORT_STATUSES = new Set<ReportStatus>(["open", "reviewed", "dismissed"]);
const findReportById = db.query<{ id: string; lens_id: string; status: ReportStatus; review_note: string | null }, [string]>(
  "SELECT id, lens_id, status, review_note FROM reports WHERE id = ?",
);
const updateReportReview = db.query<unknown, [ReportStatus, string, number, string | null, string]>(
  "UPDATE reports SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
);

function rowToReport(row: ReportRow, live: AdminLensRow | undefined) {
  const lens = live ? rowToAdminLens(live)
    : row.snapshot ? JSON.parse(row.snapshot)
    : { id: row.lens_id, body: "Unavailable Lens", author: {}, unavailable: true };
  return {
    id: row.id, lensId: row.lens_id, reason: row.reason, status: row.status,
    createdAt: row.created_at, reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at,
    reviewNote: row.review_note, reporter: { id: row.reporter_id, handle: row.reporter_handle }, lens,
  };
}

export async function handleCreateReport(req: Request, user: TokenPayload): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { lensId?: string; reason?: string } | null;
  if (!body?.lensId) return json({ error: "lensId required" }, 400);

  const lens = findLens.get(body.lensId);
  if (!lens) return json({ error: "lens not found" }, 404);

  const reason = (body.reason ?? "user_report").trim().slice(0, 120) || "user_report";
  const id = ulid();
  const now = Date.now();
  db.transaction(() => {
    insertReport.run(id, body.lensId!, user.sub, reason, now);
    recordActivity("lens_reported", now);
  })();

  return json({ reportId: id, lensId: body.lensId }, 201);
}

// --- GET/PATCH /api/admin/reports ------------------------------------------

function queryReports(status: string | null) {
  const rows = db.query<ReportRow, string[]>(`
    SELECT r.*, reporter.handle AS reporter_handle, e.snapshot
    FROM reports r LEFT JOIN users reporter ON reporter.id = r.reporter_id
    LEFT JOIN deleted_lens_evidence e ON e.lens_id = r.lens_id
    ${status ? "WHERE r.status = ?" : ""}
    ORDER BY r.created_at ${status === "open" ? "ASC" : "DESC"}, r.id LIMIT 200
  `).all(...(status ? [status] : []));
  const lenses = loadAdminLenses([...new Set(rows.map(row => row.lens_id))]);
  return rows.map(row => rowToReport(row, lenses.get(row.lens_id)));
}

export function handleAdminAudit(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);
  return json({ actions: listOperatorActions(boundedLimit(new URL(req.url), 100, 200)) });
}

export function handleListReports(req: Request, user: TokenPayload): Response {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "open";
  if (status === "all") {
    return json({ reports: queryReports(null) });
  }
  if (!REPORT_STATUSES.has(status as ReportStatus)) return json({ error: "invalid status" }, 400);

  return json({ reports: queryReports(status) });
}

export async function handleUpdateReport(
  req: Request,
  user: TokenPayload,
  reportId: string,
): Promise<Response> {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const body = (await req.json().catch(() => null)) as { status?: string; note?: string } | null;
  const status = body?.status;
  if (!status || !REPORT_STATUSES.has(status as ReportStatus)) {
    return json({ error: "invalid status" }, 400);
  }

  const report = findReportById.get(reportId);
  if (!report) return json({ error: "report not found" }, 404);

  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  db.transaction(() => {
    updateReportReview.run(status as ReportStatus, user.sub, Date.now(), note, reportId);
    recordOperatorAction(user.sub, `report.${status}`, reportId, note, { lensId: report.lens_id, previousStatus: report.status, previousNote: report.review_note });
  })();
  return json({ reportId, status, reviewed: true });
}

// --- POST /api/admin/revoke-user -------------------------------------------

export async function handleRevokeUserTokens(req: Request, user: TokenPayload): Promise<Response> {
  if (!isOperatorUser(user.sub)) return json({ error: "forbidden" }, 403);

  const body = (await req.json().catch(() => null)) as { userId?: string; note?: string } | null;
  const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
  if (!userId) return json({ error: "userId required" }, 400);

  const target = findUserById.get(userId);
  if (!target) return json({ error: "user not found" }, 404);

  const revokedBefore = Math.floor(Date.now() / 1000);
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  db.transaction(() => {
    revokeTokensForUser(userId, revokedBefore);
    recordOperatorAction(user.sub, "user.revoke", userId, note, { revokedBefore });
  })();
  return json({ userId, revokedBefore, revoked: true });
}
