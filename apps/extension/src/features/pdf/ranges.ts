import { hashBytes } from "@lumen/url";

export const SAMPLE_BYTES = 64 * 1024;
export interface PdfByteSource {
  length: number;
  mode: "local-range" | "http-range" | "full-download";
  read(begin: number, end: number): Promise<Uint8Array>;
  dispose(): void;
}
export function publicPdfUrl(input: string): string {
  const url = new URL(input);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Use a public HTTP(S) PDF URL without embedded credentials.");
  return url.href;
}
export function sampleRanges(length: number): Array<[number, number]> {
  if (!Number.isSafeInteger(length) || length < 1) throw new Error("PDF is empty or has an invalid length.");
  if (length <= SAMPLE_BYTES * 3) return [[0, length]];
  return [[0, SAMPLE_BYTES], [Math.floor((length - SAMPLE_BYTES) / 2), Math.floor((length - SAMPLE_BYTES) / 2) + SAMPLE_BYTES], [length - SAMPLE_BYTES, length]];
}
/** Sample identity v1 is a grouping hint, not complete-file integrity or access control. */
export async function sampledDocumentId(source: PdfByteSource): Promise<string> {
  const ranges = sampleRanges(source.length);
  const header = new TextEncoder().encode(JSON.stringify(["lumen-pdf-sample-v1", source.length, ranges]) + "\n");
  const bytes = new Uint8Array(header.length + ranges.reduce((sum, [begin, end]) => sum + end - begin, 0));
  bytes.set(header);
  let offset = header.length;
  for (const [begin, end] of ranges) {
    const chunk = await source.read(begin, end);
    if (chunk.length !== end - begin) throw new Error("PDF changed or returned incomplete data.");
    bytes.set(chunk, offset); offset += chunk.length;
  }
  return hashBytes(bytes);
}
function blobSource(blob: Blob, signal: AbortSignal, mode: PdfByteSource["mode"]): PdfByteSource {
  let disposed = false;
  return { length: blob.size, mode, async read(begin, end) {
    signal.throwIfAborted();
    if (disposed) throw new Error("PDF source closed.");
    const bytes = new Uint8Array(await blob.slice(begin, end).arrayBuffer());
    signal.throwIfAborted();
    if (disposed) throw new Error("PDF source closed.");
    return bytes;
  }, dispose() { disposed = true; } };
}
function rangeMetadata(response: Response) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") ?? "");
  if (!match) throw new Error("PDF host returned an invalid Content-Range.");
  const [begin, last, length] = match.slice(1).map(Number);
  if (![begin, last, length].every(Number.isSafeInteger) || begin < 0 || last < begin || last >= length) throw new Error("PDF host returned an invalid range length.");
  return { begin, end: last + 1, length };
}
export async function openByteSource(source: File | string, signal: AbortSignal, onMode?: (mode: PdfByteSource["mode"]) => void): Promise<PdfByteSource> {
  if (source instanceof Blob) { onMode?.("local-range"); return blobSource(source, signal, "local-range"); }
  const url = publicPdfUrl(source);
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.throwIfAborted(); signal.addEventListener("abort", abort, { once: true });
  const dispose = () => { signal.removeEventListener("abort", abort); controller.abort(); };
  const fetchRange = (begin: number, end: number, validator?: string) => fetch(url, {
    signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer",
    headers: { Range: `bytes=${begin}-${end - 1}`, ...(validator ? { "If-Range": validator } : {}) },
  });
  try {
    const response = await fetchRange(0, SAMPLE_BYTES);
    if (!response.ok) throw new Error(`PDF download failed (${response.status}).`);
    if (response.status !== 206) {
      // Hosts without Range support must download fully. Blob avoids a JS chunks+copy buffer.
      onMode?.("full-download");
      const blob = await response.blob();
      const fallback = blobSource(blob, controller.signal, "full-download");
      return { ...fallback, dispose() { fallback.dispose(); dispose(); } };
    }
    const meta = rangeMetadata(response);
    onMode?.("http-range");
    if (meta.begin !== 0 || meta.end !== Math.min(SAMPLE_BYTES, meta.length)) throw new Error("PDF host returned an unexpected initial range.");
    const initial = new Uint8Array(await response.arrayBuffer());
    if (initial.length !== meta.end) throw new Error("PDF host returned incomplete data.");
    const etag = response.headers.get("etag");
    const validator = etag && !etag.startsWith("W/") ? etag : response.headers.get("last-modified") ?? undefined;
    return { length: meta.length, mode: "http-range", dispose, async read(begin, end) {
      controller.signal.throwIfAborted();
      if (begin >= 0 && end <= initial.length) return initial.slice(begin, end);
      const next = await fetchRange(begin, end, validator);
      if (next.status !== 206) { await next.body?.cancel(); throw new Error("PDF source changed or stopped supporting range requests. Reopen the document."); }
      const range = rangeMetadata(next);
      if (range.begin !== begin || range.end !== end || range.length !== meta.length || (etag && next.headers.get("etag") !== etag)) {
        await next.body?.cancel(); throw new Error("PDF source changed or returned an unexpected range.");
      }
      const bytes = new Uint8Array(await next.arrayBuffer());
      if (bytes.length !== end - begin) throw new Error("PDF host returned incomplete data.");
      return bytes;
    } };
  } catch (error) { dispose(); throw error; }
}
