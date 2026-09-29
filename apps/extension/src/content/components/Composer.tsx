import { useEffect, useMemo, useRef, useState } from "react";
import type { Lens } from "@lumen/schema";

import type { SelectionDraft } from "../types";
import { rangeIntersectsViewport } from "../surface/viewport";
import { LensBody } from "./LensBody";
import { ReferenceAwareEditor, type ReferenceAwareEditorHandle } from "./ReferenceAwareEditor";

type LensPanelMode = "closed" | "peek" | "reference";

interface ComposerProps {
  draft: SelectionDraft;
  referenceLenses: Lens[];
  overlapLenses: Lens[];
  onCancel: () => void;
  onContentStateChange: (hasContent: boolean) => void;
  onSubmit: (input: { type: "quick"; body: string; tags: string[]; anonymous: boolean }) => void | Promise<void>;
}

export function Composer({
  draft,
  referenceLenses,
  overlapLenses,
  onCancel,
  onContentStateChange,
  onSubmit,
}: ComposerProps) {
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [lensPanelMode, setLensPanelMode] = useState<LensPanelMode>("closed");
  const [refQuery, setRefQuery] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const selectionRef = useRef<[number, number]>([0, 0]);
  const dirtyRef = useRef(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<ReferenceAwareEditorHandle>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  const split = previewOpen && window.innerWidth >= 680;
  const width = split ? 760 : 390;
  const [position, setPosition] = useState(() => positionComposerNear(draft.rect, width));
  const [anchorVisible, setAnchorVisible] = useState(() => rangeIntersectsViewport(draft.range));
  const draftKey = useMemo(() => {
    let hash = 2166136261;
    for (const character of window.location.href + "|" + draft.text) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    return "lumen.composerDraft." + (hash >>> 0).toString(36);
  }, [draft.text]);
  const panelLenses = lensPanelMode === "peek" ? overlapLenses : referenceLenses;
  const matchingLenses = panelLenses.filter((lens) => {
    const query = refQuery.trim().toLowerCase();
    return !query || lens.body.toLowerCase().includes(query) || lens.author?.handle.toLowerCase().includes(query);
  }).slice(0, 20);

  useEffect(() => {
    let cancelled = false;
    void chrome.storage.local.get(draftKey).then((stored) => {
      if (cancelled || dirtyRef.current) return;
      const saved = stored[draftKey] as { body?: string; anonymous?: boolean; at?: number } | undefined;
      if (!saved || !saved.at || saved.at < Date.now() - 30 * 24 * 60 * 60 * 1000 || typeof saved.body !== "string") return;
      setBody(saved.body);
      setAnonymous(saved.anonymous === true);
      setRestored(true);
    }).catch(() => {}).finally(() => { if (!cancelled) setDraftLoaded(true); });
    return () => { cancelled = true; };
  }, [draftKey]);

  useEffect(() => {
    if (!draftLoaded) return;
    const timer = window.setTimeout(() => { void saveDraft(); }, 450);
    return () => window.clearTimeout(timer);
  }, [draftLoaded, draftKey, body, anonymous]);

  useEffect(() => {
    onContentStateChange(body.trim().length > 0);
  }, [body, onContentStateChange]);

  useEffect(() => () => onContentStateChange(false), [onContentStateChange]);

  function saveDraft() {
    return chrome.storage.local.set({ [draftKey]: { body, anonymous, at: Date.now() } });
  }

  async function submit() {
    if (!body.trim()) {
      setError("Write something before publishing.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ type: "quick", body: body.trim(), tags: [], anonymous });
      void chrome.storage.local.remove(draftKey).catch(() => {});
    } catch (e) {
      setError(friendlyComposerError(e));
    } finally {
      setBusy(false);
    }
  }

  function insertLensRef(lensId: string) {
    editorRef.current?.insertReference(lensId);
    dirtyRef.current = true;
    setLensPanelMode("closed");
  }

  function togglePreview() {
    setPreviewOpen((value) => !value);
    requestAnimationFrame(() => {
      editorRef.current?.focus();
    });
  }

  function discardDraft() {
    dirtyRef.current = true;
    setBody("");
    setAnonymous(false);
    setRestored(false);
    setError(null);
    void chrome.storage.local.remove(draftKey).catch(() => {});
    requestAnimationFrame(() => editorRef.current?.focus());
  }

  function insertMarkdown(before: string, after: string, placeholder: string) {
    editorRef.current?.replaceSelection(before, after, placeholder);
    dirtyRef.current = true;
  }

  useEffect(() => {
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const nextVisible = rangeIntersectsViewport(draft.range);
      setAnchorVisible((previous) => previous === nextVisible ? previous : nextVisible);
      const nextPosition = positionComposerNear(
        draft.range.getBoundingClientRect(),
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
  }, [draft.range, width]);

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
      {restored && (
        <div className="composer-draft-note">
          <span>Local draft restored</span>
          <button type="button" onClick={discardDraft}>Discard</button>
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
            knownLenses={referenceLenses}
            placeholder="Leave a thought beside this passage..."
            onChange={(nextBody, selection) => {
              dirtyRef.current = true;
              setBody(nextBody);
              selectionRef.current = selection;
              const openRef = nextBody.slice(0, selection[0]).match(/\[\[([^\]\n]*)$/);
              if (openRef) {
                setRefQuery(openRef[1]);
                setLensPanelMode("reference");
              }
            }}
          />
          {lensPanelMode !== "closed" && (
            <div className="ref-insert-list">
              {lensPanelMode === "reference" && <input aria-label="Find a Lens on this page" type="text" placeholder="Find a Lens on this page" value={refQuery} onChange={(event) => setRefQuery(event.target.value)} />}
              {matchingLenses.map((lens) => (
                <button key={lens.id} type="button" className="ref-insert-item" onClick={() => insertLensRef(lens.id)}>
                  <span className="ref-insert-meta"><span>@{lens.anonymous ? "Anonymous" : lens.author?.handle ?? "unknown"}</span></span>
                  <span className="ref-insert-body">{lens.body.slice(0, lensPanelMode === "peek" ? 120 : 72)}</span>
                </button>
              ))}
              {matchingLenses.length === 0 && <span className="ref-insert-empty">{lensPanelMode === "peek" ? "No overlapping Lens." : "No matching Lens on this page."}</span>}
            </div>
          )}
        </div>
        {previewOpen && (
          <div className="card composer-preview-card" aria-label="Lens preview" onClickCapture={(event) => {
            if ((event.target as Element).closest("a, .ref-lens")) event.preventDefault();
          }}>
            <div className="meta"><span>{anonymous ? "@Anonymous" : "Your Lens"}</span></div>
            <div className="quote">"{draft.text.slice(0, 160)}"</div>
            {body.trim() ? <LensBody body={body} knownLenses={referenceLenses} /> : <p className="composer-preview-empty">Your Lens will appear here.</p>}
          </div>
        )}
      </div>
      {error && <div className="err">{error}</div>}
      <div className="composer-footer">
        <div className="composer-tools">
          <div className="composer-format">
            <button type="button" className={formatMenuOpen ? "tool-toggle selected" : "tool-toggle"} aria-expanded={formatMenuOpen} title="Formatting" onClick={() => setFormatMenuOpen((value) => !value)}>Aa</button>
            {formatMenuOpen && (
              <div className="composer-markdown-actions" role="group" aria-label="Markdown formatting">
                <button type="button" aria-label="Bold" title="Bold" onClick={() => insertMarkdown("**", "**", "bold")}><strong>B</strong></button>
                <button type="button" aria-label="Italic" title="Italic" onClick={() => insertMarkdown("*", "*", "italic")}><em>I</em></button>
                <button type="button" aria-label="Quote" title="Quote" onClick={() => insertMarkdown("> ", "", "quote")}>&gt;</button>
                <button type="button" aria-label="List" title="List" onClick={() => insertMarkdown("- ", "", "item")}>-</button>
                <button type="button" aria-label="Code" title="Code" onClick={() => insertMarkdown("\x60", "\x60", "code")}>&lt;/&gt;</button>
                <button type="button" aria-label="Link" title="Link" onClick={() => insertMarkdown("[", "](https://)", "link")}>#</button>
              </div>
            )}
          </div>
          {referenceLenses.length > 0 && (
            <button type="button" className={lensPanelMode === "reference" ? "tool-toggle selected" : "tool-toggle"} aria-pressed={lensPanelMode === "reference"} title="Reference a Lens" onClick={() => setLensPanelMode((mode) => mode === "reference" ? "closed" : "reference")}>{"[["}</button>
          )}
          <button type="button" className={anonymous ? "tool-toggle selected" : "tool-toggle"} aria-pressed={anonymous} title="Post anonymously" onClick={() => setAnonymous((value) => !value)}>Anon</button>
          <button type="button" className={previewOpen ? "tool-toggle selected" : "tool-toggle"} aria-pressed={previewOpen} title="Preview" onClick={togglePreview}>Preview</button>
        </div>
        <div className="composer-actions">
          <button type="button" className="cancel" onClick={() => { void saveDraft().catch(() => {}); onCancel(); }} disabled={busy}>Cancel</button>
          <button type="button" onClick={submit} disabled={busy}>{busy ? "Publishing..." : "Publish"}</button>
        </div>
      </div>
    </div>
  );
}

export function friendlyComposerError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/401|unauthorized|token|sign.?in/i.test(message)) return "Your session expired. Sign in again, then retry.";
  if (/403|forbidden/i.test(message)) return "You do not have permission to publish this Lens.";
  if (/429|rate.?limit|too many/i.test(message)) return "Too many attempts. Wait a moment, then retry.";
  if (/network|fetch|offline|connect/i.test(message)) return "Could not reach lumen. Check your connection and retry.";
  return "Could not publish this Lens. Your draft is still here.";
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
