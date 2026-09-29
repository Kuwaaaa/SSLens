import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { Lens } from "@lumen/schema";

const LENS_REF_RE = /\[\[lens:([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export interface ReferenceAwareEditorHandle {
  focus: () => void;
  getSelection: () => [number, number];
  replaceSelection: (before: string, after: string, placeholder: string) => void;
  insertReference: (lensId: string) => void;
}

interface ReferenceAwareEditorProps {
  value: string;
  knownLenses: Lens[];
  placeholder: string;
  onChange: (value: string, selection: [number, number]) => void;
}

interface EditorToken {
  kind: "text" | "lens";
  value: string;
  raw: string;
  label?: string;
}

export const ReferenceAwareEditor = forwardRef<ReferenceAwareEditorHandle, ReferenceAwareEditorProps>(function ReferenceAwareEditor(
  { value, knownLenses, placeholder, onChange },
  forwardedRef,
) {
  const editorRef = useRef<HTMLDivElement>(null);
  const pendingSelectionRef = useRef<[number, number] | null>(null);
  const lastSelectionRef = useRef<[number, number]>([0, 0]);
  const inputSelectionRef = useRef<{ selection: [number, number]; inputType: string; data: string } | null>(null);
  const composingRef = useRef(false);
  const [revealedReference, setRevealedReference] = useState<string | null>(null);

  function commit(nextValue: string, selection: [number, number]) {
    pendingSelectionRef.current = selection;
    lastSelectionRef.current = selection;
    onChange(nextValue, selection);
  }

  useImperativeHandle(forwardedRef, () => ({
    focus() {
      editorRef.current?.focus();
    },
    getSelection() {
      return readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
    },
    replaceSelection(before, after, placeholderText) {
      const selection = readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
      const content = value.slice(selection[0], selection[1]) || placeholderText;
      const nextValue = value.slice(0, selection[0]) + before + content + after + value.slice(selection[1]);
      commit(nextValue, [selection[0] + before.length, selection[0] + before.length + content.length]);
    },
    insertReference(lensId) {
      const selection = readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
      let start = selection[0];
      const openRef = value.slice(0, start).match(/\[\[[^\]\n]*$/);
      if (openRef) start -= openRef[0].length;
      const prefix = value.slice(0, start);
      const suffix = value.slice(selection[1]);
      const spacerBefore = prefix.length > 0 && !/\s$/.test(prefix) ? " " : "";
      const spacerAfter = suffix.length > 0 && !/^\s/.test(suffix) ? " " : "";
      const inserted = `${spacerBefore}[[lens:${lensId}]]${spacerAfter}`;
      commit(prefix + inserted + suffix, [start + inserted.length, start + inserted.length]);
    },
  }), [value, onChange]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || composingRef.current) return;
    const currentValue = serializeEditor(editor);
    const missingSentinel = value.endsWith("\n") && !(editor.lastChild && isSentinel(editor.lastChild));
    const shouldRender = currentValue !== value || containsRawLensReference(editor) || missingSentinel;
    const selection = pendingSelectionRef.current ?? (shouldRender ? readSourceSelection(editor) : null);
    if (shouldRender) {
      renderEditor(editor, value, knownLenses);
    }
    if (selection) setSourceSelection(editor, selection);
    pendingSelectionRef.current = null;
  }, [value, knownLenses]);

  useEffect(() => {
    editorRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!revealedReference) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(".composer-reference-detail, .composer-reference-chip")) setRevealedReference(null);
    };
    document.addEventListener("mousedown", close, true);
    return () => document.removeEventListener("mousedown", close, true);
  }, [revealedReference]);

  function handleInput() {
    if (composingRef.current || !editorRef.current) return;
    const serialized = serializeEditor(editorRef.current);
    const inputContext = inputSelectionRef.current;
    inputSelectionRef.current = null;
    const nativeSelection = readSourceSelection(editorRef.current);
    const selection = inputContext
      ? selectionAfterInput(inputContext, nativeSelection, serialized.length)
      : nativeSelection ?? lastSelectionRef.current;
    lastSelectionRef.current = selection;
    pendingSelectionRef.current = selection;
    onChange(serialized, selection);
  }

  // Chrome's native line-break insertion adds <br>/<div> markup that does not map back to source
  // offsets, so newlines and pastes are spliced into the source string and re-rendered instead.
  function insertPlainText(text: string) {
    const selection = readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
    const nextValue = value.slice(0, selection[0]) + text + value.slice(selection[1]);
    const caret = selection[0] + text.length;
    inputSelectionRef.current = null;
    commit(nextValue, [caret, caret]);
  }

  function removeReference() {
    if (!revealedReference) return;
    const start = value.indexOf(revealedReference);
    if (start < 0) return;
    const nextValue = value.slice(0, start) + value.slice(start + revealedReference.length);
    setRevealedReference(null);
    commit(nextValue, [start, start]);
  }

  return (
    <div className="composer-reference-editor-shell">
      <div
        ref={editorRef}
        className="composer-reference-editor"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Lens body"
        aria-multiline="true"
        data-placeholder={placeholder}
        onInput={handleInput}
        onBeforeInput={(event) => {
          const nativeEvent = event.nativeEvent as InputEvent;
          // Composition updates land through the IME; let the browser own the caret there.
          if (nativeEvent.isComposing || nativeEvent.inputType?.startsWith("insertComposition")) return;
          const nativeSelection = readSourceSelection(editorRef.current);
          const existingInput = inputSelectionRef.current;
          const selection = existingInput
            && existingInput.inputType === nativeEvent.inputType
            && existingInput.data === (nativeEvent.data ?? "")
            ? existingInput.selection
            : nativeSelection ?? lastSelectionRef.current;
          if (nativeEvent.inputType) {
            inputSelectionRef.current = {
              selection,
              inputType: nativeEvent.inputType,
              data: nativeEvent.data ?? inputSelectionRef.current?.data ?? "",
            };
          }
        }}
        onCompositionStart={() => { composingRef.current = true; inputSelectionRef.current = null; }}
        onCompositionEnd={() => { composingRef.current = false; handleInput(); }}
        onKeyDown={(event) => {
          // Keys pressed while an IME is composing (including Enter to confirm) belong to the IME.
          if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter") {
            event.preventDefault();
            insertPlainText("\n");
            return;
          }
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          const selection = readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
          // Newlines are owned by the source string (see insertPlainText); deleting one natively
          // would remove the trailing-line sentinel instead of the "\n".
          const collapsed = selection[0] === selection[1];
          if (collapsed && event.key === "Backspace" && value[selection[0] - 1] === "\n") {
            event.preventDefault();
            commit(value.slice(0, selection[0] - 1) + value.slice(selection[0]), [selection[0] - 1, selection[0] - 1]);
            return;
          }
          if (collapsed && event.key === "Delete" && value[selection[0]] === "\n") {
            event.preventDefault();
            commit(value.slice(0, selection[0]) + value.slice(selection[0] + 1), selection);
            return;
          }
          if (event.key.length === 1) {
            inputSelectionRef.current = { selection, inputType: "insertText", data: event.key };
          } else if (event.key === "Backspace") {
            inputSelectionRef.current = { selection, inputType: "deleteContentBackward", data: "" };
          } else if (event.key === "Delete") {
            inputSelectionRef.current = { selection, inputType: "deleteContentForward", data: "" };
          }
        }}
        onPaste={(event) => {
          event.preventDefault();
          insertPlainText(event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
        }}
        onSelect={() => {
          const selection = readSourceSelection(editorRef.current);
          if (selection) lastSelectionRef.current = selection;
        }}
        onKeyUp={() => {
          const selection = readSourceSelection(editorRef.current);
          if (selection) lastSelectionRef.current = selection;
        }}
        onMouseUp={() => {
          const selection = readSourceSelection(editorRef.current);
          if (selection) lastSelectionRef.current = selection;
        }}
        onClick={(event) => {
          const chip = (event.target as Element).closest<HTMLElement>(".composer-reference-chip");
          setRevealedReference(chip?.dataset.referenceRaw ?? null);
        }}
      />
      {revealedReference && (
        <div className="composer-reference-detail">
          <code>{revealedReference.slice(2, -2)}</code>
          <button type="button" onClick={() => { void navigator.clipboard.writeText(revealedReference); }}>Copy</button>
          <button type="button" onClick={removeReference}>Remove</button>
        </div>
      )}
    </div>
  );
});

