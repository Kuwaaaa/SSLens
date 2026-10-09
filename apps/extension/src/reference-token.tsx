import type { Lens } from "@lumen/schema";

export interface ReferenceValue {
  kind: "lens" | "url";
  value: string;
  label?: string;
}

export interface ReferenceContext {
  knownLenses?: Lens[];
  currentRoomId?: string;
  unavailableLensIds?: ReadonlySet<string>;
  onLensClick?: (lensId: string, anchor?: HTMLElement) => void;
  onLensPeek?: (lensId: string, anchor: HTMLElement, immediate?: boolean) => void;
  onLensPeekEnd?: (lensId: string) => void;
}

interface ReferenceTokenProps extends ReferenceValue {
  lens?: Partial<Lens>;
  currentRoomId?: string;
  unavailable?: boolean;
  variant?: "inline" | "pill" | "editor" | "picker";
  onActivate?: (anchor?: HTMLElement) => void;
  onPeek?: (anchor: HTMLElement, immediate?: boolean) => void;
  onPeekEnd?: () => void;
}

export function referencePresentation({ kind, value, label, lens, currentRoomId, unavailable }: ReferenceTokenProps) {
  const scope = kind === "lens" && lens?.roomId && currentRoomId && lens.roomId !== currentRoomId
    ? lens.pageTitle?.trim() || referenceDomain(lens.url) : "";
  const display = label || (kind === "url" ? referenceDomain(value) || "Web reference" : lensReferenceDisplayLabel(lens));
  const accessibleName = (kind === "lens" ? "Lens" : "URL") + " reference: " + display + (scope ? ", on " + scope : "") + (unavailable ? ", unavailable" : "");
  return { label: display, scope, accessibleName };
}

export function LensReferenceGlyph() {
  return <svg className="reference-glyph" viewBox="0 0 14 10" aria-hidden="true" focusable="false"><path d="M4 1H1v8h3M10 1h3v8h-3" /></svg>;
}

export function ReferenceToken(props: ReferenceTokenProps) {
  const { kind, value, lens, unavailable = false, variant = "inline", onActivate, onPeek, onPeekEnd } = props;
  const presentation = referencePresentation(props);
  const renderedScope = variant === "editor" && presentation.scope.length > 26
    ? presentation.scope.slice(0, 25).trimEnd() + "…"
    : presentation.scope;
  const labelTail = presentation.scope ? presentation.label.match(/^(.*\s)(\S+)$/s) : null;
  const safeUrl = kind === "url" && isSafeReferenceUrl(value);
  const interactive = !unavailable && (kind === "url" ? safeUrl : !!onActivate);
  const className = "reference-token ref-" + kind + " reference-" + variant + (!lens && kind === "lens" ? " unknown" : "") + (unavailable ? " unavailable" : "");
  const content = <>
    {kind === "lens" ? <LensReferenceGlyph /> : <svg className="reference-glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m6 10 4-4M6.5 4.5 8 3a3.5 3.5 0 0 1 5 5l-1.5 1.5M9.5 11.5 8 13a3.5 3.5 0 0 1-5-5l1.5-1.5" /></svg>}
    {renderedScope ? <>
      {labelTail && <span className="reference-label">{labelTail[1]}</span>}
      <span className="reference-tail"><span className="reference-label">{labelTail?.[2] ?? presentation.label}</span><span className="reference-scope" title={presentation.scope}> · {renderedScope}</span></span>
    </> : <span className="reference-label">{presentation.label}</span>}
  </>;
  if (variant === "editor" || variant === "picker") {
    return <span className={className} aria-label={presentation.accessibleName} aria-disabled={unavailable || undefined}>{content}</span>;
  }
  if (interactive && kind === "url") {
    return <a className={className} href={value} target="_blank" rel="noopener noreferrer" aria-label={presentation.accessibleName} data-reference-value={value} onClick={(event) => event.stopPropagation()}>{content}</a>;
  }
  if (interactive) {
    return <span role="button" tabIndex={0} className={className} aria-label={presentation.accessibleName}
      onMouseEnter={(event) => onPeek?.(event.currentTarget, false)}
      onMouseLeave={() => onPeekEnd?.()}
      onFocus={(event) => onPeek?.(event.currentTarget, true)}
      onBlur={() => onPeekEnd?.()}
      onClick={(event) => { event.stopPropagation(); onActivate?.(event.currentTarget); }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          onActivate?.(event.currentTarget);
        }
      }}>{content}</span>;
  }
  if (unavailable && kind === "lens" && onPeek) {
    return <span tabIndex={0} className={className} aria-label={presentation.accessibleName} aria-disabled="true"
      onMouseEnter={(event) => onPeek(event.currentTarget, false)} onMouseLeave={onPeekEnd}
      onFocus={(event) => onPeek(event.currentTarget, true)} onBlur={onPeekEnd}>{content}</span>;
  }
  return <span className={className} aria-label={presentation.accessibleName} aria-disabled="true">{content}</span>;
}

function referenceDomain(value?: string): string {
  try { return value ? new URL(value).hostname : ""; } catch { return ""; }
}

function isSafeReferenceUrl(value: string): boolean {
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
}

export function lensReferenceDisplayLabel(lens?: Partial<Pick<Lens, "body" | "pageTitle">>): string {
  if (lens?.body?.trim()) return lensReferenceLabel(lens.body);
  return lens?.pageTitle?.trim() ? "Lens on " + lens.pageTitle.trim() : "Referenced Lens";
}

export function lensReferenceLabel(body: string): string {
  const firstContentLine = body
    .replace(/```[\s\S]*?```/g, " ")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (!firstContentLine) return "Untitled Lens";

  const plain = firstContentLine
    .replace(/^(?:#{1,3}|>|[-*]|\d+\.)\s+/, "")
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/g, "$1")
    .replace(/\[\[(?:lens|url):[^\]|]+(?:\|([^\]]+))?\]\]/g, (_match, label: string | undefined) => label ?? "reference")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!plain) return "Untitled Lens";
  const firstSentence = plain.match(/^.*?[.!?。！？](?=\s|$)/)?.[0] ?? plain;
  return truncate(firstSentence, 48);
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max).trimEnd() + "...";
}
