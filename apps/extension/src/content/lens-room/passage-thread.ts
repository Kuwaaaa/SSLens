import type { Lens } from "@lumen/schema";

export interface SharedPassage {
  quote: string;
  range: Range | null;
}

export function passageEntries(lenses: Lens[], clusterCount: number): Lens[] {
  return lenses.slice(0, Math.max(1, clusterCount));
}

export function toggleExpandedEntry(current: string | null, selected: string): string | null {
  return current === selected ? null : selected;
}

export function sharedPassage(lenses: Lens[], getRange: (id: string) => Range | null): SharedPassage {
  const ranges = lenses.map((lens) => getRange(lens.id)).filter((range): range is Range => !!range);
  // Prefer an exact range shared by a strict majority; otherwise use the common intersection,
  // or the union if no common range exists. If no ranges resolve, use the modal stored quote.
  for (const candidate of ranges) {
    if (ranges.filter((range) => sameRange(candidate, range)).length > lenses.length / 2) {
      return { quote: candidate.toString(), range: candidate };
    }
  }
  if (ranges.length) {
    const earliest = ranges.reduce((current, range) => range.compareBoundaryPoints(0, current) < 0 ? range : current);
    const latest = ranges.reduce((current, range) => range.compareBoundaryPoints(2, current) > 0 ? range : current);
    const latestStart = ranges.reduce((current, range) => range.compareBoundaryPoints(0, current) > 0 ? range : current);
    const earliestEnd = ranges.reduce((current, range) => range.compareBoundaryPoints(2, current) < 0 ? range : current);
    const intersection = latestStart.cloneRange();
    const boundary = earliestEnd.cloneRange();
    intersection.collapse(true);
    boundary.collapse(false);
    const hasIntersection = intersection.compareBoundaryPoints(0, boundary) < 0;
    const combined = (hasIntersection ? latestStart : earliest).cloneRange();
    const end = hasIntersection ? earliestEnd : latest;
    combined.setEnd(end.endContainer, end.endOffset);
    return { quote: combined.toString(), range: combined };
  }
  const quotes = lenses.map((lens) => lens.anchor?.quote?.exact ?? "");
  const quote = [...quotes].sort((left, right) => quotes.filter((item) => item === right).length - quotes.filter((item) => item === left).length)[0] ?? "";
  return { quote, range: null };
}

export function differsFromShared(lens: Lens, shared: SharedPassage, range: Range | null): boolean {
  if (shared.range && range) return !sameRange(shared.range, range);
  return normalizeQuote(lens.anchor?.quote?.exact ?? "") !== normalizeQuote(shared.quote);
}

function sameRange(left: Range, right: Range): boolean {
  return left.compareBoundaryPoints(0, right) === 0 && left.compareBoundaryPoints(2, right) === 0;
}

function normalizeQuote(quote: string): string {
  return quote.replace(/\s+/g, " ").trim();
}

export function relativeLensTime(createdAt: number, now = Date.now()): string {
  if (!Number.isFinite(createdAt) || !Number.isFinite(now)) return "just now";
  const minutes = Math.max(0, Math.floor((now - createdAt) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + "m ago";
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? hours + "h ago" : Math.floor(hours / 24) + "d ago";
}