export function tokenizeComposerBody(body: string): EditorToken[] {
  const tokens: EditorToken[] = [];
  let lastIndex = 0;
  LENS_REF_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LENS_REF_RE.exec(body)) !== null) {
    if (match.index > lastIndex) tokens.push({ kind: "text", value: body.slice(lastIndex, match.index), raw: body.slice(lastIndex, match.index) });
    tokens.push({ kind: "lens", value: match[1].trim(), label: match[2]?.trim(), raw: match[0] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < body.length) tokens.push({ kind: "text", value: body.slice(lastIndex), raw: body.slice(lastIndex) });
  return tokens;
}

function renderEditor(editor: HTMLElement, body: string, knownLenses: Lens[]) {
  editor.replaceChildren();
  for (const token of tokenizeComposerBody(body)) {
    if (token.kind === "text") {
      editor.append(document.createTextNode(token.value));
      continue;
    }
    const lens = knownLenses.find((candidate) => candidate.id === token.value);
    const chip = document.createElement("span");
    chip.className = "composer-reference-chip";
    chip.contentEditable = "false";
    chip.dataset.referenceRaw = token.raw;
    chip.textContent = token.label || referenceLabel(lens, token.value);
    chip.title = "Click to show reference ID";
    editor.append(chip);
  }
  // A trailing "\n" has no visible line under pre-wrap; the sentinel gives the caret somewhere to sit.
  if (body.endsWith("\n")) {
    const sentinel = document.createElement("br");
    sentinel.dataset.lumenSentinel = "";
    editor.append(sentinel);
  }
}

// Our trailing-line sentinel, or the placeholder <br> Chrome inserts to keep an emptied last line
// open. A <br> in last position never adds a visible line of its own, so neither maps to source text.
function isSentinel(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return node.dataset.lumenSentinel !== undefined || (node.tagName === "BR" && node.nextSibling === null);
}

function referenceLabel(lens: Lens | undefined, id: string): string {
  if (!lens) return `Lens ${id.slice(0, 8)}...`;
  const author = lens.anonymous ? "Anonymous" : `@${lens.author?.handle ?? "unknown"}`;
  const summary = lens.body.replace(/\s+/g, " ").trim();
  return `${author} · ${summary.length > 34 ? summary.slice(0, 34).trimEnd() + "..." : summary}`;
}

function serializeEditor(editor: HTMLElement): string {
  return [...editor.childNodes].map(serializeNode).join("");
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? "";
  if (!(node instanceof HTMLElement) || isSentinel(node)) return "";
  if (node.dataset.referenceRaw) return node.dataset.referenceRaw;
  if (node.tagName === "BR") return "\n";
  const content = [...node.childNodes].map(serializeNode).join("");
  return node.tagName === "DIV" || node.tagName === "P" ? content + "\n" : content;
}

function containsRawLensReference(editor: HTMLElement): boolean {
  return [...editor.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\[\[lens:[^\]]+\]\]/.test(node.nodeValue ?? ""));
}

