import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { readCardSource, readCardSummary } from "../lib/card";
import { parseCard, serializeCard, type CardFrontmatter } from "../lib/frontmatter";
import { errorMessage } from "../lib/fs";
import { upsertIndex } from "../lib/index";
import { resolveFromProject } from "../lib/paths";
import { globalSlug } from "../lib/url";

export async function fileCommand(args: string[]): Promise<number> {
  const inputArg = args[0];
  const category = args[1];
  if (!inputArg || !category) {
    console.error("Usage: bun run ad file <inbox-path> <category> [--tags a,b,c]");
    return 1;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category)) {
    console.error("Category must be kebab-case.");
    return 1;
  }
  let tags: string[] = [];
  for (let index = 2; index < args.length; index += 1) {
    if (args[index] === "--tags" && args[index + 1] !== undefined) {
      tags = args[++index].split(",").map((tag) => tag.trim()).filter(Boolean);
    } else {
      console.error(`Unknown or incomplete option: ${args[index]}`);
      return 1;
    }
  }

  const inboxRoot = resolveFromProject(join("library", "_inbox"));
  const input = resolve(process.cwd(), inputArg);
  const inputRelative = relative(inboxRoot, input);
  if (inputRelative.startsWith("..") || inputRelative === "") {
    console.error(`Inbox path must be inside ${inboxRoot}`);
    return 1;
  }
  const inputSlug = basename(input);
  let slug = inputSlug;
  let card = "";
  try {
    card = await readFile(join(input, "card.md"), "utf8");
    slug = globalSlug(readCardSource(card), inputSlug);
  } catch { /* The main filing error path reports missing cards. */ }
  const destination = resolveFromProject(join("library", category, slug));
  const indexPath = resolveFromProject(join("library", "index.md"));

  try {
    card = card || await readFile(join(input, "card.md"), "utf8");
    const parsed = parseCard(card);
    const data = { ...parsed.data, id: slug, kind: "element", category, tags } as CardFrontmatter;
    card = serializeCard(data, parsed.body);
    await writeFile(join(input, "card.md"), card, "utf8");
    await mkdir(dirname(destination), { recursive: true });
    await rename(input, destination);
    try {
      const currentIndex = await readFile(indexPath, "utf8").catch(() => "");
      const updated = upsertIndex(currentIndex, {
        slug,
        category,
        tags,
        source: readCardSource(card),
        summary: readCardSummary(card),
      });
      await writeFile(indexPath, updated, "utf8");
    } catch (error) {
      await rename(destination, input).catch(() => undefined);
      throw error;
    }
    console.log(`Filed ${slug} -> library/${category}/${slug}`);
    return 0;
  } catch (error) {
    console.error(`Filing failed: ${errorMessage(error)}`);
    return 1;
  }
}
