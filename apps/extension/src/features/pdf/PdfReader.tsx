import { useCallback, useEffect, useRef, useState } from "react";
import { loadPdf, type LoadedPdf } from "./document";
import { PdfSession } from "./PdfSession";

export function PdfReader({ overlay }: { overlay: HTMLElement }) {
  const [loaded, setLoaded] = useState<LoadedPdf | null>(null);
  const [url, setUrl] = useState("");
  const [loadingNotice, setLoadingNotice] = useState("Opening PDF...");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [session, setSession] = useState(0);
  const draftFlush = useRef<(() => Promise<void>) | null>(null);
  const registerDraftFlush = useCallback((flush: (() => Promise<void>) | null) => { draftFlush.current = flush; }, []);
  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => () => { if (loaded) void loaded.dispose().catch(() => {}); }, [loaded]);
  async function open(source: File | string) {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(null); setLoadingNotice("Opening PDF...");
    try {
      try { await draftFlush.current?.(); }
      catch (err) {
        throw new Error(`Document replacement was cancelled; the current document is kept. Could not save your draft: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (request.signal.aborted) return;
      setLoaded(null);
      const pdf = await loadPdf(source, request.signal, source instanceof File ? source.name : "Public PDF", mode => {
        if (controller.current === request && mode === "full-download") setLoadingNotice("This host does not support byte ranges. Downloading the complete PDF...");
      });
      if (request.signal.aborted) { await pdf.dispose(); return; }
      setLoaded(pdf); setSession(value => value + 1);
    } catch (err) { if (!request.signal.aborted) setError(err instanceof Error ? err.message : String(err)); }
    finally { if (controller.current === request) { controller.current = null; setBusy(false); } }
  }
  const filePicker = <label className="pdf-file-button">Open local PDF<input type="file" accept=".pdf,application/pdf" onChange={event => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (file) void open(file);
  }} /></label>;
  return <div className="pdf-reader">
    <header className="pdf-app-header"><div><h1>lumen <span>PDF</span></h1><p>A quiet Lens surface for text-based PDFs.</p></div>
      {(loaded || busy) && filePicker}
      <form onSubmit={event => { event.preventDefault(); if (url.trim()) void open(url.trim()); }}>
        <input type="url" aria-label="Public PDF URL" placeholder="Public PDF URL" value={url} onChange={event => setUrl(event.target.value)} required />
        <button type="submit">Open URL</button>
      </form>
    </header>
    {busy && <div className="pdf-message" role="status">{loadingNotice} <button onClick={() => { controller.current?.abort(); setBusy(false); }}>Cancel</button></div>}
    {error && <div className="pdf-message pdf-error" role="alert">{error}</div>}
    {!loaded && !busy && <section className="pdf-empty" aria-labelledby="pdf-empty-title"><h2 id="pdf-empty-title">Open a PDF. Read with Lens.</h2>{filePicker}<div className="pdf-empty-copy"><p>Open a text-based PDF. Pages load on demand; hosts without range support require a full download. PDF files are not uploaded. Public Lens is on by default; posted quotes and comments are public.</p><p>Scanned-image text, password-protected files and cross-document matching are not part of this preview.</p></div></section>}
    {loaded && <PdfSession key={session} document={loaded} overlay={overlay} registerDraftFlush={registerDraftFlush} />}
  </div>;
}
