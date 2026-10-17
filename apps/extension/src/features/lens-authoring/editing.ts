const LENS_REF_RE = /\[\[(lens|url):([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export interface EditorToken {
  kind: "text" | "lens" | "url";
  value: string;
  raw: string;
  label?: string;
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

export function insertMarkdown(value: string, selection: [number, number], before: string, after: string, placeholder: string): { value: string; selection: [number, number] } {
  const content = value.slice(selection[0], selection[1]) || placeholder;
  return { value: value.slice(0, selection[0]) + before + content + after + value.slice(selection[1]),
    selection: [selection[0] + before.length, selection[0] + before.length + content.length] };
}
export function insertReference(value: string, selection: [number, number], lensId: string): { value: string; selection: [number, number] } {
  let start = selection[0];
  const openRef = value.slice(0, start).match(/\[\[[^\]\n]*$/);
  if (openRef) start -= openRef[0].length;
  const prefix = value.slice(0, start), suffix = value.slice(selection[1]);
  const spacerBefore = prefix.length > 0 && !/\s$/.test(prefix) ? " " : "";
  const spacerAfter = suffix.length > 0 && !/^\s/.test(suffix) ? " " : "";
  const inserted = `${spacerBefore}[[lens:${lensId}]]${spacerAfter}`;
  return { value: prefix + inserted + suffix, selection: [start + inserted.length, start + inserted.length] };
}
