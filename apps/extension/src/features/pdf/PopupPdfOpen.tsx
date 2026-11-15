import { useRef, useState } from "react";
import { useLocale } from "../../shared/i18n";
import { openLocalPdfReader } from "./local-open";

export function PopupPdfOpen() {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const opening = useRef(false);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open(files: File[]) {
    if (opening.current || !files.length) return;
    if (files.length !== 1 || (!/\.pdf$/i.test(files[0].name) && files[0].type !== "application/pdf")) {
      setError(t("popup.pdfInvalid"));
      return;
    }
    opening.current = true;
    setBusy(true); setError(null);
    try { await openLocalPdfReader(files[0]); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { opening.current = false; setBusy(false); }
  }

  return <div className="popup-pdf-open">
    <button type="button" className="secondary popup-pdf-drop" data-dragging={dragging}
      disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}
      onDragEnter={event => {
        event.preventDefault(); dragDepth.current++; setDragging(true);
      }}
      onDragOver={event => {
        event.preventDefault(); event.dataTransfer.dropEffect = busy ? "none" : "copy";
      }}
      onDragLeave={event => {
        event.preventDefault();
        if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false); }
      }}
      onDrop={event => {
        event.preventDefault(); dragDepth.current = 0; setDragging(false);
        void open(Array.from(event.dataTransfer.files));
      }}>
      <span className="popup-pdf-icon" aria-hidden="true">▧</span>
      <span className="popup-pdf-label">{t(busy ? "pdf.opening" : "popup.openPdf")}</span>
      <span className="popup-pdf-hint">{t("popup.pdfDropHint")}</span>
      <span className="popup-pdf-arrow" aria-hidden="true">↗</span>
    </button>
    <input ref={input} type="file" accept=".pdf,application/pdf" hidden
      aria-label={t("popup.openPdf")} onChange={event => {
        const files = Array.from(event.target.files ?? []); event.target.value = "";
        void open(files);
      }} />
    {error && <p className="err" role="alert">{error}</p>}
  </div>;
}
