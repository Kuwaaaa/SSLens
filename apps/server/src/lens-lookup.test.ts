import { afterAll, describe, expect, test } from "bun:test";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const keysPath = join(tmpdir(), "lumen-lookup-" + crypto.randomUUID() + ".json");
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
writeFileSync(keysPath, JSON.stringify({
  privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
  publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey),
}));
process.env.LUMEN_DB = ":memory:";
process.env.LUMEN_KEYS = keysPath;

const { db } = await import("./db.ts");
const { handleGetLensById } = await import("./routes.ts");
const { ulid } = await import("./ulid.ts");
const authorId = "lookup-author";
const viewerId = "lookup-viewer";
const lensId = ulid();
db.query("INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)").run(authorId, "Author", Date.now());
db.query("INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)").run(viewerId, "Viewer", Date.now());
db.query("INSERT INTO lenses (id, room_id, url, page_title, author_id, anonymous, type, tags, body, refs, anchor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
  .run(lensId, "a".repeat(64), "https://example.com/article", "A formula article", authorId, 1, "quick", "[]", "A term", "[]", JSON.stringify({ quote: { exact: "term" } }), Date.now());

afterAll(() => {
  unlinkSync(keysPath);
});

const viewer = { sub: viewerId, iat: 1, exp: 9999999999 };

describe("cross-page Lens lookup", () => {
  test("returns source context without revealing an anonymous author", async () => {
    const response = handleGetLensById(lensId, viewer);
    const data = await response.json() as {
      lens: {
        url: string;
        pageTitle: string;
        author: { id: string; handle: string };
        reactions?: unknown;
        myReactions?: unknown;
        replyCount?: unknown;
        saveCount?: unknown;
        viewerIsAuthor?: unknown;
        canEditAnchor?: unknown;
      };
    };
    expect(response.status).toBe(200);
    expect(data.lens.url).toBe("https://example.com/article");
    expect(data.lens.pageTitle).toBe("A formula article");
    expect(data.lens.author).toEqual({ id: "anonymous", handle: "Anonymous" });
    expect(data.lens.reactions).toBeUndefined();
    expect(data.lens.myReactions).toBeUndefined();
    expect(data.lens.replyCount).toBeUndefined();
    expect(data.lens.saveCount).toBeUndefined();
    expect(data.lens.viewerIsAuthor).toBeUndefined();
    expect(data.lens.canEditAnchor).toBeUndefined();
  });

  test("uses an indistinguishable 404 for absent and malformed ids", async () => {
    const absent = handleGetLensById(ulid(), viewer);
    const malformed = handleGetLensById("invalid", viewer);
    expect(absent.status).toBe(404);
    expect(await absent.json()).toEqual(await malformed.json());
  });
});
