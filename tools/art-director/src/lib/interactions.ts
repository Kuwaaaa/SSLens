export interface DomEntry { selector: string; text: string }

export function summarizeDomChange(before: DomEntry[], after: DomEntry[]): { appeared: DomEntry[]; disappeared: DomEntry[] } {
  const key = (entry: DomEntry) => `${entry.selector}\u0000${entry.text}`;
  const beforeKeys = new Set(before.map(key));
  const afterKeys = new Set(after.map(key));
  return {
    appeared: after.filter((entry) => !beforeKeys.has(key(entry))).slice(0, 20),
    disappeared: before.filter((entry) => !afterKeys.has(key(entry))).slice(0, 20),
  };
}
