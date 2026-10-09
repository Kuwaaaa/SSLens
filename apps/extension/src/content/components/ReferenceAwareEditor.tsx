import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Lens } from "@lumen/schema";
import { ReferenceToken, referencePresentation } from "../../reference-token";

const LENS_REF_RE = /\[\[(lens|url):([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export interface ReferenceAwareEditorHandle {
  focus: () => void;
  getSelection: () => [number, number];
  replaceSelection: (before: string, after: string, placeholder: string) => void;
  insertReference: (lensId: string) => void;
  replaceReference: (raw: string, replacement: string) => void;
}

interface ReferenceAwareEditorProps {
  value: string;
  knownLenses: Lens[];
  currentRoomId?: string;
  unavailableLensIds?: ReadonlySet<string>;
  placeholder: string;
  onChange: (value: string, selection: [number, number]) => void;
  onReferenceOpen?: (raw: string, anchor: HTMLElement) => void;
  onReferenceReplace?: (raw: string) => void;
}

interface EditorToken {
  kind: "text" | "lens" | "url";
  value: string;
  raw: string;
  label?: string;
}

export const ReferenceAwareEditor = forwardRef<ReferenceAwareEditorHandle, ReferenceAwareEditorProps>(function ReferenceAwareEditor(
  { value, knownLenses, currentRoomId, unavailableLensIds, placeholder, onChange, onReferenceOpen, onReferenceReplace },
  forwardedRef,
) {
  const editorRef = useRef<HTMLDivElement>(null);
  const pendingSelectionRef = useRef<[number, number] | null>(null);
  const lastSelectionRef = useRef<[number, number]>([0, 0]);
  const inputSelectionRef = useRef<{ selection: [number, number]; inputType: string; data: string } | null>(null);
  const composingRef = useRef(false);
  const [revealedReference, setRevealedReference] = useState<string | null>(null);
  const [referenceMounts, setReferenceMounts] = useState<{ chip: HTMLElement; token: EditorToken }[]>([]);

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
    replaceReference(raw, replacement) {
      const replaced = replaceReferenceInBody(value, raw, replacement);
      if (!replaced) return;
      setRevealedReference(null);
      commit(replaced.value, [replaced.start + replacement.length, replaced.start + replacement.length]);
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
      setReferenceMounts(renderEditor(editor, value));
    }
    if (selection) setSourceSelection(editor, selection);
    pendingSelectionRef.current = null;
  }, [value, knownLenses]);

  useLayoutEffect(() => {
    for (const { chip, token } of referenceMounts) {
      const lens = knownLenses.find((candidate) => candidate.id === token.value);
      const unavailable = token.kind === "lens" && !!unavailableLensIds?.has(token.value);
      chip.setAttribute("aria-label", referencePresentation({ kind: token.kind as "lens" | "url", value: token.value, label: token.label, lens, currentRoomId, unavailable }).accessibleName);
      chip.classList.toggle("unavailable", unavailable);
      if (unavailable) {
        chip.setAttribute("aria-disabled", "true");
        chip.removeAttribute("role");
        chip.title = "Unavailable reference; press Backspace to remove";
      } else {
        chip.removeAttribute("aria-disabled");
        chip.setAttribute("role", "button");
        chip.title = "Reference options";
      }
    }
  }, [referenceMounts, knownLenses, currentRoomId, unavailableLensIds]);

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

  function openReference() {
    const chip = referenceMounts.find(({ token }) => token.raw === revealedReference)?.chip;
    if (revealedReference && chip) onReferenceOpen?.(revealedReference, chip);
  }

  const revealedMount = referenceMounts.find(({ token }) => token.raw === revealedReference);
  const revealedLens = revealedMount?.token.kind === "lens" ? knownLenses.find((candidate) => candidate.id === revealedMount.token.value) : undefined;
  const detailStyle = revealedMount && editorRef.current ? referenceDetailPosition(revealedMount.chip, editorRef.current.parentElement) : undefined;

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
          const chip = (event.target as Element).closest<HTMLElement>(".composer-reference-chip");
          if (chip && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            setRevealedReference(chip.getAttribute("aria-disabled") === "true" ? null : chip.dataset.referenceRaw ?? null);
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            insertPlainText("\n");
            return;
          }
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          const selection = readSourceSelection(editorRef.current) ?? lastSelectionRef.current;
          if (event.key === "Backspace" || event.key === "Delete") {
            const chipStart = chip && editorRef.current ? sourceOffset(editorRef.current, chip, 0) : null;
            const deletionSelection: [number, number] = chipStart === null ? selection : [chipStart, chipStart + (chip?.dataset.referenceRaw?.length ?? 0)];
            const deletion = deleteReferenceAtSelection(value, deletionSelection, event.key === "Backspace" ? "backward" : "forward");
            if (deletion) {
              event.preventDefault();
              setRevealedReference(null);
              commit(deletion.value, deletion.selection);
              return;
            }
          }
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
          setRevealedReference(chip?.getAttribute("aria-disabled") === "true" ? null : chip?.dataset.referenceRaw ?? null);
        }}
      />
      {referenceMounts.map(({ chip, token }, index) => {
        const lens = knownLenses.find((candidate) => candidate.id === token.value);
        const reference = { kind: token.kind as "lens" | "url", value: token.value, label: token.label, lens, currentRoomId, unavailable: unavailableLensIds?.has(token.value) };
        return createPortal(<ReferenceToken {...reference} variant="editor" />, chip, index.toString());
      })}
      {revealedReference && (
        <div className="composer-reference-detail" style={detailStyle}>
          {revealedMount && <ReferenceToken kind={revealedMount.token.kind as "lens" | "url"} value={revealedMount.token.value} label={revealedMount.token.label} lens={revealedLens} currentRoomId={currentRoomId} variant="picker" />}
          <button type="button" onClick={openReference}>Open</button>
          <button type="button" onClick={() => onReferenceReplace?.(revealedReference)}>Replace</button>
          <button type="button" onClick={removeReference}>Remove</button>
        </div>
      )}
    </div>
  );
});

