import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../shared/i18n";
import type { Lens } from "@lumen/schema";

import { writeClipboardText } from "../browser/clipboard";
import type { CompanionChatMessage } from "../types";
import { CompanionPanel } from "./CompanionPanel";
import type { KeptItem } from "../../shared/kept-store";

import type { CompanionControls } from "../companion/companion-controls";

interface InfoPanelProps {
  companionControls?: CompanionControls;
  total: number;
  orphanLenses: Lens[];
  currentLens: Lens | null;
  canonical: string;
  roomId: string;
  reanchorTargetId: string | null;
  companionActive: boolean;
  companionVisibility: "lurk" | "visible";
  companionCount: number;
  companionConnected: boolean;
  companionEmojiChoices: readonly string[];
  companionAnnouncement?: string;
  companionMessages: CompanionChatMessage[];
  currentUserId: string | null;
  onClose: () => void;
  onHideTab: () => void;
  onFindCompanion: () => void;
  onLeaveCompanion: () => void;
  onTossCompanionEmoji: (emoji: string) => void;
  onRetryCompanionChat: (message: CompanionChatMessage) => void;
  onSendCompanionChat: (body: string) => void;
  onReport: (id: string) => void | Promise<void>;
  onReanchor: (id: string) => void;
  onCancelReanchor: () => void;
  keptItems?: KeptItem[];
  onRemoveKept?: (lensId: string) => void | Promise<void>;
  onOpenKept?: (item: KeptItem) => void;
  unavailableLensIds?: ReadonlySet<string>;
}

