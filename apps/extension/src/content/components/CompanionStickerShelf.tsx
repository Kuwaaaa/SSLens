import { useEffect, useRef, useState } from "react";
import { COMPANION_STICKERS, validateCompanionSticker, type CompanionSticker } from "@lumen/schema";

const paths: Record<typeof COMPANION_STICKERS[number], string> = {
  wave: "M5 20a9 9 0 0 0 9-9M8 23a15 15 0 0 0 15-15M3 15a4 4 0 0 0 4-4",
  eye: "m3 14 7-7h8l7 7-7 7h-8Zm11-4 4 4-4 4-4-4Z",
  spark: "m14 3 2 8 9 3-9 2-2 9-3-9-8-2 8-3Z",
  question: "M7 8 11 4h7l3 4v4l-7 5v3M14 24h.1",
  bloom: "m14 3 5 5 6 6-6 5-5 6-5-6-6-5 6-6ZM14 3v22M3 14h22M8 8l12 12M8 20 20 8",
  here: "M10 5H5v18h5M18 5h5v18h-5M11 14h6M14 11v6",
};
export function StickerArtwork({ sticker }: { sticker: CompanionSticker }) {
  return sticker.kind === "image" ? <img className="companion-sticker-art" src={sticker.data} alt={sticker.name} /> : <svg className="companion-sticker-art" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[sticker.name]} /></svg>;
}
const KEY = "lumen.companion.personalStickers";
export function CompanionStickerShelf({ shelf, emojiChoices, disabled, onToss, onSticker }: { shelf: "lumen" | "emoji" | "mine"; emojiChoices: readonly string[]; disabled: boolean; onToss: (emoji: string) => void; onSticker?: (sticker: CompanionSticker) => void }) {
  const [mine, setMine] = useState<CompanionSticker[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let cancelled = false;
    if (typeof chrome === "undefined" || !chrome.storage?.local) { setReady(true); return; }
    void chrome.storage.local.get(KEY).then(value => { if (!cancelled) { const items = Array.isArray(value[KEY]) ? value[KEY] : []; setMine(items.slice(0, 6).map(validateCompanionSticker).filter((x: CompanionSticker | null): x is CompanionSticker => !!x)); setReady(true); } }).catch(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
  }, []);
  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.type !== "image/webp" || file.size > 100 * 1024) { setError("Use a static WebP, at most 100KB and 256 × 256px."); return; }
    try {
      const bitmap = await createImageBitmap(file);
      const valid = bitmap.width <= 256 && bitmap.height <= 256; bitmap.close();
      if (!valid) throw new Error("Use an image at most 256 × 256px.");
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read this image.")); reader.readAsDataURL(file); });
      const sticker = validateCompanionSticker({ kind: "image", name: file.name.slice(0, 48), data });
      if (!sticker || sticker.kind !== "image") throw new Error("Use a valid static WebP (animated images are not supported).");
      const next = [...mine.filter(x => x.kind !== "image" || x.data !== sticker.data).slice(-5), sticker];
      setMine(next);
      if (typeof chrome !== "undefined" && chrome.storage?.local) await chrome.storage.local.set({ [KEY]: next });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save this sticker."); }
  }
  const stickers: CompanionSticker[] = shelf === "lumen" ? COMPANION_STICKERS.map(name => ({ kind: "builtin", name })) : mine;
  return <div>
    <div className="sticker-shelf" role="tabpanel" aria-label={`${shelf} collection`}>
      {shelf === "emoji" ? emojiChoices.map(emoji => <button key={emoji} className="companion-emoji-button" onClick={() => onToss(emoji)} disabled={disabled} aria-label={`Toss ${emoji}`}>{emoji}</button>) : stickers.map((sticker, i) => <div className="companion-sticker-slot" key={sticker.name + i}><button className="companion-emoji-button" onClick={() => onSticker?.(sticker)} disabled={disabled || !onSticker} aria-label={`Toss ${sticker.name}`}><StickerArtwork sticker={sticker} /></button>{shelf === "mine" && <button className="sticker-remove" aria-label={`Remove ${sticker.name}`} onClick={() => { const next = mine.filter((_, index) => index !== i); setMine(next); if (typeof chrome !== "undefined" && chrome.storage?.local) void chrome.storage.local.set({ [KEY]: next }).catch(() => setError("Could not remove the saved sticker.")); }}>×</button>}</div>)}
      {shelf === "mine" && <button disabled={!ready} onClick={() => fileRef.current?.click()} aria-label="Import WebP sticker">+ import</button>}
    </div>
    {shelf === "mine" && <><p className="upload-limits">256px · 100KB · static WebP · up to 6 saved locally</p><input ref={fileRef} type="file" accept="image/webp" hidden onChange={event => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></>}
    {error && <p className="companion-error" role="alert">{error}</p>}
  </div>;
}
