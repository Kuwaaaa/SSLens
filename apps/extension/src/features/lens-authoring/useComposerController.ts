import type { Lens } from "@lumen/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { DraftSession, composerDraftRepository } from "./drafts";
import { composerSubmitPayload, emptyComposer, friendlyComposerError, hasComposerContent, createInitialComposerState, updateComposerState, type ComposerState } from "./model";

export type ComposerInput = ReturnType<typeof composerSubmitPayload>;
export type RegisterDraftFlush = (flush: (() => Promise<void>) | null) => void;
interface Options {
  draftKey: string;
  onSubmit: (input: ComposerInput) => void | Lens | Promise<void | Lens>;
  onPublished?: (lens: void | Lens) => void;
  onCancel: () => void;
  registerDraftFlush?: RegisterDraftFlush;
}
export function useComposerController({ draftKey, onSubmit, onPublished, onCancel, registerDraftFlush }: Options) {
  const initialSession = useMemo(() => new DraftSession(draftKey, composerDraftRepository()), [draftKey]);
  const session = useRef(initialSession);
  const mounted = useRef(false);
  const publishing = useRef<Promise<void> | null>(null);
  const locked = useRef(false);
  const [state, setState] = useState(createInitialComposerState);
  function setField<K extends keyof ComposerState>(field: K, value: ComposerState[K] | ((current: ComposerState[K]) => ComposerState[K])) {
    setState(current => updateComposerState(current, field, value));
  }
  const setLensPanelMode = (value: ComposerState["lensPanelMode"] | ((current: ComposerState["lensPanelMode"]) => ComposerState["lensPanelMode"])) => setField("lensPanelMode", value);
  const setRefQuery = (value: string) => setField("refQuery", value);
  const setPreviewOpen = (value: boolean | ((current: boolean) => boolean)) => setField("previewOpen", value);
  const setFormatMenuOpen = (value: boolean | ((current: boolean) => boolean)) => setField("formatMenuOpen", value);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const persistenceError = () => { if (mounted.current) setSaveError("Could not save your draft. Keep this editor open and try again."); };
  const saved = () => { if (mounted.current) setSaveError(null); };
  useEffect(() => {
    mounted.current = true;
    let active = true;
    void initialSession.restore().then(saved => {
      if (active && saved && !initialSession.dirty) { setState(current => ({ ...current, ...saved })); setRestored(true); }
    }).catch(persistenceError);
    return () => {
      active = false;
      mounted.current = false;
      // React cleanup cannot await. Queue the captured session before a same-key reopen reads.
      void session.current.flush().catch(() => {});
    };
  }, [initialSession]);
  useEffect(() => {
    registerDraftFlush?.(async () => {
      // Document replacement waits for a pending publish before deciding whether to save.
      await publishing.current?.catch(() => {});
      await session.current.flush();
      saved();
    });
    return () => registerDraftFlush?.(null);
  }, [registerDraftFlush]);
  function edit(next: { body: string; anonymous: boolean }) {
    if (locked.current || published || session.current.terminal) return;
    session.current.edit(next, persistenceError, saved);
    setState(current => ({ ...current, ...next }));
  }
  function setBody(body: string) { edit({ ...session.current.snapshot, body }); }
  function setAnonymous(value: boolean | ((current: boolean) => boolean)) {
    const current = session.current.snapshot;
    edit({ ...current, anonymous: typeof value === "function" ? value(current.anonymous) : value });
  }
  async function cancel() {
    if (locked.current) return;
    if (published) { onCancel(); return; }
    locked.current = true; setBusy(true); setError(null);
    try { await session.current.flush(); saved(); onCancel(); }
    catch { persistenceError(); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  async function discardDraft() {
    if (locked.current || published) return;
    locked.current = true; setBusy(true);
    const previous = session.current;
    try {
      await previous.clear();
      session.current = new DraftSession(draftKey, composerDraftRepository());
      setState(current => ({ ...current, ...emptyComposer() })); setRestored(false); setError(null); saved();
    } catch {
      previous.terminal = false;
      persistenceError();
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  async function submit() {
    if (locked.current || published || session.current.terminal) return;
    const current = session.current;
    if (!hasComposerContent(current.snapshot)) { setError("Write something before publishing."); return; }
    locked.current = true; setBusy(true); setError(null);
    const finishPublish = current.trackPublish();
    const task = (async () => {
      let result: void | Lens;
      try { result = await onSubmit(composerSubmitPayload(current.snapshot.body, current.snapshot.anonymous)); }
      catch (error) {
        if (mounted.current) setError(friendlyComposerError(error));
        // A failed publish can finish after the editor unmounts.
        await current.flush().then(saved, persistenceError);
        return;
      }
      if (mounted.current) setPublished(true);
      try { await current.complete(); if (mounted.current) onPublished?.(result); }
      catch { if (mounted.current) setError("Your Lens was published, but the saved draft could not be removed. Do not publish it again."); }
    })();
    publishing.current = task;
    try { await task; }
    finally { finishPublish(); publishing.current = null; locked.current = false; if (mounted.current) setBusy(false); }
  }
  return { ...state, setBody, setAnonymous, restored, busy, published, error: error ?? saveError,
    setLensPanelMode, setRefQuery, setPreviewOpen, setFormatMenuOpen, cancel, discardDraft, submit };
}
