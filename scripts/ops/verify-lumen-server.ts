// Isolated HTTP + authenticated two-socket acceptance. Never uses the live database.
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import assert from "node:assert/strict";

const scratch = mkdtempSync(join(tmpdir(), "lumen-ops-acceptance-"));
const database = join(scratch, "lumen.db");
const keys = join(scratch, "keys.json");
const restored = !!process.env.LUMEN_ACCEPTANCE_DB;
let child: ReturnType<typeof Bun.spawn> | undefined;
const sockets: WebSocket[] = [];
const reserve = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
const port = reserve.port!;
reserve.stop(true);
const base = `http://127.0.0.1:${port}`;
let originalLensCount = 0;

async function start() {
  child = Bun.spawn([process.execPath, "apps/server/src/index.ts"], {
    env: { ...process.env, PORT: String(port), LUMEN_DB: database, LUMEN_KEYS: keys,
      LUMEN_OPERATOR_HANDLES: "ops_acceptance", LUMEN_OPERATOR_USER_IDS: "", LUMEN_INVITES_REQUIRED: "",
      LUMEN_TURN_SECRET: "", LUMEN_TURN_URLS: "", LUMEN_STUN_URLS: "" },
    stdout: "ignore", stderr: "inherit",
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(base + "/api/health")).ok) return; } catch { /* startup */ }
    await Bun.sleep(100);
  }
  throw Error("Isolated server did not start");
}

async function stop() {
  child?.kill();
  await child?.exited;
  child = undefined;
}

async function request(path: string, token?: string, body?: object) {
  return fetch(base + path, { method: body ? "POST" : "GET", headers: {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { "Content-Type": "application/json" } : {}),
  }, body: body ? JSON.stringify(body) : undefined });
}

async function connect(token: string) {
  const ws = new WebSocket(base.replace("http:", "ws:") + "/ws", ["lumen.v1", `lumen-token.${token}`]);
  sockets.push(ws);
  const messages: Array<Record<string, any>> = [];
  ws.addEventListener("message", event => messages.push(JSON.parse(String(event.data))));
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("WebSocket upgrade timed out")), 5000);
    ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
    ws.addEventListener("error", () => { clearTimeout(timeout); reject(Error("WebSocket upgrade failed")); }, { once: true });
  });
  async function wait(type: string, predicate = (_event: Record<string, any>) => true) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const match = messages.find(event => event.type === type && predicate(event));
      if (match) return match;
      await Bun.sleep(20);
    }
    throw Error(`Missing ${type} event`);
  }
  ws.send(JSON.stringify({ type: "subscribe", roomId: "a".repeat(64) }));
  await wait("subscribed");
  return { ws, wait };
}

try {
  if (restored) {
    assert(process.env.LUMEN_ACCEPTANCE_KEYS, "Restored signing keys are required");
    copyFileSync(process.env.LUMEN_ACCEPTANCE_DB!, database);
    copyFileSync(process.env.LUMEN_ACCEPTANCE_KEYS!, keys);
    const snapshot = new Database(database, { readonly: true });
    originalLensCount = (snapshot.query("SELECT count(*) n FROM lenses").get() as { n: number }).n;
    assert.deepEqual(snapshot.query("PRAGMA quick_check").all(), [{ quick_check: "ok" }]);
    snapshot.close();
  } else {
    const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    writeFileSync(keys, JSON.stringify({ privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) }));
  }
  await start();
  assert.equal((await request("/api/status")).status, 401);
  const operatorResponse = await request("/api/redeem", undefined, { handle: "ops_acceptance" });
  assert.equal(operatorResponse.status, 200);
  const operator = await operatorResponse.json() as { token: string };
  const viewer = await (await request("/api/redeem", undefined, { handle: "ops_viewer" })).json() as { token: string };
  assert.equal((await request("/api/status", viewer.token)).status, 403);
  const readStatus = async () => (await request("/api/status", operator.token)).json() as Promise<any>;
  const status = await readStatus();
  assert.equal(status.ok, true);
  assert.equal(status.dbWritable, true);
  assert.equal(status.errorWindowMs, 300000);
  const first = await connect(operator.token);
  const second = await connect(viewer.token);
  for (const socket of [first, second]) {
    socket.ws.send(JSON.stringify({ type: "companion_join", visibility: "visible" }));
    await socket.wait("companion_presence");
  }
  first.ws.send(JSON.stringify({ type: "companion_chat", body: "isolated ops acceptance", clientId: "ops-check" }));
  await second.wait("companion_chat", event => event.body === "isolated ops acceptance");
  assert.equal((await readStatus()).ws.connectionCount, 2);
  for (const socket of sockets) socket.close();
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await readStatus()).ws.connectionCount === 0) break;
    await Bun.sleep(20);
  }
  assert.equal((await readStatus()).ws.connectionCount, 0);
  await stop();
  await start();
  assert.equal((await request("/api/lenses?room=" + "a".repeat(64), viewer.token)).status, 200);
  const reconnected = await connect(viewer.token);
  reconnected.ws.close();
  const snapshot = new Database(database, { readonly: true });
  assert.equal((snapshot.query("SELECT count(*) n FROM lenses").get() as { n: number }).n, originalLensCount);
  snapshot.close();
  console.log(JSON.stringify({ passed: true, restored, originalLensCount, checks: ["HTTP auth", "operator status", "committed main DB probe", "authenticated two-user Companion", "socket cleanup", "restart/token recovery", "WebSocket reconnect", "preserved Lens data"] }));
} finally {
  for (const socket of sockets) socket.close();
  await stop();
  rmSync(scratch, { recursive: true, force: true });
}
