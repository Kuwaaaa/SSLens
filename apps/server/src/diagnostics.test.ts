import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequestDiagnostics, ERROR_WINDOW_MS, probeDatabaseWrite } from "./diagnostics.ts";

test("main-database write probe rejects a connection whose TEMP tables are still writable", () => {
  const directory = mkdtempSync(join(tmpdir(), "lumen-diagnostics-"));
  const path = join(directory, "db.sqlite");
  const writer = new Database(path, { create: true });
  try {
    expect(probeDatabaseWrite(writer)).toBe(true);
    expect(probeDatabaseWrite(writer)).toBe(true);
    expect(writer.query("SELECT revision FROM lumen_healthcheck").get()).toEqual({ revision: 2 });
    const reader = new Database(path, { readonly: true });
    try {
      reader.exec("CREATE TEMP TABLE misleading_health (id INTEGER); INSERT INTO misleading_health VALUES (1)");
      expect(probeDatabaseWrite(reader)).toBe(false);
      expect(writer.query("SELECT revision FROM lumen_healthcheck").get()).toEqual({ revision: 2 });
    } finally { reader.close(); }
  } finally { writer.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("request errors count once, include rejected async work and expire after five minutes", async () => {
  let now = 1000;
  const diagnostics = createRequestDiagnostics(() => now);
  const req = new Request("http://localhost/api/lenses");
  await diagnostics.observe(req, () => new Response(null, { status: 500 }));
  await expect(diagnostics.observe(req, async () => { await Promise.resolve(); throw Error("async failure"); })).rejects.toThrow("async failure");
  await diagnostics.observe(req, () => new Response(null, { status: 401 }));
  expect(diagnostics.recentErrorCount()).toBe(2);
  now += ERROR_WINDOW_MS;
  expect(diagnostics.recentErrorCount()).toBe(0);
});

test("slow requests omit credentials, query strings and dynamic identifiers; upgrades remain undefined", async () => {
  let now = 0;
  const logs: string[] = [];
  const diagnostics = createRequestDiagnostics(() => now, line => logs.push(line));
  const response = await diagnostics.observe(new Request("http://localhost/api/lenses/private-id?token=secret"), async () => {
    now += 600;
    return new Response("ok");
  });
  expect(response?.status).toBe(200);
  expect(logs).toHaveLength(1);
  expect(JSON.parse(logs[0])).toEqual({ event: "slow_request", method: "GET", route: "/api/lenses/:id", status: 200, elapsedMs: 600 });
  expect(await diagnostics.observe(new Request("http://localhost/ws?token=secret"), () => undefined)).toBeUndefined();
  expect(diagnostics.recentErrorCount()).toBe(0);
});
