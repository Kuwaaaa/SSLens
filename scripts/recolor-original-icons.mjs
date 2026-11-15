import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync, deflateSync } from "node:zlib";

const dir = "apps/extension/public/icons";
const sizes = [16, 32, 48, 128];
const variants = {
  lumen: { ink: [22, 22, 22], accent: [207, 107, 60], paper: [251, 252, 252] },
  linusbio: { ink: [49, 126, 166], accent: [207, 107, 60], paper: [251, 252, 252] },
};
function crc32(buf) { let c = 0xffffffff; for (const b of buf) { c ^= b; for (let k=0;k<8;k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const t=Buffer.from(type); const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t,data]))); return Buffer.concat([len,t,data,crc]); }
function unfilter(raw, w, h) { const out=Buffer.alloc(w*h*4); let p=0; for(let y=0;y<h;y++){ const type=raw[p++], row=Buffer.alloc(w*4); for(let x=0;x<row.length;x++){const a=x>=4?row[x-4]:0,b=y?out[(y-1)*w*4+x]:0,c=y&&x>=4?out[(y-1)*w*4+x-4]:0,v=raw[p++]; if(type===0)row[x]=v;else if(type===1)row[x]=(v+a)&255;else if(type===2)row[x]=(v+b)&255;else if(type===3)row[x]=(v+Math.floor((a+b)/2))&255;else{const q=a+b-c,pa=Math.abs(q-a),pb=Math.abs(q-b),pc=Math.abs(q-c);row[x]=(v+(pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255;}} row.copy(out,y*w*4); } return out; }
function recolor(input, colors) { let p=8,w=0,h=0,idat=[]; while(p<input.length){const n=input.readUInt32BE(p), type=input.toString("ascii",p+4,p+8), data=input.subarray(p+8,p+8+n); p+=12+n; if(type==="IHDR"){w=data.readUInt32BE(0);h=data.readUInt32BE(4)} if(type==="IDAT")idat.push(data)} const pixels=unfilter(inflateSync(Buffer.concat(idat)),w,h); for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2];if(!pixels[i+3])continue;const c=(r>235&&g>235&&b>235)?colors.paper:(r>150&&g<150&&b<150)?colors.accent:((r+g+b)/3<160?colors.ink:colors.paper);pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2]} const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;const rows=[];for(let y=0;y<h;y++)rows.push(Buffer.from([0]),pixels.subarray(y*w*4,(y+1)*w*4));return Buffer.concat([input.subarray(0,8),chunk("IHDR",ih),chunk("IDAT",deflateSync(Buffer.concat(rows))),Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130])]); }
for(const [name,colors] of Object.entries(variants)) for(const size of sizes){const source=execFileSync("git",["cat-file","blob",`HEAD:apps/extension/public/icons/icon-${size}.png`]);const target=`${dir}/${name==="lumen"?`icon-${size}.png`:`icon-linusbio-${size}.png`}`;writeFileSync(target,recolor(source,colors));}
console.log("Recolored original icon geometry.");
