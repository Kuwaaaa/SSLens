import { createRoot } from "react-dom/client";
import "pdfjs-dist/web/pdf_viewer.css";
import "./reader.css";
import overlayCss from "../../styles.css?inline";
import { getTheme } from "../../shared/storage";
import { PdfReader } from "./PdfReader";
import { LocaleProvider } from "../../shared/i18n";

const root = document.getElementById("root");
if (root) {
  const host = document.createElement("div");
  host.id = "lumen-pdf-overlay";
  host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = overlayCss + `
    .pdf-selection-action { position: fixed; display: flex; gap: 6px; padding: 6px; border: 1px solid var(--lumen-color-primary); background: var(--lumen-surface-panel); border-radius: 8px; box-shadow: 0 4px 20px #0002; }
    .pdf-selection-action button { border: 0; border-radius: 4px; padding: 6px 10px; background: var(--lumen-color-primary); color: var(--lumen-surface-solid); cursor: pointer; }
  `;
  shadow.appendChild(style);
  const overlay = document.createElement("div");
  overlay.dataset.lumenOverlay = "";
  shadow.appendChild(overlay);
  const syncTheme = () => { void getTheme().then(theme => { host.dataset.lumenTheme = theme; }).catch(() => {}); };
  syncTheme(); chrome.storage.onChanged.addListener(syncTheme);
  createRoot(root).render(<LocaleProvider><PdfReader overlay={overlay} /></LocaleProvider>);
}