function referenceDetailPosition(chip: HTMLElement, shell: HTMLElement | null): React.CSSProperties | undefined {
  if (!shell) return undefined;
  const chipRect = chip.getBoundingClientRect();
  const shellRect = shell.getBoundingClientRect();
  const below = chipRect.bottom + 48 <= window.innerHeight;
  return {
    top: below ? chipRect.bottom - shellRect.top + 6 : chipRect.top - shellRect.top - 42,
    left: Math.max(0, Math.min(shellRect.width - 260, chipRect.left - shellRect.left)),
    right: "auto",
    bottom: "auto",
  };
}

export function tokenizeComposerBody(body: string): EditorToken[] {
  const tokens: EditorToken[] = [];
  let lastIndex = 0;
  LENS_REF_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LENS_REF_RE.exec(body)) !== null) {
    if (match.index > lastIndex) tokens.push({ kind: "text", value: body.slice(lastIndex, match.index), raw: body.slice(lastIndex, match.index) });
    tokens.push({ kind: match[1] as "lens" | "url", value: match[2].trim(), label: match[3]?.trim(), raw: match[0] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < body.length) tokens.push({ kind: "text", value: body.slice(lastIndex), raw: body.slice(lastIndex) });
  return tokens;
}

function renderEditor(editor: HTMLElement, body: string) {
  const mounts: { chip: HTMLElement; token: EditorToken }[] = [];
  const tokens = tokenizeComposerBody(body);
  let consumedTextPrefix = 0;
  editor.replaceChildren();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === "text") {
      editor.append(document.createTextNode(token.value.slice(consumedTextPrefix)));
      consumedTextPrefix = 0;
      continue;
    }
    const chip = document.createElement("span");
    chip.className = "composer-reference-chip";
    chip.contentEditable = "false";
    chip.dataset.referenceRaw = token.raw;
    chip.tabIndex = 0;
    chip.setAttribute("role", "button");
    chip.title = "Reference options";
    const next = tokens[index + 1];
    const punctuation = next?.kind === "text" ? next.value.match(/^[.,!?;:)\]}%]+/)?.[0] ?? "" : "";
    if (punctuation) {
      const run = document.createElement("span");
      run.className = "composer-reference-run";
      run.append(chip);
      const punctuationNode = document.createElement("span");
      punctuationNode.className = "composer-reference-punctuation";
      punctuationNode.textContent = punctuation;
      run.append(punctuationNode);
      editor.append(run);
      consumedTextPrefix = punctuation.length;
    } else {
      editor.append(chip);
    }
    mounts.push({ chip, token });
  }
  // A trailing "\n" has no visible line under pre-wrap; the sentinel gives the caret somewhere to sit.
  if (body.endsWith("\n")) {
    const sentinel = document.createElement("br");
    sentinel.dataset.lumenSentinel = "";
    editor.append(sentinel);
  }
  return mounts;
}

export function deleteReferenceAtSelection(body: string, selection: [number, number], direction: "backward" | "forward"): { value: string; selection: [number, number] } | null {
  let offset = 0;
  let [start, end] = selection;
  let matched = false;
  for (const token of tokenizeComposerBody(body)) {
    const tokenEnd = offset + token.raw.length;
    const intersects = start === end
      ? direction === "backward" ? start > offset && start <= tokenEnd : start >= offset && start < tokenEnd
      : start < tokenEnd && end > offset;
    if (token.kind !== "text" && intersects) {
      start = Math.min(start, offset);
      end = Math.max(end, tokenEnd);
      matched = true;
    }
    offset = tokenEnd;
  }
  return matched ? { value: body.slice(0, start) + body.slice(end), selection: [start, start] } : null;
}

export function replaceReferenceInBody(body: string, raw: string, replacement: string): { value: string; start: number } | null {
  const start = body.indexOf(raw);
  if (start < 0) return null;
  return { value: body.slice(0, start) + replacement + body.slice(start + raw.length), start };
}

// Our trailing-line sentinel, or the placeholder <br> Chrome inserts to keep an emptied last line
// open. A <br> in last position never adds a visible line of its own, so neither maps to source text.
function isSentinel(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return node.dataset.lumenSentinel !== undefined || (node.tagName === "BR" && node.nextSibling === null);
}

export function serializeEditor(editor: HTMLElement): string {
  return [...editor.childNodes].map(serializeNode).join("");
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue ?? "").replace(/\u2060/g, "");
  if (!(node instanceof HTMLElement) || isSentinel(node)) return "";
  if (node.dataset.referenceRaw) return node.dataset.referenceRaw;
  if (node.tagName === "BR") return "\n";
  const content = [...node.childNodes].map(serializeNode).join("");
  return node.tagName === "DIV" || node.tagName === "P" ? content + "\n" : content;
}

function containsRawLensReference(editor: HTMLElement): boolean {
  return [...editor.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && /\[\[(?:lens|url):[^\]]+\]\]/.test(node.nodeValue ?? ""));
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
