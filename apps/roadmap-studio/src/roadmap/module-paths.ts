import { RoadmapError } from "./model.ts";

// Canonical project-relative paths only. Adapters normalize platform paths first.
export function validateModulePath(value: unknown, glob = false): asserts value is string {
  if (typeof value !== "string" || !value || value.length > 2048 ||
      /[\\\x00-\x1f\x7f:?\[\]{}]/.test(value) || value.startsWith("/") ||
      value.split("/").some(segment => !segment || segment === "." || segment === ".." ||
        segment.trim() !== segment || (!glob && segment.includes("*")) ||
        (segment.includes("**") && segment !== "**"))) {
    throw new RoadmapError(`invalid ${glob ? "module glob" : "changed path"}: ${String(value)}`);
  }
}

export function matchesModulePath(path: string, pattern: string): boolean {
  // Segment DP avoids regex backtracking and supports ** matching zero directories.
  const parts = path.split("/"), patterns = pattern.split("/");
  let reachable = new Set([0]);
  for (const segment of patterns) {
    const next = new Set<number>();
    if (segment === "**") {
      if (reachable.size) for (let end = Math.min(...reachable); end <= parts.length; end++) next.add(end);
    } else {
      for (const index of reachable) if (index < parts.length && matchesSegment(parts[index]!, segment)) next.add(index + 1);
    }
    reachable = next;
  }
  return reachable.has(parts.length);
}
function matchesSegment(value: string, pattern: string): boolean {
  let previous = Array.from({length: value.length + 1}, (_, i) => i === 0);
  for (let index = 0; index < pattern.length; index++) {
    const character = pattern[index]!;
    const next = Array<boolean>(value.length + 1).fill(false);
    next[0] = character === "*" && previous[0]!;
    for (let i = 1; i <= value.length; i++) {
      next[i] = character === "*" ? previous[i]! || next[i-1]! : previous[i-1]! && character === value[i-1];
    }
    previous = next;
  }
  return previous[value.length]!;
}