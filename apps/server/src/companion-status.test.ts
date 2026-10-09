import { afterAll, describe, expect, test } from "bun:test";
import { unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server, ServerWebSocket } from "bun";

import type { WSData } from "./ws.ts";

const keysPath = join(tmpdir(), `lumen-companion-${crypto.randomUUID()}.json`);
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
writeFileSync(keysPath, JSON.stringify({
  privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
  publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey),
}));
process.env.LUMEN_DB = ":memory:";
process.env.LUMEN_KEYS = keysPath;

const { websocket, setServerRef } = await import("./ws.ts");

afterAll(() => unlinkSync(keysPath));

describe("Companion occupancy", () => {
  test("shares only occupancy with page observers and detail with joined sockets", () => {
    const roomId = "a".repeat(64);
    const deliveries: Array<{ topic: string; event: { type: string; [key: string]: unknown } }> = [];
    const server = {
      publish(topic: string, payload: string) {
        deliveries.push({ topic, event: JSON.parse(payload) });
      },
    } as unknown as Server<WSData>;
    setServerRef(server);

    function socket(userId: string) {
      const direct: Array<{ type: string; [key: string]: unknown }> = [];
      const topics = new Set<string>();
      const connection = {
        data: { user: { sub: userId, iat: 1, exp: 9999999999 }, roomId: null, companionRoomId: null },
        send(payload: string) { direct.push(JSON.parse(payload)); },
        subscribe(topic: string) { topics.add(topic); },
        unsubscribe(topic: string) { topics.delete(topic); },
        publish(topic: string, payload: string) {
          deliveries.push({ topic, event: JSON.parse(payload) });
        },
      } as unknown as ServerWebSocket<WSData>;
      return { connection, direct, topics };
    }

    const participant = socket("participant");
    const observer = socket("observer");
    websocket.message(participant.connection, JSON.stringify({ type: "subscribe", roomId }));
    websocket.message(observer.connection, JSON.stringify({ type: "subscribe", roomId }));
    expect(observer.direct.find((event) => event.type === "companion_status")).toEqual({
      type: "companion_status", occupied: false,
    });

    websocket.message(participant.connection, JSON.stringify({ type: "companion_join" }));
    expect(observer.topics.has(`companion:${roomId}`)).toBe(false);
    expect(participant.topics.has(`companion:${roomId}`)).toBe(true);
    expect(deliveries.filter(({ topic }) => topic === roomId)
      .filter(({ event }) => event.type.startsWith("companion_"))).toEqual([
      { topic: roomId, event: { type: "companion_status", occupied: true } },
    ]);

    websocket.message(participant.connection, JSON.stringify({ type: "companion_chat", body: "hello" }));
    expect(deliveries.find(({ event }) => event.type === "companion_chat")?.topic).toBe(`companion:${roomId}`);

    websocket.message(observer.connection, JSON.stringify({ type: "companion_join" }));
    websocket.message(participant.connection, JSON.stringify({ type: "companion_leave" }));
    expect(participant.topics.has(`companion:${roomId}`)).toBe(false);
    expect(participant.direct.at(-1)).toEqual({ type: "companion_status", occupied: true });
    websocket.message(observer.connection, JSON.stringify({ type: "companion_leave" }));
    expect(deliveries.filter(({ topic, event }) => topic === roomId && event.type === "companion_status")
      .map(({ event }) => event.occupied)).toEqual([true, true, true, false]);
  });
});
