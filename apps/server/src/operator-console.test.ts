import { REACTION_KINDS } from "@lumen/schema";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import type { Lens } from "@lumen/schema";
import { pdfRoomIdFor, roomIdFor } from "@lumen/url";

const fixture = mkdtempSync(join(tmpdir(), "lumen-operator-"));
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const keys = join(fixture, "keys.json");
writeFileSync(keys, JSON.stringify({ privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) }));
process.env.LUMEN_DB = ":memory:";
process.env.LUMEN_KEYS = keys;
process.env.LUMEN_OPERATOR_USER_IDS = "moderator";
const { db } = await import("./db.ts");
const routes = await import("./routes.ts");
const { signToken, verifyToken } = await import("./auth.ts");
const operator = { sub: "moderator", iat: 1, exp: 9999999999 };
const author = { ...operator, sub: "author" };
const reporter = { ...operator, sub: "reporter" };
for (const user of [operator, author, reporter]) db.query("INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)").run(user.sub, user.sub, Date.now());
const broadcasts: object[] = [];
const server = { publish(_room: string, message: string) { broadcasts.push(JSON.parse(message)); return 1; } } as unknown as Server<unknown>;
const request = (body?: unknown, path = "/api/admin/reports?status=all") => new Request("http://localhost" + path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const url = "https://example.com/moderation";
const roomId = await roomIdFor(url);
const image = { src: "https://example.com/photo.jpg", sources: [], occurrence: 0, alt: "Photo", naturalWidth: 800, naturalHeight: 600 };
const imageAnnotation = { version: 1 as const, objects: [{ id: "label", type: "text" as const, x: 0.2, y: 0.3, rotation: 35, color: "#123456", fontSize: 0.04, text: "Visual evidence\nsecond line" }] };
async function createLens() {
  const response = await routes.handleCreateLens(request({ roomId, url, pageTitle: "Moderation page", anchor: { kind: "image-annotation", image }, imageAnnotation, body: "Reported image", type: "quick", anonymous: true }), author, server);
  expect(response.status).toBe(201);
  return (await response.json() as { lens: Lens }).lens;
}
async function createReport(lensId: string) {
  return (await (await routes.handleCreateReport(request({ lensId, reason: "visual abuse" }), reporter)).json() as { reportId: string }).reportId;
}
async function reports() { return (await routes.handleListReports(request(), operator).json()).reports; }
async function audit() { return (await routes.handleAdminAudit(request(), operator).json()).actions; }

afterAll(() => { db.close(); rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

test("operator-only read models include anonymous author, image vectors and page context", async () => {
  const lens = await createLens(); const id = await createReport(lens.id);
  const report = (await reports()).find((row: { id: string }) => row.id === id);
  expect(report.lens.imageAnnotation).toEqual(imageAnnotation);
  expect(report.lens.anchor.image).toEqual(image);
  expect(report.lens.author.id).toBe(author.sub);
  expect(report.lens.anonymous).toBe(true);
  expect(report.lens.pageTitle).toBe("Moderation page");
  expect((await routes.handleAdminListLenses(request(), operator).json()).lenses.find((item: { id: string }) => item.id === lens.id).imageAnnotation).toEqual(imageAnnotation);
  expect((await routes.handleGetLensById(lens.id, reporter).json()).lens.author.id).toBe("anonymous");
});

test("report review, dismissal and reopening preserve reviewer metadata and audit history", async () => {
  const lens = await createLens(); const id = await createReport(lens.id);
  for (const status of ["reviewed", "dismissed", "open"]) {
    expect((await routes.handleUpdateReport(request({ status, note: " Checked geometry " }), operator, id)).status).toBe(200);
    const row = (await reports()).find((item: { id: string }) => item.id === id);
    expect(row.status).toBe(status); expect(row.reviewedBy).toBe(operator.sub); expect(row.reviewedAt).toBeGreaterThan(0); expect(row.reviewNote).toBe("Checked geometry");
  }
  const actions = (await audit()).filter((action: { targetId: string }) => action.targetId === id);
  expect(actions.map((action: { action: string }) => action.action)).toEqual(["report.open", "report.dismissed", "report.reviewed"]);
  expect(actions[0].details.previousStatus).toBe("dismissed");
});

test("public deletion keeps every report and vector evidence, supports later review and broadcasts deletion", async () => {
  const lens = await createLens(); const first = await createReport(lens.id); const second = await createReport(lens.id);
  db.query("INSERT INTO reactions (lens_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)").run(lens.id, reporter.sub, "like", Date.now());
  expect((await routes.handleDeleteLens(operator, server, lens.id, "Removed visual abuse")).status).toBe(200);
  expect(routes.handleGetLensById(lens.id, reporter).status).toBe(404);
  expect((await routes.handleListLenses(request(undefined, "/api/lenses?room=" + roomId), reporter).json()).lenses.some((item: { id: string }) => item.id === lens.id)).toBe(false);
  const retained = (await reports()).filter((row: { lensId: string }) => row.lensId === lens.id);
  expect(retained).toHaveLength(2);
  for (const row of retained) { expect(row.lens.imageAnnotation).toEqual(imageAnnotation); expect(row.lens.deletedBy).toBe(operator.sub); expect(row.lens.deletedAt).toBeGreaterThan(0); expect(row.lens.reactionCount).toBe(1); }
  expect((await routes.handleAdminGetLens(lens.id, operator).json()).lens.body).toBe("Reported image");
  expect((await routes.handleUpdateReport(request({ status: "reviewed", note: "Removed" }), operator, first)).status).toBe(200);
  expect((await routes.handleUpdateReport(request({ status: "dismissed" }), operator, second)).status).toBe(200);
  expect(broadcasts.at(-1)).toEqual({ type: "lens_deleted", lensId: lens.id });
  expect(db.query("SELECT * FROM reactions WHERE lens_id = ?").all(lens.id)).toHaveLength(0);
  const actions = (await audit()).filter((action: { targetId: string }) => action.targetId === lens.id);
  expect(actions).toHaveLength(1); expect(actions[0].note).toBe("Removed visual abuse");
  expect((await routes.handleDeleteLens(operator, server, lens.id)).status).toBe(404);
});

test("PDF targets and quote geometry remain inspectable after deletion", async () => {
  const target = { kind: "pdf-document", documentId: "e".repeat(64), pageCount: 2 };
  const pdfRoom = await pdfRoomIdFor(target.documentId);
  const anchor = { kind: "pdf-document", quote: { exact: "PDF quote", prefix: "before ", suffix: " after" }, pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: 0, textPosition: { start: 7, end: 16 }, rects: [{ x: 25, y: 50, width: 60, height: 10 }] } };
  const response = await routes.handleCreateLens(request({ roomId: pdfRoom, target, anchor, type: "quick", body: "PDF evidence" }), author, server);
  expect(response.status).toBe(201);
  const { lens } = await response.json() as { lens: Lens };
  const id = await createReport(lens.id);
  expect((await routes.handleAdminGetLens(lens.id, operator).json()).lens.target).toEqual(target);
  await routes.handleDeleteLens(operator, server, lens.id);
  const report = (await reports()).find((row: { id: string }) => row.id === id);
  expect(report.lens.target).toEqual(target);
  expect(report.lens.anchor).toEqual(anchor);
});

test("stored anchor filters distinguish legacy text, image and PDF without changing public reads", async () => {
  const imageLens = await createLens();
  const textResponse = await routes.handleCreateLens(request({ roomId, url, type: "quick", body: "Text context", anchor: { quote: { exact: "Stored text quote" } } }), author, server);
  expect(textResponse.status).toBe(201);
  const textLens = (await textResponse.json()).lens;
  const target = { kind: "pdf-document", documentId: "f".repeat(64), pageCount: 2 };
  const pdfRoom = await pdfRoomIdFor(target.documentId);
  const pdfResponse = await routes.handleCreateLens(request({ roomId: pdfRoom, target, type: "quick", body: "PDF context", anchor: { kind: "pdf-document", quote: { exact: "hello" }, pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: 1, textPosition: { start: 0, end: 5 }, rects: [{ x: 1, y: 2, width: 3, height: 4 }] } } }), author, server);
  expect(pdfResponse.status).toBe(201);
  const pdfLens = (await pdfResponse.json()).lens;
  for (const [kind, expected] of [["text", textLens], ["image-annotation", imageLens], ["pdf-document", pdfLens]] as const) {
    const path = `/api/admin/lenses?anchorKind=${kind}`;
    const response = routes.handleAdminListLenses(request(undefined, path), operator);
    const rows = (await response.json()).lenses;
    expect(rows.some((lens: { id: string }) => lens.id === expected.id)).toBe(true);
    expect(rows.every((lens: { anchor: { kind?: string } }) => (lens.anchor.kind ?? "text") === kind)).toBe(true);
    expect(routes.handleAdminListLenses(request(undefined, path), author).status).toBe(403);
  }
  expect(routes.handleAdminListLenses(request(undefined, "/api/admin/lenses?anchorKind=unknown"), operator).status).toBe(400);
  const combined = await routes.handleAdminListLenses(request(undefined, `/api/admin/lenses?anchorKind=image-annotation&room=${roomId}&author=${author.sub}&reported=1`), operator).json();
  expect(combined.lenses.length).toBeGreaterThan(0);
  expect(combined.lenses.every((lens: { reportCount: number; roomId: string; author: { id: string } }) => lens.reportCount > 0 && lens.roomId === roomId && lens.author.id === author.sub)).toBe(true);
});

test("page diagnostics count Lens once across reactions/reports and title searches preserve the whole room", async () => {
  const pageUrl = "https://example.com/diagnostics";
  const pageRoom = await roomIdFor(pageUrl);
  const lensIds: string[] = [];
  for (let index = 0; index < 3; index++) {
    const response = await routes.handleCreateLens(request({ roomId: pageRoom, url: pageUrl, pageTitle: index === 0 ? "Unique diagnostic title" : "Changed title", type: "quick", body: `Context ${index}`, anonymous: index < 2, anchor: { quote: { exact: "Stored quote" } } }), author, server);
    expect(response.status).toBe(201);
    lensIds.push((await response.json()).lens.id);
  }
  db.query("INSERT INTO reactions (lens_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)").run(lensIds[0], author.sub, "like", Date.now());
  db.query("INSERT INTO reactions (lens_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)").run(lensIds[0], reporter.sub, "like", Date.now());
  await createReport(lensIds[0]); await createReport(lensIds[0]); await createReport(lensIds[1]);
  for (const q of [pageRoom, "Unique diagnostic title", "diagnostics"]) {
    const response = routes.handleAdminListPages(request(undefined, `/api/admin/pages?q=${encodeURIComponent(q)}`), operator);
    const page = (await response.json()).pages.find((row: { roomId: string }) => row.roomId === pageRoom);
    expect(page.lensCount).toBe(3); expect(page.anonymousCount).toBe(2);
    expect(page.authorCount).toBe(1); expect(page.reactionCount).toBe(2);
    expect(page.reportCount).toBe(3); expect(page.openReportCount).toBe(3);
    expect(page.pageTitle).toBeTruthy(); expect(page.firstLensAt <= page.lastLensAt).toBe(true);
  }
  const lens = (await routes.handleAdminListLenses(request(undefined, `/api/admin/lenses?q=${lensIds[0]}`), operator).json()).lenses[0];
  expect(lens.reactionCount).toBe(2); expect(lens.reportCount).toBe(2); expect(lens.openReportCount).toBe(2);
  expect(routes.handleAdminListPages(request(), author).status).toBe(403);
  expect(routes.handleAdminListUsers(request(), author).status).toBe(403);
  await routes.handleDeleteLens(operator, server, lensIds[0]);
  const page = (await routes.handleAdminListPages(request(undefined, `/api/admin/pages?q=${pageRoom}`), operator).json()).pages[0];
  expect(page.lensCount).toBe(2); expect(page.anonymousCount).toBe(1); expect(page.reportCount).toBe(1);
});

test("non-operators cannot read evidence/audit or change moderation state", async () => {
  const lens = await createLens(); const id = await createReport(lens.id); const count = (await audit()).length;
  expect(routes.handleListReports(request(), author).status).toBe(403);
  expect(routes.handleAdminListLenses(request(), author).status).toBe(403);
  expect(routes.handleAdminGetLens(lens.id, author).status).toBe(403);
  expect(routes.handleAdminAudit(request(), author).status).toBe(403);
  expect((await routes.handleUpdateReport(request({ status: "reviewed" }), author, id)).status).toBe(403);
  expect((await routes.handleDeleteLens(author, server, lens.id)).status).toBe(403);
  expect((await routes.handleRevokeUserTokens(request({ userId: reporter.sub }), author)).status).toBe(403);
  await routes.handleDeleteLens(operator, server, lens.id);
  expect(routes.handleAdminGetLens(lens.id, author).status).toBe(403);
  expect((await audit()).length).toBe(count + 1);
});

test("failed audit insert rolls back review, Lens deletion and token revocation", async () => {
  const lens = await createLens(); const id = await createReport(lens.id); const count = broadcasts.length;
  db.exec("CREATE TRIGGER reject_operator_audit BEFORE INSERT ON operator_audit BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END");
  try {
    await expect(routes.handleUpdateReport(request({ status: "reviewed" }), operator, id)).rejects.toThrow("audit unavailable");
    expect((await reports()).find((row: { id: string }) => row.id === id).status).toBe("open");
    await expect(routes.handleDeleteLens(operator, server, lens.id)).rejects.toThrow("audit unavailable");
    expect(routes.handleGetLensById(lens.id, reporter).status).toBe(200);
    expect(db.query("SELECT * FROM deleted_lens_evidence WHERE lens_id = ?").all(lens.id)).toHaveLength(0);
    expect(broadcasts.length).toBe(count);
    await expect(routes.handleRevokeUserTokens(request({ userId: reporter.sub }), operator)).rejects.toThrow("audit unavailable");
    expect(db.query("SELECT * FROM token_revocations WHERE user_id = ?").all(reporter.sub)).toHaveLength(0);
  } finally { db.exec("DROP TRIGGER reject_operator_audit"); }
});

test("token revocation is durable, audited and invalidates an issued token", async () => {
  const token = await signToken(reporter.sub);
  expect(await verifyToken(token)).not.toBeNull();
  expect((await routes.handleRevokeUserTokens(request({ userId: reporter.sub, note: "Abuse response" }), operator)).status).toBe(200);
  expect(await verifyToken(token)).toBeNull();
  expect((await audit()).some((action: { action: string; note: string }) => action.action === "user.revoke" && action.note === "Abuse response")).toBe(true);
});

test("invalid or missing moderation targets do not emit audit events", async () => {
  const count = (await audit()).length;
  expect((await routes.handleUpdateReport(request({ status: "unknown" }), operator, "missing")).status).toBe(400);
  expect((await routes.handleUpdateReport(request({ status: "reviewed" }), operator, "missing")).status).toBe(404);
  expect((await routes.handleRevokeUserTokens(request({ userId: "missing" }), operator)).status).toBe(404);
  expect((await routes.handleRevokeUserTokens(request({ userId: 123 }), operator)).status).toBe(400);
  expect((await audit()).length).toBe(count);
});

test("audit and evidence survive reopening and migration reruns", () => {
  const databasePath = join(fixture, "persisted.db");
  writeFileSync(databasePath, db.serialize());
  const result = Bun.spawnSync([process.execPath, "-e", `
    const { db } = await import("./apps/server/src/db.ts");
    if (db.query("SELECT COUNT(*) AS n FROM operator_activity_days").get().n < 1) throw Error("activity lost");
    if (db.query("SELECT COUNT(*) AS n FROM operator_audit").get().n < 1) throw Error("audit lost");
    if (db.query("SELECT COUNT(*) AS n FROM deleted_lens_evidence").get().n < 1) throw Error("evidence lost");
    if (db.query("SELECT COUNT(*) AS n FROM schema_migrations WHERE id = 6").get().n !== 1) throw Error("migration rerun");
  `], { env: { ...process.env, LUMEN_DB: databasePath } });
  expect(result.exitCode).toBe(0);
});


async function analytics(days = "3") {
  return routes.handleAdminAnalytics(request(undefined, `/api/admin/analytics?days=${days}`), operator).json();
}

test("activity is durable action history, separate from live inventory and protected from fan-out", async () => {
  const before = await analytics();
  const lens = await createLens();
  for (const kind of [REACTION_KINDS[0], REACTION_KINDS[0], REACTION_KINDS[0]]) {
    expect((await routes.handleToggleReaction(request({ lensId: lens.id, kind }), reporter, server)).status).toBe(200);
  }
  await createReport(lens.id); await createReport(lens.id);
  const live = await analytics();
  const delta = (kind: string) => live.activity.totals[kind] - before.activity.totals[kind];
  expect(delta("lens_created")).toBe(1);
  expect(delta("reaction_added")).toBe(2);
  expect(delta("reaction_removed")).toBe(1);
  expect(delta("lens_reported")).toBe(2);
  const page = live.topPages.find((row: { roomId: string }) => row.roomId === roomId);
  const counts = db.query<{ n: number; anonymous: number }, [string]>("SELECT COUNT(*) AS n, SUM(anonymous) AS anonymous FROM lenses WHERE room_id = ?").get(roomId)!;
  expect(page.lensCount).toBe(counts.n); expect(page.anonymousCount).toBe(counts.anonymous);
  await routes.handleDeleteLens(operator, server, lens.id);
  const deleted = await analytics();
  expect(deleted.activity.totals.lens_created).toBe(live.activity.totals.lens_created);
  expect(deleted.activity.totals.reaction_added).toBe(live.activity.totals.reaction_added);
  expect(deleted.activity.totals.lens_deleted).toBe(live.activity.totals.lens_deleted + 1);
  expect(deleted.totals.lenses).toBe(live.totals.lenses - 1);
  expect(deleted.activity.daily).toHaveLength(3);
  expect(deleted.activity.timezone).toBe("UTC");
  expect(deleted.activity.historicalBackfill).toBe(false);
  expect(deleted.activity.startedAt).toBeGreaterThan(0);
});

test("activity failure rolls back public mutations and emits no broadcast", async () => {
  const lens = await createLens();
  const before = await analytics(); const count = broadcasts.length;
  // Exercise both the first write and the conflict/update path of the UPSERT.
  db.exec("CREATE TRIGGER reject_activity_insert BEFORE INSERT ON operator_activity_days BEGIN SELECT RAISE(ABORT, 'activity unavailable'); END");
  try {
    await expect(createLens()).rejects.toThrow("activity unavailable");
    await expect(routes.handleCreateReport(request({ lensId: lens.id }), reporter)).rejects.toThrow("activity unavailable");
    await expect(routes.handleToggleReaction(request({ lensId: lens.id, kind: REACTION_KINDS[0] }), reporter, server)).rejects.toThrow("activity unavailable");
    await expect(routes.handleDeleteLens(operator, server, lens.id)).rejects.toThrow("activity unavailable");
    const after = await analytics();
    expect(after.totals).toEqual(before.totals); expect(after.activity.totals).toEqual(before.activity.totals);
    expect(routes.handleGetLensById(lens.id, reporter).status).toBe(200);
    expect(db.query("SELECT lens_id FROM deleted_lens_evidence WHERE lens_id = ?").get(lens.id)).toBeNull();
    expect(broadcasts.length).toBe(count);
  } finally { db.exec("DROP TRIGGER reject_activity_insert"); }
});

test("analytics validates windows and keeps operator access control", async () => {
  for (const days of ["", "NaN", "Infinity", "0", "-1", "366", "1.5"]) {
    expect(routes.handleAdminAnalytics(request(undefined, `/api/admin/analytics?days=${days}`), operator).status).toBe(400);
  }
  expect(routes.handleAdminAnalytics(request(), author).status).toBe(403);
  expect((await analytics("365")).activity.daily).toHaveLength(365);
  const { readActivity, recordActivity } = await import("./operator-analytics.ts");
  const now = Date.UTC(2040, 0, 2, 0, 1);
  db.transaction(() => {
    recordActivity("lens_created", Date.UTC(2040, 0, 1, 23, 59));
    recordActivity("lens_created", now);
  })();
  const window = readActivity(2, now);
  expect(window.daily.map(row => row.day)).toEqual(["2040-01-01", "2040-01-02"]);
  expect(window.totals.lens_created).toBe(2);
  expect(readActivity(1, now).totals.lens_created).toBe(1);
  expect(readActivity(2, Date.UTC(2040, 0, 5)).daily.every(row => Object.values(row.counts).every(value => value === 0))).toBe(true);
});
