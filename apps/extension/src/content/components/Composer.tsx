import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../shared/i18n";
import type { Lens } from "@lumen/schema";

import type { AnchorGeometry } from "../surface/geometry";
import { composerDraftKey } from "../../features/lens-authoring/model";
import { useComposerController, type RegisterDraftFlush } from "../../features/lens-authoring/useComposerController";
export { composerSubmitPayload, friendlyComposerError } from "../../features/lens-authoring/model";
import { rangeIntersectsViewport } from "../surface/viewport";
import { LensPanel } from "./LensPanel";
import { LensPeek } from "./LensPeek";
import { ReferenceAwareEditor, type ReferenceAwareEditorHandle } from "./ReferenceAwareEditor";
import { ReferenceToken, referencePresentation } from "../../reference-token";
import type { KeptItem } from "../../shared/kept-store";

const ignoreContentState = (_hasContent: boolean) => {};

interface ComposerProps {
  draft: { text: string; rect: DOMRect; range?: Range };
  registerDraftFlush?: RegisterDraftFlush;
  anchorGeometry?: AnchorGeometry;
  draftScope?: string;
  authorHandle?: string | null;
  referenceLenses: Lens[];
  knownLenses?: Lens[];
  currentRoomId?: string;
  unavailableLensIds?: ReadonlySet<string>;
  onReferenceBodyChange?: (body: string) => void;
  overlapLenses: Lens[];
  onCancel: () => void;
  onContentStateChange?: (hasContent: boolean) => void;
  onSubmit: (input: { type: "quick"; body: string; tags: string[]; anonymous: boolean }) => void | Lens | Promise<void | Lens>;
  onPublished?: (lens: void | Lens) => void;
  keptItems?: KeptItem[];
}

export function Composer(props: ComposerProps) {
  const key = composerDraftKey(props.draftScope ?? window.location.href, props.draft.text);
  return <ComposerView key={key} {...props} draftKey={key} />;
}

