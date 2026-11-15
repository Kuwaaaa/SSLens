import { afterAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "lumen-migrations-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));
const moduleUrl = new URL("./db.ts", import.meta.url).href;
function migrate(path: string) {
  const result = Bun.spawnSync([process.execPath, "--eval", `
    const { db } = await import(${JSON.stringify(moduleUrl)});
    console.log(JSON.stringify({
      columns: db.query("PRAGMA table_info(lenses)").all().map(r => r.name),
      migrations: db.query("SELECT id, name FROM schema_migrations ORDER BY id").all(),
      lenses: db.query("SELECT id, body, page_title, target FROM lenses").all()
    }));
    db.close();
  `], { env: { ...process.env, LUMEN_DB: path } });
  expect(result.stderr.toString()).toBe("");
  expect(result.exitCode).toBe(0);
  return JSON.parse(result.stdout.toString());
}

test("legacy Roadmap migration IDs do not prevent Lens columns from being added", () => {
  const path = join(directory, "legacy.db");
  const db = new Database(path);
  db.exec(`
    CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES (1, 'baseline core schema', 1), (2, 'report review queue', 2),
      (3, 'roadmap studio', 3), (4, 'roadmap feature notebook fields', 4),
      (5, 'image annotation vector content', 5), (6, 'operator evidence and audit trail', 6);
    CREATE TABLE lenses (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, url TEXT NOT NULL,
      author_id TEXT NOT NULL, anonymous INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]', body TEXT NOT NULL, refs TEXT NOT NULL DEFAULT '[]',
      anchor TEXT NOT NULL, created_at INTEGER NOT NULL, image_annotation TEXT);
    INSERT INTO lenses (id, room_id, url, author_id, type, body, anchor, created_at)
      VALUES ('existing', 'room', 'https://example.com/', 'author', 'quick', 'Keep this Lens', '{}', 1);
    CREATE TABLE legacy_roadmap_data (body TEXT);
    INSERT INTO legacy_roadmap_data VALUES ('Keep roadmap data');
  `);
  db.close();
  const first = migrate(path);
  expect(first.columns).toContain("page_title");
  expect(first.columns).toContain("target");
  expect(first.lenses).toEqual([{ id: "existing", body: "Keep this Lens", page_title: null, target: null }]);
  expect(first.migrations.find((row: {id: number}) => row.id === 3).name).toBe("roadmap studio");
  expect(migrate(path)).toEqual(first);
  const reopened = new Database(path, { readonly: true });
  expect(reopened.query("SELECT body FROM legacy_roadmap_data").get()).toEqual({ body: "Keep roadmap data" });
  reopened.close();
});

test("fresh databases apply all migrations and reopen without duplicate columns", () => {
  const path = join(directory, "fresh.db");
  const first = migrate(path);
  expect(first.migrations.map((row: {id: number}) => row.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(migrate(path)).toEqual(first);
});
