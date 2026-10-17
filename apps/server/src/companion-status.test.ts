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


describe("Companion rich event routing", () => {
  test("keeps gestures and listening private to opted-in page participants", () => {
    const roomId = "b".repeat(64), otherRoom = "c".repeat(64);
    const deliveries: Array<{topic:string; event:Record<string,unknown>}> = [];
    setServerRef({publish(topic:string, payload:string) {deliveries.push({topic,event:JSON.parse(payload)});}} as unknown as Server<WSData>);
    const socket = (userId:string) => {
      const direct: Array<Record<string,unknown>> = [];
      const connection = {data:{user:{sub:userId,iat:1,exp:9999999999},roomId:null,companionRoomId:null},send(payload:string){direct.push(JSON.parse(payload));},subscribe(){},unsubscribe(){},publish(topic:string,payload:string){deliveries.push({topic,event:JSON.parse(payload)});}} as unknown as ServerWebSocket<WSData>;
      return {connection,direct};
    };
    const a=socket("rich-a"), b=socket("rich-b"), observer=socket("rich-observer"), foreign=socket("rich-foreign");
    const send=(client:ReturnType<typeof socket>, message:unknown) => websocket.message(client.connection, JSON.stringify(message));
    for (const client of [a,b,observer]) send(client,{type:"subscribe",roomId});
    send(foreign,{type:"subscribe",roomId:otherRoom}); send(foreign,{type:"companion_join"});
    const gesture = {type:"companion_expression",expression:{kind:"point",anchor:{quote:{exact:"a sentence"}}}};
    send(observer,gesture); expect(deliveries.filter(x=>x.event.type==="companion_expression")).toHaveLength(0);
    send(a,{type:"companion_join"}); send(a,gesture);
    const delivery = deliveries.find(x=>x.event.type==="companion_expression")!;
    expect(delivery.topic).toBe(`companion:${roomId}`);
    const event = delivery.event.event as {id:string;userId:string}; expect(event.userId).toBe("rich-a");
    send(a,{type:"companion_listening",command:{action:"add",url:"https://example.org/music.mp3",title:"music"}});
    expect(deliveries.find(x=>x.event.type==="companion_listening_state")?.topic).toBe(`companion:${roomId}`);
    send(b,{type:"companion_join"});
    expect((b.direct.find(x=>x.type==="companion_expression_history")?.events as unknown[])).toHaveLength(1);
    expect((b.direct.find(x=>x.type==="companion_listening_state")?.state as {current:{title:string}}).current.title).toBe("music");
    send(foreign,{type:"companion_point_seen",pointId:event.id});
    expect(deliveries.filter(x=>x.event.type==="companion_point_seen")).toHaveLength(0);
    send(b,{type:"companion_point_seen",pointId:event.id});
    expect(deliveries.filter(x=>x.event.type==="companion_point_seen")).toHaveLength(1);
    expect(deliveries.filter(x=>x.topic===roomId).every(x=>x.event.type==="presence_join" || x.event.type==="companion_status")).toBe(true);
    const before=deliveries.length;
    send(a,{type:"companion_expression",expression:{kind:"fx",fx:{primitive:"script"}}});
    websocket.message(a.connection,"null"); websocket.message(a.connection,'[]');
    expect(deliveries.length).toBe(before);
    send(a,{type:"companion_leave"}); send(b,{type:"companion_leave"}); send(a,{type:"companion_join"});
    expect((a.direct.filter(x=>x.type==="companion_listening_state").at(-1)?.state as {current:unknown}).current).toBeNull();
    send(a,{type:"companion_leave"}); send(foreign,{type:"companion_leave"});
  });
});
