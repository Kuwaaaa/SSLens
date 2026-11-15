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
  test("acknowledges nonces, deduplicates retries, and reports validation and rate-limit rejection", () => {
    const roomId = "d".repeat(64);
    const direct: Array<Record<string, unknown>> = [];
    const published: Array<Record<string, unknown>> = [];
    setServerRef({ publish() {} } as unknown as Server<WSData>);
    const connection = {
      data: { user: { sub: "chat-feedback", iat: 1, exp: 9999999999 }, roomId: null, companionRoomId: null },
      send(payload: string) { direct.push(JSON.parse(payload)); }, subscribe() {}, unsubscribe() {},
      publish(_topic: string, payload: string) { published.push(JSON.parse(payload)); },
    } as unknown as ServerWebSocket<WSData>;
    const send = (message: unknown) => websocket.message(connection, JSON.stringify(message));
    send({ type: "companion_chat", clientId: "not-joined", body: "hello" });
    expect(direct.at(-1)).toEqual({ type: "companion_chat_failed", clientId: "not-joined" });
    send({ type: "subscribe", roomId }); send({ type: "companion_join" });
    send({ type: "companion_chat", clientId: "empty", body: "   " });
    expect(direct.at(-1)).toEqual({ type: "companion_chat_failed", clientId: "empty" });
    send({ type: "companion_chat", clientId: "accepted", body: "hello" });
    const echo = direct.at(-1);
    expect(echo?.clientId).toBe("accepted");
    send({ type: "companion_chat", clientId: "accepted", body: "hello" });
    expect(direct.at(-1)).toEqual(echo);
    expect(published.filter(event => event.type === "companion_chat")).toHaveLength(1);
    for (let index = 0; index < 10; index++) send({ type: "companion_chat", clientId: `burst-${index}`, body: "hello" });
    expect(direct.at(-1)).toEqual({ type: "companion_chat_failed", clientId: "burst-9" });
    send({ type: "companion_leave" });
  });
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


