import { afterAll, describe, expect, test } from "bun:test";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import { pdfRoomIdFor, roomIdFor } from "@lumen/url";
import type { Lens } from "@lumen/schema";

const keysPath = join(tmpdir(), "lumen-pdf-" + crypto.randomUUID() + ".json");
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
writeFileSync(keysPath, JSON.stringify({ privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) }));
process.env.LUMEN_DB = ":memory:";
process.env.LUMEN_KEYS = keysPath;
const { db } = await import("./db");
const { handleCreateLens, handleListLenses, handleGetLensById, handleUpdateLensAnchor, handleToggleReaction, handleCreateReport } = await import("./routes");
afterAll(() => { unlinkSync(keysPath); });
const author = { sub: "pdf-author", iat: 1, exp: 9999999999 };
const viewer = { sub: "pdf-viewer", iat: 1, exp: 9999999999 };
for (const user of [author, viewer]) db.query("INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)").run(user.sub, user.sub, Date.now());
const broadcasts: Array<{ room: string; payload: unknown }> = [];
const server = { publish(room: string, message: string) { broadcasts.push({ room, payload: JSON.parse(message) }); return 1; } } as unknown as Server<unknown>;
const request = (body: unknown) => new Request("http://localhost/api/lenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const target = { kind: "pdf-document", documentId: "e".repeat(64), pageCount: 2 } as const;
const roomId = await pdfRoomIdFor(target.documentId);
const anchor = { kind: "pdf-document", quote: { exact: "hello", prefix: "before ", suffix: " after" }, pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: 0, textPosition: { start: 7, end: 12 }, rects: [{ x: 25, y: 50, width: 60, height: 10 }] } };
const body = { roomId, target, anchor, type: "quick", body: "Public PDF Lens", anonymous: true };

describe("PDF Lens backend compatibility", () => {
  test("create/list/lookup/repair/reaction/report preserve identity and personal flags", async () => {
    const response = await handleCreateLens(request(body), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.target).toEqual(target);
    expect(lens.url).toBeUndefined();
    expect(lens.pageTitle).toBe("PDF document");
    expect(lens.anchor.quote.prefix).toBe("before ");
    expect(lens.canEditAnchor).toBe(true);
    expect(broadcasts.at(-1)?.room).toBe(roomId);
    const stored = db.query<{ target: string; url: string }, [string]>("SELECT target, url FROM lenses WHERE id = ?").get(lens.id)!;
    expect(stored.url).toBe("");
    expect(JSON.parse(stored.target)).toEqual(target);
    const list = await handleListLenses(new Request("http://localhost/api/lenses?room=" + roomId), viewer).json() as { lenses: Lens[] };
    expect(list.lenses[0].viewerIsAuthor).toBe(false);
    expect(list.lenses[0].canEditAnchor).toBe(false);
    expect(list.lenses[0].author.id).toBe("anonymous");
    const preview = await handleGetLensById(lens.id, viewer).json() as { lens: Lens };
    expect(preview.lens.target).toEqual(target);
    expect(preview.lens.canEditAnchor).toBeUndefined();
    expect((await handleUpdateLensAnchor(request({ anchor }), viewer, server, lens.id)).status).toBe(403);
    expect((await handleUpdateLensAnchor(request({ anchor: { quote: { exact: "webpage" } } }), author, server, lens.id)).status).toBe(400);
    expect((await handleUpdateLensAnchor(request({ anchor: { ...anchor, pdf: { ...anchor.pdf, pageIndex: 2 } } }), author, server, lens.id)).status).toBe(400);
    const repaired = { ...anchor, pdf: { ...anchor.pdf, pageIndex: 1 } };
    expect((await handleUpdateLensAnchor(request({ anchor: repaired }), author, server, lens.id)).status).toBe(200);
    expect((await handleToggleReaction(request({ lensId: lens.id, kind: "\u{1F44D}" }), viewer, server)).status).toBe(200);
    const reacted = await handleListLenses(new Request("http://localhost/api/lenses?room=" + roomId), viewer).json() as { lenses: Lens[] };
    expect(reacted.lenses[0].myReactions).toEqual(["\u{1F44D}"]);
    expect((await handleCreateReport(request({ lensId: lens.id }), viewer)).status).toBe(201);
  });
  test("long PDF targets and high page anchors remain valid without the former 500-page cap", async () => {
    const longTarget = { ...target, documentId: "c".repeat(64), pageCount: 1200 };
    const longRoom = await pdfRoomIdFor(longTarget.documentId);
    const longAnchor = { ...anchor, pdf: { ...anchor.pdf, pageIndex: 1199 } };
    const response = await handleCreateLens(request({ ...body, roomId: longRoom, target: longTarget, anchor: longAnchor }), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.anchor.pdf?.pageIndex).toBe(1199);
    expect((await handleUpdateLensAnchor(request({ anchor: { ...longAnchor, pdf: { ...longAnchor.pdf, pageIndex: 1200 } } }), author, server, lens.id)).status).toBe(400);
  });
  test("room mismatch rejected and legacy webpage target remains unchanged", async () => {
    expect((await handleCreateLens(request({ ...body, roomId: "f".repeat(64) }), author, server)).status).toBe(400);
    const url = "https://example.com/legacy#section";
    const webRoom = await roomIdFor(url);
    const response = await handleCreateLens(request({ roomId: webRoom, url, type: "quick", body: "Web Lens", anchor: { quote: { exact: "legacy text" } } }), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.url).toBe(url);
    expect(lens.target).toBeUndefined();
    expect((await handleUpdateLensAnchor(request({ anchor }), author, server, lens.id)).status).toBe(400);
    const migrations = db.query<{ id: number }, []>("SELECT id FROM schema_migrations ORDER BY id").all();
    expect(migrations.map(row => row.id)).toContain(4);
  });
});


