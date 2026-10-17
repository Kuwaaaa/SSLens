import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport, type PDFDocumentProxy, type PDFDocumentLoadingTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";
import { pdfRoomIdFor } from "@lumen/url";
import type { PdfDocumentTarget } from "@lumen/schema";
import { openByteSource, sampledDocumentId, type PdfByteSource } from "./ranges";

GlobalWorkerOptions.workerSrc = workerUrl;
export interface PdfIdentity {
  target: PdfDocumentTarget;
  roomId: string;
}
export interface LoadedPdf {
  pdf: PDFDocumentProxy;
  dispose: () => Promise<void>;
  /** Resolves independently after the PDF document is ready for first-page rendering. */
  identity: Promise<PdfIdentity>;
  label: string;
  loadingMode: PdfByteSource["mode"];
}
class SourceTransport extends PDFDataRangeTransport {
  constructor(private source: PdfByteSource, private fail: (error: unknown) => void) { super(source.length, null, true); }
  requestDataRange(begin: number, end: number) {
    void this.source.read(begin, end).then(bytes => this.onDataRange(begin, bytes)).catch(this.fail);
  }
  abort() { this.source.dispose(); }
}
export async function loadPdf(source: File | string, signal: AbortSignal, label: string, onMode?: (mode: PdfByteSource["mode"]) => void): Promise<LoadedPdf> {
  const bytes = await openByteSource(source, signal, onMode);
  let task: PDFDocumentLoadingTask | null = null;
  let rangeError: unknown;
  const cancel = () => { bytes.dispose(); void task?.destroy().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const identity = sampledDocumentId(bytes).then(async documentId => ({
      target: { kind: "pdf-document" as const, documentId, pageCount: (await task!.promise).numPages },
      roomId: await pdfRoomIdFor(documentId),
    }));
    // A failed PDF.js task can reject the parallel identity promise after the
    // caller has already handled the document error. Keep that failure owned.
    void identity.catch(() => {});
    const transport = new SourceTransport(bytes, error => { rangeError = error; cancel(); });
    task = getDocument({
      range: transport, rangeChunkSize: 64 * 1024,
      disableAutoFetch: true, disableStream: true,
      cMapUrl: new URL("pdf-assets/cmaps/", location.href).href, cMapPacked: true,
      standardFontDataUrl: new URL("pdf-assets/standard_fonts/", location.href).href,
      wasmUrl: new URL("pdf-assets/wasm/", location.href).href,
      iccUrl: new URL("pdf-assets/iccs/", location.href).href,
    });
    const pdf = await task.promise;
    signal.throwIfAborted();
    return { pdf, dispose: async () => { bytes.dispose(); await task!.destroy(); },
      identity, label, loadingMode: bytes.mode };
  } catch (error) { cancel(); await task?.destroy().catch(() => {}); throw rangeError ?? error; }
  finally { signal.removeEventListener("abort", cancel); }
}