describe("Companion lurk membership", () => {
  function room() {
    const roomId = crypto.randomUUID().replaceAll("-", "").repeat(2);
    type Event = Record<string, unknown>;
    const sockets: Array<{ connection: ServerWebSocket<WSData>; events: Event[]; topics: Set<string> }> = [];
    const broadcasts: Event[] = [];
    const publish = (topic: string, payload: string, except?: ServerWebSocket<WSData>) => {
      const event = JSON.parse(payload);
      broadcasts.push(event);
      for (const socket of sockets) if (socket.connection !== except && socket.topics.has(topic)) socket.events.push(event);
    };
    setServerRef({ publish } as unknown as Server<WSData>);
    const socket = (userId: string) => {
      const events: Event[] = [], topics = new Set<string>();
      const connection = {
        data: { user: { sub: userId, iat: 1, exp: 9999999999 }, roomId: null, companionRoomId: null },
        send(payload: string) { events.push(JSON.parse(payload)); },
        subscribe(topic: string) { topics.add(topic); },
        unsubscribe(topic: string) { topics.delete(topic); },
        publish(topic: string, payload: string) { publish(topic, payload, connection); },
      } as unknown as ServerWebSocket<WSData>;
      const client = { connection, events, topics };
      sockets.push(client);
      websocket.open(connection);
      websocket.message(connection, JSON.stringify({ type: "subscribe", roomId }));
      return client;
    };
    const send = (client: ReturnType<typeof socket>, event: Event) => websocket.message(client.connection, JSON.stringify(event));
    const close = () => { for (const client of sockets) websocket.close(client.connection); };
    return { socket, send, close, broadcasts, roomId };
  }

  test("lurkers are invisible to presence and occupancy and leave silently", () => {
    const r = room(), a = r.socket("lurk-a"), b = r.socket("lurk-b");
    try {
      for (const client of [a, b]) r.send(client, { type: "companion_join", visibility: "lurk" });
      expect(a.topics.has(`companion:${r.roomId}`)).toBe(true);
      expect(a.events.find(event => event.type === "companion_presence")?.users).toEqual([]);
      expect(b.events.at(-1)).toEqual({ type: "companion_status", occupied: false });
      expect(r.broadcasts.filter(event => event.type === "companion_joined")).toHaveLength(0);
      r.send(a, { type: "companion_leave" });
      expect(r.broadcasts.filter(event => event.type === "companion_left")).toHaveLength(0);
    } finally { r.close(); }
  });

  test("lurkers receive live chat, history, expressions, presence and listening without revealing", () => {
    const r = room(), writer = r.socket("lurk-writer"), reader = r.socket("lurk-reader");
    try {
      r.send(reader, { type: "companion_join", visibility: "lurk" });
      r.send(writer, { type: "companion_join" });
      r.send(writer, { type: "companion_chat", body: "hello", clientId: "live" });
      r.send(writer, { type: "companion_expression", expression: { kind: "point", anchor: { quote: { exact: "hello" } } } });
      r.send(writer, { type: "companion_listening", command: { action: "add", url: "https://example.org/track.mp3", title: "track" } });
      for (const type of ["companion_joined", "companion_chat", "companion_expression", "companion_listening_state"]) {
        expect(reader.events.some(event => event.type === type)).toBe(true);
      }
      r.send(reader, { type: "companion_join", visibility: "lurk" });
      expect(reader.events.filter(event => event.type === "companion_presence").at(-1)?.users).toEqual(["lurk-writer"]);
      expect((reader.events.find(event => event.type === "companion_chat_history" && (event.messages as unknown[]).length)?.messages as unknown[])).toHaveLength(1);
    } finally { r.close(); }
  });

  test.each(["chat", "emoji", "expression", "point_seen", "listening"])("first valid %s reveals before relaying and invalid events stay private", action => {
    const r = room(), reader = r.socket(`reveal-${action}`), writer = r.socket(`source-${action}`);
    try {
      r.send(writer, { type: "companion_join" });
      r.send(writer, { type: "companion_expression", expression: { kind: "point", anchor: { quote: { exact: "hello" } } } });
      const point = (r.broadcasts.find(event => event.type === "companion_expression")?.event as { id: string }).id;
      r.send(reader, { type: "companion_join", visibility: "lurk" });
      r.send(reader, { type: "companion_chat", body: " " });
      r.send(reader, { type: "companion_expression", expression: {} });
      expect(r.broadcasts.filter(event => event.type === "companion_joined" && event.userId === `reveal-${action}`)).toHaveLength(0);
      const before = r.broadcasts.length;
      const events: Record<string, Record<string, unknown>> = {
        chat: { type: "companion_chat", body: "hello", clientId: "reveal" },
        emoji: { type: "companion_emoji", emoji: "\u{1F44B}", edge: "left", y: .5 },
        expression: { type: "companion_expression", expression: { kind: "point", anchor: { quote: { exact: "hello" } } } },
        point_seen: { type: "companion_point_seen", pointId: point },
        listening: { type: "companion_listening", command: { action: "add", url: "https://example.org/track.mp3", title: "track" } },
      };
      r.send(reader, events[action]);
      expect(r.broadcasts.slice(before).map(event => event.type)).toEqual(["companion_joined", "companion_status", action === "listening" ? "companion_listening_state" : `companion_${action}`]);
      expect((reader.events.filter(event => event.type === "companion_joined").at(-1)?.users as string[])).toContain(`reveal-${action}`);
      if (action === "chat") {
        r.send(reader, events[action]);
        expect(r.broadcasts.slice(before).filter(event => event.type === "companion_chat")).toHaveLength(1);
      }
    } finally { r.close(); }
  });

  test("reveal spans tabs, refcounts survive the revealing tab closing, and new lurk tabs inherit visibility", () => {
    const r = room(), a = r.socket("tabs"), b = r.socket("tabs");
    try {
      for (const client of [a, b]) r.send(client, { type: "companion_join", visibility: "lurk" });
      r.send(a, { type: "companion_chat", body: "here" });
      expect(b.events.find(event => event.type === "companion_joined")?.users).toEqual(["tabs"]);
      r.send(a, { type: "companion_leave" });
      expect(r.broadcasts.filter(event => event.type === "companion_left")).toHaveLength(0);
      const c = r.socket("tabs");
      r.send(c, { type: "companion_join", visibility: "lurk" });
      expect(c.events.find(event => event.type === "companion_presence")?.users).toEqual(["tabs"]);
      r.send(b, { type: "companion_leave" });
      r.send(c, { type: "companion_leave" });
      expect(r.broadcasts.filter(event => event.type === "companion_left")).toHaveLength(1);
    } finally { r.close(); }
  });

  test("legacy joins are visible and invalid visibility is rejected", () => {
    const r = room(), a = r.socket("legacy");
    try {
      r.send(a, { type: "companion_join", visibility: "hidden" });
      expect(a.connection.data.companionRoomId).toBeNull();
      r.send(a, { type: "companion_join" });
      expect(a.events.find(event => event.type === "companion_presence")?.users).toEqual(["legacy"]);
      expect(a.events.at(-1)).toEqual({ type: "companion_status", occupied: true });
    } finally { r.close(); }
  });
});

