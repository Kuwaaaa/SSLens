import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { readCardSummary } from "../lib/card";
import { parseCard, type CardFrontmatter } from "../lib/frontmatter";
import { parseIndex } from "../lib/index";
import { resolveFromProject } from "../lib/paths";

export interface LibraryCard {
  data: CardFrontmatter;
  body: string;
  summary: string;
  directory: string;
  libraryPath: string;
  variants: LibraryCard[];
  reviewStatus: "pending" | "approved" | "revise" | "rejected";
}

export interface LibraryState {
  items: LibraryCard[];
  systems: LibraryCard[];
  reviews: string[];
}

export const libraryRoot = resolveFromProject("library");

async function loadCard(path: string): Promise<LibraryCard | null> {
  try {
    const markdown = await readFile(path, "utf8");
    const parsed = parseCard(markdown);
    if (!parsed.data.id || !parsed.data.kind || !parsed.data.title) return null;
    const directory = join(path, "..");
    const variantsRoot = join(directory, "variants");
    const variants: LibraryCard[] = [];
    for (const entry of await readdir(variantsRoot, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory()) continue;
      const variant = await loadCard(join(variantsRoot, entry.name, "card.md"));
      if (variant) variants.push(variant);
    }
    return {
      data: parsed.data as CardFrontmatter,
      body: parsed.body,
      summary: readCardSummary(parsed.body),
      directory,
      libraryPath: relative(libraryRoot, directory).replace(/\\/g, "/"),
      variants,
      reviewStatus: reviewStatus(parsed.body),
    };
  } catch { return null; }
}

function reviewStatus(body: string): LibraryCard["reviewStatus"] {
  const match = body.match(/^- (?:Decision|决定):\s*(approve|revise|reject)/mi);
  return match?.[1] === "approve" ? "approved" : match?.[1] === "revise" ? "revise" : match?.[1] === "reject" ? "rejected" : "pending";
}

export async function readLibrary(): Promise<LibraryState> {
  const entries = parseIndex(await readFile(join(libraryRoot, "index.md"), "utf8").catch(() => ""));
  const items = (await Promise.all(entries.map((entry) => loadCard(join(libraryRoot, entry.category, entry.slug, "card.md")))))
    .filter((item): item is LibraryCard => Boolean(item));
  const systems: LibraryCard[] = [];
  for (const entry of await readdir(join(libraryRoot, "systems"), { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    const system = await loadCard(join(libraryRoot, "systems", entry.name, "card.md"));
    if (system) systems.push(system);
  }
  const reviews = (await readdir(join(libraryRoot, "_reviews"), { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => entry.name);
  return { items, systems, reviews };
}

export async function isFile(path: string): Promise<boolean> {
  return Boolean((await stat(path).catch(() => null))?.isFile());
}