describe("shared region Lens persistence", () => {
  const region = { version: 1, coordinateSpace: "pdf-user-space", target: { kind: "pdf-page", pageIndex: 1 }, rect: { x: 10, y: 20, width: 120, height: 90 } } as const;
  const regionAnchor = { kind: "region", region, quote: { exact: "Region" } };
  const webAnchor = { kind: "region", region: { version: 1, coordinateSpace: "element-fraction", target: { kind: "web-element", selector: "#score", tag: "img" }, rect: { x: .1, y: .2, width: .3, height: .4 } }, quote: { exact: "Region" } };
  test("PDF regions create/list/reload/repair with page and permission checks", async () => {
    const response = await handleCreateLens(request({ ...body, anchor: regionAnchor }), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.anchor.region).toEqual(region);
    const lookup = await handleGetLensById(lens.id, viewer).json() as { lens: Lens };
    expect(lookup.lens.anchor.region).toEqual(region);
    expect(broadcasts.at(-1)?.room).toBe(roomId);
    expect((await handleUpdateLensAnchor(request({ anchor: regionAnchor }), viewer, server, lens.id)).status).toBe(403);
    expect((await handleUpdateLensAnchor(request({ anchor: webAnchor }), author, server, lens.id)).status).toBe(400);
    expect((await handleUpdateLensAnchor(request({ anchor: { ...regionAnchor, region: { ...region, target: { kind: "pdf-page", pageIndex: 2 } } } }), author, server, lens.id)).status).toBe(400);
    expect((await handleUpdateLensAnchor(request({ anchor: regionAnchor }), author, server, lens.id)).status).toBe(200);
    const list = await handleListLenses(new Request("http://localhost/api/lenses?room=" + roomId), viewer).json() as { lenses: Lens[] };
    expect(list.lenses.find(item => item.id === lens.id)?.anchor.region).toEqual(region);
  });
  test("webpage regions use the same API and cannot cross into PDF targets", async () => {
    const url = "https://example.org/region", room = await roomIdFor(url);
    const response = await handleCreateLens(request({ roomId: room, url, anchor: webAnchor, type: "quick", body: "This diagram" }), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.anchor.region?.target.kind).toBe("web-element");
    expect((await handleUpdateLensAnchor(request({ anchor: regionAnchor }), author, server, lens.id)).status).toBe(400);
    expect((await handleCreateLens(request({ ...body, anchor: webAnchor }), author, server)).status).toBe(400);
    expect((await handleCreateLens(request({ roomId: room, url, anchor: regionAnchor, type: "quick", body: "Invalid host" }), author, server)).status).toBe(400);
  });
});