export function InfoPanel({
  companionControls,
  total,
  orphanLenses,
  currentLens,
  canonical,
  roomId,
  reanchorTargetId,
  companionActive,
  companionVisibility,
  companionCount,
  companionConnected,
  companionEmojiChoices,
  companionAnnouncement,
  companionMessages,
  currentUserId,
  onClose,
  onHideTab,
  onFindCompanion,
  onLeaveCompanion,
  onTossCompanionEmoji,
  onRetryCompanionChat,
  onSendCompanionChat,
  onReport,
  onReanchor,
  onCancelReanchor,
  keptItems = [], onRemoveKept, onOpenKept, unavailableLensIds,
}: InfoPanelProps) {
  const { t } = useLocale();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [reportState, setReportState] = useState<"idle" | "reported" | "failed">("idle");
  const [debugOpen, setDebugOpen] = useState(false);
  const copyResetTimer = useRef<number | null>(null);
  const reportResetTimer = useRef<number | null>(null);

  useEffect(() => {
    setCopyState("idle");
    setReportState("idle");
  }, [currentLens?.id]);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
      if (reportResetTimer.current !== null) window.clearTimeout(reportResetTimer.current);
    };
  }, []);

  async function copyRef() {
    if (!currentLens) return;
    try {
      await writeClipboardText(`[[lens:${currentLens.id}]]`);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => setCopyState("idle"), 1400);
  }

  async function report() {
    if (!currentLens) return;
    try {
      await onReport(currentLens.id);
      setReportState("reported");
    } catch {
      setReportState("failed");
    }
    if (reportResetTimer.current !== null) window.clearTimeout(reportResetTimer.current);
    reportResetTimer.current = window.setTimeout(() => setReportState("idle"), 1800);
  }

  const copyLabel = copyState === t("common.copied")
    ? t("common.copied")
    : copyState === "failed"
      ? t("common.copyFailed")
      : t("common.copyReference");
  const reportLabel = reportState === t("common.reported")
    ? t("common.reported")
    : reportState === "failed"
      ? t("common.reportFailed")
      : "Report";
  return (
    <>
      <CompanionPanel
        controls={companionControls}
        active={companionActive}
        visibility={companionVisibility}
        connected={companionConnected}
        count={companionCount}
        emojiChoices={companionEmojiChoices}
        reanchorTargetId={reanchorTargetId}
        announcement={companionAnnouncement}
        messages={companionMessages}
        currentUserId={currentUserId}
        onClose={onClose}
        onJoin={onFindCompanion}
        onLeave={onLeaveCompanion}
        onToss={onTossCompanionEmoji}
        onRetry={onRetryCompanionChat}
        onSend={onSendCompanionChat}
      >
      <div className="companion-extra-sections">

      {currentLens && (
        <div className="ip-section">
            <div className="ip-section-head">
              <span className="ip-label">{t("common.currentLens")}</span>
            </div>
            <div className="ip-row">
              <span className="ip-current-meta">
                <span className="pill">{currentLens.type}</span>
                <span>@{currentLens.author?.handle ?? "unknown"}</span>
              </span>
            </div>
            <div className="ip-actions">
              <button
                className={copyState === t("common.copied") ? "success" : copyState === "failed" ? "danger" : ""}
                onClick={() => void copyRef()}
              >
                {copyLabel}
              </button>
              <button
                className={`report ${reportState === t("common.reported") ? "success" : reportState === "failed" ? "danger" : ""}`}
                onClick={() => void report()}
              >
                {reportLabel}
              </button>
            </div>
        </div>
      )}

      <div className="ip-section kept-section">
        <div className="ip-section-head"><span className="ip-label">Kept</span></div>
        {keptItems.length === 0 ? <div className="ip-hint">Right-click a Lens and choose Keep to use it on any page.</div> : keptItems.map((item) => (
          <div className={`kept-row${unavailableLensIds?.has(item.lensId) ? " is-unavailable" : ""}`} key={item.lensId}>
            <button type="button" className="kept-row-main" disabled={unavailableLensIds?.has(item.lensId)} onClick={() => onOpenKept?.(item)}>
              <span className="kept-row-label">{item.label}</span><span className="kept-row-page">{item.pageTitle}</span>
            </button>
            <button type="button" className="kept-row-remove" aria-label={`Remove ${item.label} from Kept`} onClick={() => void onRemoveKept?.(item.lensId)}>脳</button>
          </div>
        ))}
      </div>

      {orphanLenses.length > 0 && (
        <div className="ip-section">
            <div className="ip-section-head">
              <span className="ip-label">Orphan lens</span>
            </div>
            {reanchorTargetId && (
              <div className="ip-hint reanchor-hint" tabIndex={-1} data-companion-initial-focus="">
                <span>Select the new text anchor on the page.</span>
                <button onClick={onCancelReanchor}>Cancel</button>
              </div>
            )}
            {orphanLenses.map((l) => (
              <div key={l.id} className="orphan-row">
                <div className="orphan-meta">
                  <span className="pill">{l.type}</span>
                  <span>@{l.author?.handle ?? "unknown"}</span>
                </div>
                {l.anchor?.quote?.exact && (
                  <div className="orphan-quote">"{l.anchor.quote.exact.slice(0, 80)}"</div>
                )}
                <div className="orphan-body">
                  {l.body.slice(0, 100)}{l.body.length > 100 ? "..." : ""}
                </div>
                {l.canEditAnchor ? (
                  <button
                    className="orphan-action"
                    onClick={() => onReanchor(l.id)}
                    disabled={reanchorTargetId === l.id}
                  >
                    {reanchorTargetId === l.id ? t("common.selecting") : t("common.reanchor")}
                  </button>
                ) : (
                  <div className="orphan-note">Only the author or an operator can re-anchor this Lens.</div>
                )}
              </div>
            ))}
        </div>
      )}

      <div className="ip-section ip-debug-section">
        <button className="ip-debug-toggle" onClick={() => setDebugOpen((open) => !open)} aria-expanded={debugOpen}>
          Room debug
        </button>
        {debugOpen && (
          <div className="ip-debug-body">
            <div>
              <span>canonical</span>
              <code title={canonical}>{canonical}</code>
            </div>
            <div>
              <span>room</span>
              <code title={roomId}>{roomId}</code>
            </div>
          </div>
        )}
      </div>
      <div className="ip-footer">
        <button className="ip-link-action" onClick={onHideTab}>Hide this tab</button>
      </div>
      </div>
      </CompanionPanel>
    </>
  );
}