// Derived from serializeNode so DOM offsets and the serialized source can never disagree.
function sourceLength(node: Node): number {
  return serializeNode(node).length;
}

function sourceOffset(editor: HTMLElement, target: Node, offset: number): number | null {
  let total = 0;
  const visit = (node: Node): boolean => {
    if (node === target) {
      if (node.nodeType === Node.TEXT_NODE) total += Math.min(offset, node.nodeValue?.length ?? 0);
      else total += [...node.childNodes].slice(0, offset).reduce((sum, child) => sum + sourceLength(child), 0);
      return true;
    }
    if (node !== editor && !node.contains(target)) {
      total += sourceLength(node);
      return false;
    }
    for (const child of node.childNodes) {
      if (visit(child)) return true;
    }
    return false;
  };
  return visit(editor) ? total : null;
}

// The overlay renders inside a shadow root, where `window.getSelection()` retargets ranges to the
// shadow host. Chrome exposes the real caret through `ShadowRoot.getSelection()`; other engines keep
// shadow nodes on the document selection, so fall back to it.
function activeSelection(node: Node): Selection | null {
  const root = node.getRootNode();
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    const shadowSelection = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.();
    if (shadowSelection) return shadowSelection;
  }
  return node.ownerDocument?.getSelection?.() ?? window.getSelection();
}

function readSourceSelection(editor: HTMLElement | null): [number, number] | null {
  if (!editor) return null;
  const selection = activeSelection(editor);
  if (!selection || selection.rangeCount === 0) return null;
  let range: Range;
  try {
    range = selection.getRangeAt(0);
  } catch {
    return null;
  }
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  const start = sourceOffset(editor, range.startContainer, range.startOffset);
  const end = sourceOffset(editor, range.endContainer, range.endOffset);
  return start === null || end === null ? null : [start, end];
}

export function selectionAfterInput(
  input: { selection: [number, number]; inputType: string; data: string },
  nativeSelection: [number, number] | null,
  contentLength: number,
): [number, number] {
  const [start, end] = input.selection;
  if (input.data && !input.inputType.startsWith("delete")) {
    const next = Math.min(contentLength, start + input.data.length);
    return [next, next];
  }
  if (input.inputType === "deleteContentBackward") {
    const next = Math.max(0, start - (start === end ? 1 : 0));
    return [next, next];
  }
  if (input.inputType === "deleteContentForward") {
    return [Math.min(contentLength, start), Math.min(contentLength, start)];
  }
  return nativeSelection ?? [Math.min(contentLength, end), Math.min(contentLength, end)];
}

function setSourceSelection(editor: HTMLElement, selection: [number, number]) {
  const start = findDomPoint(editor, selection[0]);
  const end = findDomPoint(editor, selection[1]);
  // Focus first: focusing an unfocused contentEditable resets the caret to its start.
  editor.focus({ preventScroll: true });
  const browserSelection = activeSelection(editor);
  if (!browserSelection) return;
  try {
    // `setBaseAndExtent` keeps shadow-tree nodes, unlike `removeAllRanges` + `addRange`.
    browserSelection.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
  } catch {
    const range = (editor.ownerDocument ?? document).createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    browserSelection.removeAllRanges();
    browserSelection.addRange(range);
  }
}

function findDomPoint(editor: HTMLElement, requestedOffset: number): { node: Node; offset: number } {
  let remaining = Math.max(0, requestedOffset);
  for (const child of editor.childNodes) {
    const length = sourceLength(child);
    if (remaining <= length) {
      if (child.nodeType === Node.TEXT_NODE) return { node: child, offset: Math.min(remaining, child.nodeValue?.length ?? 0) };
      const index = [...editor.childNodes].indexOf(child);
      return { node: editor, offset: remaining < length / 2 ? index : index + 1 };
    }
    remaining -= length;
  }
  return { node: editor, offset: editor.childNodes.length };
}
