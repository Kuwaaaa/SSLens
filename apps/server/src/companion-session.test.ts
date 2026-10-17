import { describe, expect, test } from "bun:test";
import { changeListening, clearCompanionSession, listeningState, expressionHistory, rememberExpression } from "./companion-session";
import type { CompanionExpressionRecord } from "@lumen/schema";
describe("Companion session state", () => {
  test("uses the page session, preserves the timeline when adding, and rejects stale controls", () => {
    const id = crypto.randomUUID();
    const first = changeListening(id,{action:"add",url:"https://example.org/a.mp3",title:"A"},"one",1000)!;
    expect(first.playing).toBe(false);
    const playing = changeListening(id,{action:"play",revision:first.revision},"one",2000)!;
    expect(changeListening(id,{action:"pause",revision:first.revision},"two",4000)).toBeNull();
    const added = changeListening(id,{action:"add",url:"https://example.org/b.mp3",title:"B"},"two",5000)!;
    expect(added.updatedAt).toBe(playing.updatedAt);
    const paused = changeListening(id,{action:"pause",revision:added.revision},"two",6500)!;
    expect(paused.position).toBe(4.5);
    const next = changeListening(id,{action:"skip",revision:paused.revision},"one",7000)!;
    expect(next.current?.title).toBe("B"); expect(next.position).toBe(0); expect(next.playing).toBe(false);
    clearCompanionSession(id); expect(listeningState(id).current).toBeNull();
  });
  test("bounds queues and immutable references, excludes transient stickers from history", () => {
    const id = crypto.randomUUID();
    for(let i=0;i<21;i++) expect(changeListening(id,{action:"add",url:`https://example.org/${i}.mp3`,title:String(i)},"a")).not.toBeNull();
    expect(changeListening(id,{action:"add",url:"https://example.org/overflow.mp3",title:"extra"},"a")).toBeNull();
    const point: CompanionExpressionRecord = {kind:"point",anchor:{quote:{exact:"hello"}},id:"p",userId:"one",handle:"one",at:1000};
    rememberExpression(id,point);
    rememberExpression(id,{kind:"sticker",sticker:{kind:"builtin",name:"wave"},y:.5,id:"s",userId:"one",handle:"one",at:1001});
    expect(expressionHistory(id,1002)).toEqual([point]);
    expect(expressionHistory(id,1000+30*60*1000)).toEqual([]);
    clearCompanionSession(id);
  });
});
