import { afterAll, describe, expect, test } from "bun:test";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import type { Lens } from "@lumen/schema";
import { roomIdFor } from "@lumen/url";

const keysPath = join(tmpdir(), "lumen-image-" + crypto.randomUUID() + ".json");
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
writeFileSync(keysPath, JSON.stringify({ privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) }));
process.env.LUMEN_DB = ":memory:";
process.env.LUMEN_KEYS = keysPath;
const { db } = await import("./db");
const { handleCreateLens, handleListLenses, handleGetLensById, handleUpdateLensAnchor } = await import("./routes");
afterAll(() => unlinkSync(keysPath));
const author = { sub: "image-author", iat: 1, exp: 9999999999 };
const viewer = { sub: "image-viewer", iat: 1, exp: 9999999999 };
for (const user of [author, viewer]) db.query("INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)").run(user.sub, user.sub, Date.now());
const broadcasts: Lens[] = [];
const server = { publish(_room: string, message: string) { broadcasts.push(JSON.parse(message).lens); return 1; } } as unknown as Server<unknown>;
const request = (body: unknown) => new Request("http://localhost/api/lenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const url = "https://example.com/images";
const roomId = await roomIdFor(url);
const anchor = { kind: "image-annotation", image: { src: "https://example.com/a.jpg", sources: ["https://example.com/a.jpg"], occurrence: 0, alt: "Photo", naturalWidth: 800, naturalHeight: 600 } };
const imageAnnotation = { version: 1 as const, objects: [{ id: "s", type: "stroke" as const, x: 0.1, y: 0.2, rotation: 45, color: "#7c3aed", width: 0.004, points: [{ x: 0, y: 0 }, { x: 0.1, y: 0.2 }] }, { id: "t", type: "text" as const, x: 0.5, y: 0.6, rotation: -10, color: "#ef4444", fontSize: 0.04, text: "Here" }] };
const input = { roomId, url, anchor, imageAnnotation, body: "My drawing", type: "quick", anonymous: true };

describe("persistent immutable image Lens", () => {
  test("create, database, broadcast, list and lookup preserve vector content and anonymity", async () => {
    const response = await handleCreateLens(request(input), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.imageAnnotation).toEqual(imageAnnotation);
    expect(lens.canEditAnchor).toBe(false);
    expect(lens.viewerIsAuthor).toBe(true);
    expect(lens.author.id).toBe("anonymous");
    expect(broadcasts.at(-1)?.imageAnnotation).toEqual(imageAnnotation);
    const stored = db.query<{ image_annotation: string }, [string]>("SELECT image_annotation FROM lenses WHERE id = ?").get(lens.id)!;
    expect(JSON.parse(stored.image_annotation)).toEqual(imageAnnotation);
    const list = await handleListLenses(new Request("http://localhost/api/lenses?room=" + roomId), viewer).json() as { lenses: Lens[] };
    expect(list.lenses.find((item) => item.id === lens.id)?.imageAnnotation).toEqual(imageAnnotation);
    expect(list.lenses.find((item) => item.id === lens.id)?.author.id).toBe("anonymous");
    const preview = await handleGetLensById(lens.id, viewer).json() as { lens: Lens };
    expect(preview.lens.imageAnnotation).toEqual(imageAnnotation);
    expect((await handleUpdateLensAnchor(request({ anchor }), author, server, lens.id)).status).toBe(400);
    expect((await handleUpdateLensAnchor(request({ anchor: { quote: { exact: "replace" } } }), author, server, lens.id)).status).toBe(400);
  });
  test("rejects missing content and room mismatch, without affecting text Lens creation", async () => {
    expect((await handleCreateLens(request({ ...input, imageAnnotation: undefined }), author, server)).status).toBe(400);
    expect((await handleCreateLens(request({ ...input, roomId: "f".repeat(64) }), author, server)).status).toBe(400);
    const response = await handleCreateLens(request({ ...input, imageAnnotation: undefined, anchor: { quote: { exact: "text" } } }), author, server);
    expect(response.status).toBe(201);
    const { lens } = await response.json() as { lens: Lens };
    expect(lens.imageAnnotation).toBeUndefined(); expect(lens.canEditAnchor).toBe(true);
  });
});