describe("Peer audio room authorization",()=>{
  test("binds sources to sockets and keeps uploaders lurking while rejecting cross-room routes",()=>{
    const deliveries:Array<Record<string,unknown>>=[];
    setServerRef({publish(_topic:string,payload:string){deliveries.push(JSON.parse(payload));}} as unknown as Server<WSData>);
    const socket=(user:string,roomId:string)=>{
      const direct:Array<Record<string,unknown>>=[];
      const connection={data:{user:{sub:user,iat:1,exp:9999999999},roomId:null,companionRoomId:null},send(p:string){direct.push(JSON.parse(p));},subscribe(){},unsubscribe(){},publish(_topic:string,p:string){deliveries.push(JSON.parse(p));}} as unknown as ServerWebSocket<WSData>;
      const send=(event:unknown)=>websocket.message(connection,JSON.stringify(event));
      send({type:"subscribe",roomId});send({type:"companion_join",visibility:"lurk"});
      const id=String(direct.find(e=>e.type==="peer_session")!.id);
      return {connection,direct,send,id};
    };
    const a=socket("peer-owner","e".repeat(64)), b=socket("peer-reader","e".repeat(64)), c=socket("peer-other","f".repeat(64));
    const peer={source:b.id,digest:"a".repeat(64),size:100,mime:"audio/mpeg"};
    a.send({type:"companion_listening",command:{action:"add-peer",peer,title:"tape"}});
    expect(deliveries.some(e=>e.type==="companion_listening_state")).toBe(false);
    a.send({type:"companion_listening",command:{action:"add-peer",peer:{...peer,source:a.id},title:"tape"}});
    const state=deliveries.find(e=>e.type==="companion_listening_state")!.state as {current:{id:string;handle:string;url:string;peer:{source:string}}};
    expect(state.current.handle).toBe("");expect(state.current.url).toBe("");
    expect(deliveries.some(e=>e.type==="companion_presence"||e.type==="companion_status")).toBe(false);
    const signal={target:a.id,connection:crypto.randomUUID(),resource:state.current.id,description:{type:"offer",sdp:"test"}};
    b.send({type:"peer_signal",signal});expect(a.direct.at(-1)).toMatchObject({type:"peer_signal",from:b.id});
    c.send({type:"peer_signal",signal});expect(c.direct.at(-1)?.type).toBe("peer_unavailable");
    b.send({type:"peer_signal",signal:{...signal,resource:crypto.randomUUID()}});expect(b.direct.at(-1)?.type).toBe("peer_unavailable");
    for(const s of [a,b,c])s.send({type:"companion_leave"});
  });
});
