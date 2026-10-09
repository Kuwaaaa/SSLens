export interface LibraryIndexEntry {
  slug: string;
  category: string;
  tags: string[];
  source: string;
  summary: string;
}

const HEADER = "# Art Director Library\n\n| Slug | Category | Tags | Source | Summary |\n| --- | --- | --- | --- | --- |\n";

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function row(entry: LibraryIndexEntry): string {
  return `| ${escapeCell(entry.slug)} | ${escapeCell(entry.category)} | ${escapeCell(entry.tags.join(", "))} | ${escapeCell(entry.source)} | ${escapeCell(entry.summary)} |`;
}

export function upsertIndex(markdown: string, entry: LibraryIndexEntry): string {
  const lines = markdown.trimEnd().split(/\r?\n/);
  const existingIndex = lines.findIndex((line) => line.startsWith(`| ${entry.slug} |`));
  if (existingIndex >= 0) lines[existingIndex] = row(entry);
  else {
    if (!lines.some((line) => line.startsWith("| Slug |"))) return `${HEADER}${row(entry)}\n`;
    lines.push(row(entry));
  }
  return `${lines.join("\n")}\n`;
}

export function parseIndex(markdown: string): LibraryIndexEntry[] {
  return markdown.split(/\r?\n/).flatMap((line) => {
    if (!line.startsWith("|") || line.startsWith("| ---") || line.startsWith("| Slug")) return [];
    const cells = line.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
    if (cells.length < 5) return [];
    return [{
      slug: cells[0]!, category: cells[1]!,
      tags: cells[2]!.split(",").map((tag) => tag.trim()).filter(Boolean),
      source: cells[3]!, summary: cells.slice(4).join("|").trim(),
    }];
  });
}

export function renderIndex(entries: LibraryIndexEntry[]): string {
  return `${HEADER}${entries.map(row).join("\n")}${entries.length ? "\n" : ""}`;
}
