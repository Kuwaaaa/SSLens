import { describe, expect, test } from "bun:test";
import { validateCompanionVisibility, validateCompanionExpression, validateCompanionSticker, validateListeningCommand, validateListeningState, allowsCompanionEffect, EMPTY_LISTENING, listeningPosition } from "./index";
const fx = { primitive: "bloom", intensity: 45, duration: 1800, size: 96, origin: "margin", caption: "hello" } as const;
const webp = (width: number, height: number, animated = false) => {
  const bytes = Buffer.alloc(44); bytes.write("RIFF"); bytes.writeUInt32LE(36,4); bytes.write("WEBP",8);
  bytes.write("VP8X",12); bytes.writeUInt32LE(10,16); bytes[20] = animated ? 2 : 0;
  bytes.writeUIntLE(width-1,24,3); bytes.writeUIntLE(height-1,27,3);
  bytes.write("VP8L",30); bytes.writeUInt32LE(5,34); bytes[38] = 0x2f;
  bytes.writeUInt32LE((width-1) | ((height-1)<<14),39);
  return {kind:"image",name:"tiny",data:`data:image/webp;base64,${bytes.toString('base64')}`};
};
describe("Companion expression boundaries", () => {
  test("accepts only known stickers or bounded static WebP data", () => {
    expect(validateCompanionSticker({kind:"builtin",name:"wave"})).toEqual({kind:"builtin",name:"wave"});
    expect(validateCompanionSticker({kind:"builtin",name:"<script>"})).toBeNull();
    expect(validateCompanionSticker(webp(256,256))).not.toBeNull();
    expect(validateCompanionSticker(webp(257,20))).toBeNull();
    expect(validateCompanionSticker(webp(20,257))).toBeNull();
    expect(validateCompanionSticker(webp(20,20,true))).toBeNull();
    expect(validateCompanionSticker({kind:"image",name:"svg",data:"data:image/svg+xml;base64,AAAA"})).toBeNull();
    expect(validateCompanionSticker({kind:"image",name:"remote",data:"https://example.org/a.webp"})).toBeNull();
    expect(validateCompanionSticker({...webp(1,1),data:"data:image/webp;base64,"+'A'.repeat(140000)})).toBeNull();
  });
  test("bounds declarative FX and rejects code, invalid numbers and missing selection", () => {
    expect(validateCompanionExpression({kind:"fx",fx})).toEqual({kind:"fx",fx});
    for (const invalid of [{duration:3001},{size:161},{intensity:NaN},{primitive:"script"},{origin:"selection"},{caption:'x'.repeat(25)}]) expect(validateCompanionExpression({kind:"fx",fx:{...fx,...invalid}})).toBeNull();
    expect(validateCompanionExpression({kind:"fx",fx:{...fx,origin:"selection",anchor:{quote:{exact:"a sentence"}}}})).not.toBeNull();
    expect(validateCompanionExpression({kind:"sticker",sticker:{kind:"builtin",name:"eye"},y:Infinity})).toBeNull();
  });
  test("points use text anchors only and receiver policy does not affect music", () => {
    expect(validateCompanionExpression({kind:"point",anchor:{quote:{exact:"a sentence",prefix:"before"}}})).not.toBeNull();
    expect(validateCompanionExpression({kind:"point",anchor:{quote:{exact:'x'.repeat(2001)}}})).toBeNull();
    expect(validateCompanionExpression({kind:"point",anchor:{kind:"image-annotation"}})).toBeNull();
    expect(allowsCompanionEffect("stickers","sticker")).toBe(true);
    expect(allowsCompanionEffect("stickers","point")).toBe(false);
    expect(allowsCompanionEffect("off","fx")).toBe(false);
  });
});
describe("Companion listening boundaries", () => {
  test("accepts direct HTTPS media only and versioned controls", () => {
    expect(validateListeningCommand({action:"add",url:"https://example.org/a.mp3?token=1",title:"a"})).not.toBeNull();
    for (const url of ['http://example.org/a.mp3','javascript:alert(1)','https://youtube.com/watch?v=a','https://user:password@example.org/a.mp3']) expect(validateListeningCommand({action:"add",url,title:"a"})).toBeNull();
    expect(validateListeningCommand({action:"pause",revision:2})).toEqual({action:"pause",revision:2});
    expect(validateListeningCommand({action:"skip",revision:-1})).toBeNull();
    expect(validateListeningCommand({action:"play",revision:2.5})).toBeNull();
    expect(validateListeningState({...EMPTY_LISTENING, queue:[{url:'javascript:alert(1)'}]})).toBeNull();
  });
  test("computes progression from one server timestamp instead of interval broadcasts", () => {
    expect(listeningPosition({...EMPTY_LISTENING,playing:true,position:12,updatedAt:1000},4500)).toBe(15.5);
    expect(listeningPosition({...EMPTY_LISTENING,position:12,updatedAt:1000},4500)).toBe(12);
  });
});



describe("Companion join visibility", () => {
  test("accepts lurk and visible, defaults legacy joins to visible and rejects other values", () => {
    expect(validateCompanionVisibility(undefined)).toBe("visible");
    expect(validateCompanionVisibility("lurk")).toBe("lurk");
    expect(validateCompanionVisibility("visible")).toBe("visible");
    for (const value of [null, false, 0, "", "hidden", {}, []]) expect(validateCompanionVisibility(value)).toBeNull();
  });
});