function ComposerView({
  draft,
  anchorGeometry,
  draftKey,
  registerDraftFlush,
  authorHandle = null,
  referenceLenses,
  knownLenses = referenceLenses,
  currentRoomId,
  unavailableLensIds,
  onReferenceBodyChange,
  overlapLenses,
  onCancel,
  onContentStateChange = ignoreContentState,
  onSubmit,
  onPublished,
  keptItems = [],
}: ComposerProps & { draftKey: string }) {
  const { t } = useLocale();
  const { body, setBody, anonymous, setAnonymous, lensPanelMode, setLensPanelMode,
    refQuery, setRefQuery, previewOpen, setPreviewOpen, formatMenuOpen, setFormatMenuOpen,
    restored, busy, published, error, cancel, discardDraft, submit } = useComposerController({ draftKey, onSubmit, onPublished, onCancel, registerDraftFlush });
  const readOnly = busy || published;
  const [replaceRaw, setReplaceRaw] = useState<string | null>(null);
  const [peek, setPeek] = useState<{ lensId: string; anchor: HTMLElement; lens: Lens | null; loading: boolean } | null>(null);
  const selectionRef = useRef<[number, number]>([0, 0]);
  const editorRef = useRef<ReferenceAwareEditorHandle>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  const split = previewOpen && window.innerWidth >= 680;
  const width = split ? 760 : 390;
  const [position, setPosition] = useState(() => positionComposerNear(draft.rect, width));
  const [anchorVisible, setAnchorVisible] = useState(() => (anchorGeometry ? anchorGeometry.isVisible() : draft.range ? rangeIntersectsViewport(draft.range) : true));
  const panelLenses = lensPanelMode === "peek" ? overlapLenses : referenceLenses;
  const filterLens = (lens: Lens) => {
    const query = refQuery.trim().toLowerCase();
    return !query || lens.body.toLowerCase().includes(query) || lens.author?.handle.toLowerCase().includes(query);
  };
  const pageMatches = panelLenses.filter(filterLens).slice(0, 20);
  const keptMatches = keptItems.filter((item) => item.roomId !== currentRoomId && !panelLenses.some((lens) => lens.id === item.lensId)).filter((item) => {
    const query = refQuery.trim().toLowerCase();
    return !query || item.label.toLowerCase().includes(query) || item.pageTitle.toLowerCase().includes(query);
  }).slice(0, 20);
  const keptLenses = keptMatches.map((item) => ({ id: item.lensId, body: item.label, pageTitle: item.pageTitle, url: item.url, roomId: item.roomId, createdAt: new Date(item.keptAt).toISOString(), anonymous: false, author: { handle: "kept" }, type: "quick", tags: [], reactions: {}, myReactions: [], anchor: { quote: { exact: item.label } } } as unknown as Lens));

  useEffect(() => {
    onReferenceBodyChange?.(body);
  }, [body, onReferenceBodyChange]);

  useEffect(() => () => onReferenceBodyChange?.(""), [onReferenceBodyChange]);

  useEffect(() => {
    onContentStateChange(body.trim().length > 0);
  }, [body, onContentStateChange]);

  useEffect(() => () => onContentStateChange(false), [onContentStateChange]);

  function insertLensRef(lensId: string) {
    if (readOnly) return;
    if (replaceRaw) {
      editorRef.current?.replaceReference(replaceRaw, `[[lens:${lensId}]]`);
      setReplaceRaw(null);
    } else editorRef.current?.insertReference(lensId);
    setFormatMenuOpen(false);
    setLensPanelMode("closed");
  }

  function openReference(raw: string, anchor: HTMLElement) {
    const id = raw.match(/^\[\[lens:([^|\]]+)/)?.[1];
    if (!id) return;
    const lens = knownLenses.find((item) => item.id === id) ?? null;
    setPeek({ lensId: id, anchor, lens, loading: !lens });
  }

  const previewLens = useMemo(() => ({
    id: "composer-preview",
    body: body || "",
    url: window.location.href,
    pageTitle: document.title,
    roomId: currentRoomId ?? "",
    createdAt: new Date().toISOString(),
    anonymous,
    author: { handle: authorHandle || "You" },
    anchor: { quote: { exact: draft.text } },
    type: "quick",
    tags: [],
    reactions: {},
    myReactions: [],
  } as unknown as Lens), [anonymous, authorHandle, body, currentRoomId, draft.text]);

  function togglePreview() {
    setPreviewOpen((value) => !value);
    requestAnimationFrame(() => {
      editorRef.current?.focus();
    });
  }

  function insertMarkdown(before: string, after: string, placeholder: string) {
    if (readOnly) return;
    editorRef.current?.replaceSelection(before, after, placeholder);
  }

  useEffect(() => {
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const nextVisible = (anchorGeometry ? anchorGeometry.isVisible() : draft.range ? rangeIntersectsViewport(draft.range) : true);
      setAnchorVisible((previous) => previous === nextVisible ? previous : nextVisible);
      const nextPosition = positionComposerNear(
        (anchorGeometry ? anchorGeometry.getRect() : draft.range?.getBoundingClientRect()) ?? draft.rect,
        width,
        composerRef.current?.getBoundingClientRect(),
      );
      setPosition((previous) => (
        previous.top === nextPosition.top && previous.left === nextPosition.left
          ? previous
          : nextPosition
      ));
    };
    const schedule = () => {
      if (frame === null) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [draft.range, draft.rect, anchorGeometry, width]);

  return (
    <div
      ref={composerRef}
      className={"composer" + (split ? " is-split" : "")}
      style={{
        top: position.top,
        left: position.left,
        visibility: anchorVisible ? "visible" : "hidden",
        pointerEvents: anchorVisible ? "auto" : "none",
      }}
      aria-hidden={!anchorVisible}
      data-lumen-overlay=""
    >
      <div className="composer-heading">New lens</div>
      {restored && (
        <div className="composer-draft-note">
          <span>Local draft restored</span>
          <button type="button" disabled={busy} onClick={() => void discardDraft()}>Discard</button>
        </div>
      )}
      {overlapLenses.length > 0 && (
        <div className="overlap-hint">
          <span>{overlapLenses.length} {overlapLenses.length === 1 ? "other wrote" : "others wrote"} here</span>
          <button type="button" aria-expanded={lensPanelMode === "peek"} onClick={() => setLensPanelMode((mode) => mode === "peek" ? "closed" : "peek")}>Peek</button>
        </div>
      )}
      <div className="composer-workspace">
        <div className="composer-editor">
          <ReferenceAwareEditor
            ref={editorRef}
            value={body}
            readOnly={readOnly}
            knownLenses={knownLenses}
            currentRoomId={currentRoomId}
            unavailableLensIds={unavailableLensIds}
            placeholder="Leave a thought beside this passage..."
            onChange={(nextBody, selection) => {
              setBody(nextBody);
              selectionRef.current = selection;
              const openRef = nextBody.slice(0, selection[0]).match(/\[\[([^\]\n]*)$/);
              if (openRef) {
                setRefQuery(openRef[1]);
                setFormatMenuOpen(false);
                setLensPanelMode("reference");
              }
            }}
            onReferenceOpen={openReference}
            onReferenceReplace={(raw) => { setReplaceRaw(raw); setRefQuery(""); setLensPanelMode("reference"); }}
          />
          {lensPanelMode !== "closed" && (
            <div className="ref-insert-list">
              {lensPanelMode === "reference" && <input aria-label="Find a Lens on this page" type="text" placeholder="Find a Lens on this page" value={refQuery} onChange={(event) => setRefQuery(event.target.value)} />}
              {panelLenses.length > 0 && <div className="ref-insert-group-label">This page</div>}
              {pageMatches.map((lens) => (
                <button key={lens.id} type="button" className="ref-insert-item" disabled={readOnly || unavailableLensIds?.has(lens.id)} aria-label={referencePresentation({ kind: "lens", value: lens.id, lens, currentRoomId, unavailable: unavailableLensIds?.has(lens.id) }).accessibleName} onClick={() => insertLensRef(lens.id)}>
                  <span className="ref-insert-meta"><span>@{lens.anonymous ? "Anonymous" : lens.author?.handle ?? "unknown"}</span></span>
                  <ReferenceToken kind="lens" value={lens.id} lens={lens} currentRoomId={currentRoomId} unavailable={unavailableLensIds?.has(lens.id)} variant="picker" />
                </button>
              ))}
              {lensPanelMode === "reference" && <div className="ref-insert-group-label">Kept</div>}
              {lensPanelMode === "reference" && keptLenses.map((lens) => (
                <button key={lens.id} type="button" className="ref-insert-item" disabled={readOnly} onClick={() => insertLensRef(lens.id)} aria-label={`Lens reference: ${lens.body}, on ${lens.pageTitle}`}>
                  <span className="ref-insert-meta">{lens.pageTitle}</span>
                  <ReferenceToken kind="lens" value={lens.id} lens={lens} currentRoomId={currentRoomId} variant="picker" />
                </button>
              ))}
              {lensPanelMode === "reference" && keptLenses.length === 0 && <span className="ref-insert-empty">Right-click a Lens and choose Keep to use it on any page.</span>}
              {lensPanelMode === "peek" && pageMatches.length === 0 && <span className="ref-insert-empty">No overlapping Lens.</span>}
            </div>
          )}
        </div>
        {previewOpen && (
          <div className="composer-preview-pane" aria-label="Lens preview" onClickCapture={(event) => {
            if ((event.target as Element).closest("a, .ref-lens")) event.preventDefault();
          }}>
            <div className="thread-header"><blockquote className="thread-shared-quote">"{draft.text.slice(0, 160)}"</blockquote></div>
            {body.trim() ? <LensPanel lens={previewLens} depth={0} stackLabel="" entryMode="single" expanded hasAnchor={true} showActions={false} currentRoomId={currentRoomId} knownLenses={knownLenses} unavailableLensIds={unavailableLensIds} onReact={async () => {}} onJumpToAnchor={() => {}} /> : <p className="composer-preview-empty">Your Lens will appear here.</p>}
          </div>
        )}
      </div>
      {error && <div className="err">{error}</div>}
      <button type="button" className="composer-identity" disabled={readOnly} role="switch" aria-checked={anonymous} onClick={() => setAnonymous((value) => !value)}>
        <span>{anonymous ? t("composer.postingAnonymously") : authorHandle ? t("composer.postingAs", { handle: authorHandle }) : t("composer.postingWithAccount")}</span>
        {anonymous && <small>Your handle is still recorded for moderation.</small>}
      </button>
      <div className="composer-footer">
        <div className="composer-tools">
          <div className="composer-format">
            <button type="button" className={formatMenuOpen ? "tool-toggle selected" : "tool-toggle"} aria-label={t("common.format")} disabled={readOnly} aria-expanded={formatMenuOpen} data-tooltip={t("common.format")} onClick={() => { setLensPanelMode("closed"); setFormatMenuOpen((value) => !value); }}><ComposerIcon kind="format" /></button>
            {formatMenuOpen && (
              <div className="composer-markdown-actions" role="group" aria-label={t("common.markdownFormatting")}>
                <button type="button" aria-label={t("common.bold")} disabled={readOnly} title={t("common.bold")} onClick={() => insertMarkdown("**", "**", "bold")}><strong>B</strong></button>
                <button type="button" aria-label={t("common.italic")} disabled={readOnly} title={t("common.italic")} onClick={() => insertMarkdown("*", "*", "italic")}><em>I</em></button>
                <button type="button" aria-label={t("common.quote")} disabled={readOnly} title={t("common.quote")} onClick={() => insertMarkdown("> ", "", "quote")}>&gt;</button>
                <button type="button" aria-label={t("common.list")} disabled={readOnly} title={t("common.list")} onClick={() => insertMarkdown("- ", "", "item")}>-</button>
                <button type="button" aria-label={t("common.code")} disabled={readOnly} title={t("common.code")} onClick={() => insertMarkdown("\x60", "\x60", "code")}>&lt;/&gt;</button>
                <button type="button" aria-label={t("common.link")} disabled={readOnly} title={t("common.link")} onClick={() => insertMarkdown("[", "](https://)", "link")}>#</button>
              </div>
            )}
          </div>
          <button type="button" className={lensPanelMode === "reference" ? "tool-toggle selected" : "tool-toggle"} aria-label={t("common.insertReference")} disabled={readOnly} aria-pressed={lensPanelMode === "reference"} data-tooltip={t("common.insertReference")} onClick={() => { setFormatMenuOpen(false); setLensPanelMode((mode) => mode === "reference" ? "closed" : "reference"); }}><ComposerIcon kind="reference" /></button>
          <button type="button" className={previewOpen ? "tool-toggle selected" : "tool-toggle"} aria-label={t("common.preview")} aria-pressed={previewOpen} data-tooltip={t("common.preview")} onClick={togglePreview}><ComposerIcon kind="preview" /></button>
        </div>
        <div className="composer-actions">
          <button type="button" className="cancel" onClick={() => void cancel()} disabled={busy}>{published ? t("common.close") : t("common.cancel")}</button>
          <button type="button" onClick={submit} disabled={busy || published}>{busy ? t("common.publishing") : t("common.publish")}</button>
        </div>
      </div>
      {peek && <LensPeek peek={peek} currentRoomId={currentRoomId ?? ""} onEnter={() => {}} onLeave={() => {}} onDismiss={() => setPeek(null)} onPush={() => setPeek(null)} />}
    </div>
  );
}

function ComposerIcon({ kind }: { kind: "format" | "reference" | "preview" }) {
  const path = kind === "format" ? "M2 4h12M2 8h8M2 12h12" : kind === "reference" ? "M5 2H2v12h3M11 2h3v12h-3" : "M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4Zm6.5-2v4M6 8h4";
  return <svg className="composer-icon" viewBox="0 0 16 16" aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function positionComposerNear(
  anchorRect: DOMRect,
  width: number,
  composerRect?: DOMRect | null,
): { top: number; left: number } {
  const height = Math.min(composerRect?.height ?? 320, Math.max(80, window.innerHeight - 16));
  const below = anchorRect.bottom + 12;
  const above = anchorRect.top - height - 12;
  const top = below + height <= window.innerHeight - 8 || above < 8 ? below : above;
  return {
    top: Math.max(8, Math.min(window.innerHeight - height - 8, top)),
    left: Math.max(8, Math.min(window.innerWidth - width - 8, anchorRect.left)),
  };
}
