import { useCallback, useEffect, useRef, useState } from "react";
import { loadPdf, type LoadedPdf } from "./document";
import { receiveLocalPdf } from "./local-open";
import { PdfSession } from "./PdfSession";
import { useLocale } from "../../shared/i18n";

export function PdfReader({ overlay }: { overlay: HTMLElement }) {
  const { t } = useLocale();
  const [loaded, setLoaded] = useState<LoadedPdf | null>(null);
  const [url, setUrl] = useState("");
  const [loadingNotice, setLoadingNotice] = useState<"pdf.opening" | "pdf.fullDownload">("pdf.opening");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const cancelHandoff = useRef<() => void>(() => {});
  const [session, setSession] = useState(0);
  const draftFlush = useRef<(() => Promise<void>) | null>(null);
  const registerDraftFlush = useCallback((flush: (() => Promise<void>) | null) => { draftFlush.current = flush; }, []);
  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => () => { if (loaded) void loaded.dispose().catch(() => {}); }, [loaded]);
  async function open(source: File | string) {
    cancelHandoff.current();
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(null); setLoadingNotice("pdf.opening");
    try {
      try { await draftFlush.current?.(); }
      catch (err) {
        throw new Error(`Document replacement was cancelled; the current document is kept. Could not save your draft: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (request.signal.aborted) return;
      setLoaded(null);
      const pdf = await loadPdf(source, request.signal, source instanceof File ? source.name : t("pdf.publicUrl"), mode => {
        if (controller.current === request && mode === "full-download") setLoadingNotice("pdf.fullDownload");
      });
      if (request.signal.aborted) { await pdf.dispose(); return; }
      setLoaded(pdf); setSession(value => value + 1);
    } catch (err) { if (!request.signal.aborted) setError(err instanceof Error ? err.message : String(err)); }
    finally { if (controller.current === request) { controller.current = null; setBusy(false); } }
  }
  useEffect(() => {
    const cancel = receiveLocalPdf(file => { void open(file); }, error => setError(error.message));
    cancelHandoff.current = cancel;
    return cancel;
  }, []);
  const filePicker = <label className="pdf-file-button">{t("pdf.openLocal")}<input type="file" accept=".pdf,application/pdf" onChange={event => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (file) void open(file);
  }} /></label>;
  return <div className="pdf-reader">
    <header className="pdf-app-header"><div><h1>lumen <span>PDF</span></h1><p>{t("pdf.subtitle")}</p></div>
      {(loaded || busy) && filePicker}
      <form onSubmit={event => { event.preventDefault(); if (url.trim()) void open(url.trim()); }}>
        <input type="url" aria-label={t("pdf.publicUrl")} placeholder={t("pdf.publicUrl")} value={url} onChange={event => setUrl(event.target.value)} required />
        <button type="submit">{t("pdf.openUrl")}</button>
      </form>
    </header>
    {busy && <div className="pdf-message" role="status">{t(loadingNotice)} <button onClick={() => { controller.current?.abort(); setBusy(false); }}>{t("pdf.cancel")}</button></div>}
    {error && <div className="pdf-message pdf-error" role="alert">{error}</div>}
    {!loaded && !busy && <section className="pdf-empty" aria-labelledby="pdf-empty-title"><h2 id="pdf-empty-title">{t("pdf.descriptionTitle")}</h2>{filePicker}<div className="pdf-empty-copy"><p>{t("pdf.description")}</p><p>{t("pdf.previewLimits")}</p></div></section>}
    {loaded && <PdfSession key={session} document={loaded} overlay={overlay} registerDraftFlush={registerDraftFlush} />}
  </div>;
}
