import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { cardDataFromDirectory } from "../lib/card-data";
import { errorMessage, writeJson } from "../lib/fs";
import { parseCard, serializeCard } from "../lib/frontmatter";
import { parseIndex, renderIndex, type LibraryIndexEntry } from "../lib/index";
import { resolveFromProject } from "../lib/paths";
import { buildRelationHints } from "../lib/relation-hints";
import { globalSlug, siteKey } from "../lib/url";

async function findCards(root: string): Promise<string[]> {
  const info = await stat(root).catch(() => null);
  if (!info) return [];
  if (info.isFile()) return basename(root) === "card.md" ? [root] : [];
  const output: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) output.push(...await findCards(path));
    else if (entry.name === "card.md") output.push(path);
  }
  return output;
}

async function readJson(path: string): Promise<unknown> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

function rewriteReferences(body: string, mapping: Map<string, string>): string {
  return body.replace(/^(- Related items:\s*)(.+)$/gm, (_, prefix: string, values: string) => {
    const replaced = values.split(",").map((value) => {
      const trimmed = value.trim();
      return mapping.get(trimmed) ?? trimmed;
    });
    return `${prefix}${replaced.join(", ")}`;
  });
}

export async function migrateCards(rootArg?: string): Promise<{ cards: number; renamed: number }> {
  const libraryRoot = resolveFromProject("library");
  const root = rootArg ? resolve(process.cwd(), rootArg) : libraryRoot;
  const indexPath = join(libraryRoot, "index.md");
  const indexMarkdown = await readFile(indexPath, "utf8").catch(() => "");
  let entries = parseIndex(indexMarkdown);
  const mapping = new Map<string, string>();
  const parentSites = new Map<string, string>();
  for (const entry of entries) {
    try {
      const key = siteKey(entry.source);
      const next = globalSlug(entry.source, entry.slug);
      const unprefixed = entry.slug.replace(new RegExp(`^${key}-`), "");
      mapping.set(entry.slug, next);
      mapping.set(unprefixed, next);
      parentSites.set(entry.slug, key);
      parentSites.set(unprefixed, key);
    } catch { /* Non-URL sources are resolved through their parent below. */ }
  }
  for (const entry of entries) {
    if (mapping.has(entry.slug)) continue;
    const parent = entry.tags.find((tag) => tag.startsWith("parent:"))?.slice(7);
    const key = parent ? parentSites.get(parent) : undefined;
    if (key) mapping.set(entry.slug, entry.slug.startsWith(`${key}-`) ? entry.slug : `${key}-${entry.slug}`);
  }

  let renamed = 0;
  if (root === libraryRoot) {
    for (const entry of entries) {
      const nextSlug = mapping.get(entry.slug);
      if (!nextSlug || nextSlug === entry.slug) continue;
      const from = join(libraryRoot, entry.category, entry.slug);
      const to = join(libraryRoot, entry.category, nextSlug);
      if (await stat(from).catch(() => null) && !await stat(to).catch(() => null)) {
        await rename(from, to);
        renamed += 1;
      }
    }
    entries = entries.map((entry) => ({
      ...entry,
      slug: mapping.get(entry.slug) ?? entry.slug,
      tags: entry.tags.map((tag) => tag.startsWith("parent:") ? `parent:${mapping.get(tag.slice(7)) ?? tag.slice(7)}` : tag),
    }));
    await writeFile(indexPath, renderIndex(entries), "utf8");
  }

  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  const cards = await findCards(root);
  for (const cardPath of cards) {
    const markdown = await readFile(cardPath, "utf8");
    const parsed = parseCard(markdown);
    const relativePath = relative(libraryRoot, cardPath).replace(/\\/g, "/");
    const parts = relativePath.split("/");
    const system = parts[0] === "systems";
    const category = system ? "systems" : parts[0];
    const itemSlug = parts[1] ?? basename(dirname(cardPath));
    const variantIndex = parts.indexOf("variants");
    const variant = variantIndex >= 0 ? parts[variantIndex + 1] : null;
    const entry = bySlug.get(itemSlug);
    const tags = entry?.tags.filter((tag) => !tag.startsWith("medium:") && !tag.startsWith("parent:"));
    const mediumTag = entry?.tags.find((tag) => tag.startsWith("medium:"))?.slice(7);
    const oldParent = entry?.tags.find((tag) => tag.startsWith("parent:"))?.slice(7);
    const parent = variant ? itemSlug : oldParent ? (mapping.get(oldParent) ?? oldParent) : parsed.data.parent;
    const body = rewriteReferences(parsed.body, mapping);
    const id = variant ? `${itemSlug}-${variant}` : itemSlug;
    const data = await cardDataFromDirectory(dirname(cardPath), body, {
      ...parsed.data,
      id,
      kind: system ? "system" : "element",
      ...(system ? {} : { category }),
      ...(tags?.length ? { tags } : {}),
      ...(mediumTag && ["page", "video", "image", "gallery"].includes(mediumTag) ? { medium: mediumTag as "page" | "video" | "image" | "gallery" } : {}),
      ...(parent ? { parent } : {}),
      related: Array.isArray(parsed.data.related) ? parsed.data.related.map((value) => mapping.get(value) ?? value) : undefined,
    });
    if (variant) {
      for (const extension of ["mp4", "webm"]) {
        const sibling = join(dirname(dirname(cardPath)), `${variant}.${extension}`);
        if (await stat(sibling).catch(() => null)) {
          data.media = [{ path: `../${variant}.${extension}`, kind: "video", caption: `${variant} video` }, ...(data.media ?? [])];
          break;
        }
      }
    }
    await writeFile(cardPath, serializeCard(data, body), "utf8");
    if (!variant && !system) {
      const directory = dirname(cardPath);
      const tokens = await readJson(join(directory, "tokens.json"));
      const palettes = await readJson(join(directory, "raw", "screens", "palette.json"));
      const animations = await readJson(join(directory, "animations.json"));
      const assets = await readJson(join(directory, "assets.json")) as Parameters<typeof buildRelationHints>[4] | null;
      if (tokens || palettes || animations || assets) {
        await writeJson(join(directory, "relations-hints.json"), await buildRelationHints(directory, tokens, palettes, animations, assets ?? {}));
      }
    }
  }
  return { cards: cards.length, renamed };
}

export async function cardsCommand(args: string[]): Promise<number> {
  if (args[0] !== "migrate" || args.length > 2) {
    console.error("Usage: bun run ad cards migrate [path]");
    return 1;
  }
  try {
    const result = await migrateCards(args[1]);
    console.log(`Migrated ${result.cards} card(s); renamed ${result.renamed} item folder(s).`);
    return 0;
  } catch (error) {
    console.error(`Card migration failed: ${errorMessage(error)}`);
    return 1;
  }
}
