import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { errorMessage } from "../lib/fs";
import { parseCard, serializeCard, type CardFrontmatter, type MediaEntry } from "../lib/frontmatter";
import { parseIndex } from "../lib/index";
import { resolveFromProject } from "../lib/paths";
import { siteKey } from "../lib/url";
import { heading, t, type Language } from "../lib/i18n";
import { loadConfig } from "../lib/config";

interface PageSource {
  slug: string;
  category: string;
  source: string;
  summary: string;
  captured?: string;
  directory: string;
  media?: MediaEntry[];
}

async function json(path: string): Promise<unknown> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

function hostMatches(source: string, host: string): boolean {
  try { return new URL(source).hostname.replace(/^www\./, "") === host.replace(/^www\./, ""); } catch { return false; }
}

function mdCell(value: unknown): string {
  return String(value ?? "TODO").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export async function systemCommand(args: string[]): Promise<number> {
  const language: Language = (await loadConfig()).language;
  const host = args[0];
  if (!host || args.length > 1) {
    console.error("Usage: bun run ad system <site-host>");
    return 1;
  }
  try {
    const normalizedHost = host.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const sourceUrl = `https://${normalizedHost}`;
    const slug = siteKey(sourceUrl);
    const libraryRoot = resolveFromProject("library");
    const entries = parseIndex(await readFile(join(libraryRoot, "index.md"), "utf8"));
    const direct = entries.filter((entry) => hostMatches(entry.source, normalizedHost));
    const directSlugs = new Set(direct.map((entry) => entry.slug));
    const matching = entries.filter((entry) => {
      if (directSlugs.has(entry.slug)) return true;
      const parent = entry.tags.find((tag) => tag.startsWith("parent:"))?.slice(7);
      return Boolean(parent && directSlugs.has(parent));
    });
    const sources: PageSource[] = [];
    for (const entry of matching) {
      const directory = join(libraryRoot, entry.category, entry.slug);
      const card = parseCard(await readFile(join(directory, "card.md"), "utf8"));
      const meta = await json(join(directory, "meta.json")) as Record<string, unknown> | null;
      sources.push({
        slug: entry.slug, category: entry.category, source: entry.source, summary: entry.summary,
        captured: typeof card.data.captured === "string" ? card.data.captured : typeof meta?.capturedAt === "string" ? meta.capturedAt.slice(0, 10) : undefined,
        directory,
        media: card.data.media,
      });
    }
    if (!sources.length) throw new Error(`No filed captures found for ${normalizedHost}`);

    const pageSources = sources.filter((source) => hostMatches(source.source, normalizedHost));
    const home = pageSources.find((source) => new URL(source.source).pathname === "/") ?? pageSources[0]!;
    const measuredSteps = await json(join(home.directory, "scroll-steps.json")) as Array<Record<string, unknown>> | null;
    const steps = measuredSteps ?? (home.media ?? []).filter((entry) => entry.kind === "screenshot" || entry.kind === "full-page")
      .map((entry, index) => ({ index, screenshot: entry.caption ?? entry.path, path: entry.path, elementsInView: [], animationsStarted: [] }));
    const interactions = sources.flatMap((source) => [] as Array<Record<string, unknown>>);
    for (const source of sources) {
      const value = await json(join(source.directory, "interactions.json"));
      if (Array.isArray(value)) interactions.push(...value as Array<Record<string, unknown>>);
    }
    const relationCandidates: Array<{ from: string; to: string; type: string; evidence: string }> = [];
    for (const source of sources) {
      const hints = await json(join(source.directory, "relations-hints.json")) as Record<string, unknown> | null;
      for (const hint of Array.isArray(hints?.colorEchoes) ? hints.colorEchoes as Array<Record<string, unknown>> : []) {
        const palette = hint.palette as Record<string, unknown> | undefined;
        const token = hint.token as Record<string, unknown> | undefined;
        relationCandidates.push({ from: `${source.slug}:${palette?.color ?? "palette"}`, to: `${source.slug}:${token?.color ?? "token"}`, type: "echo", evidence: `Candidate delta E ${hint.deltaE}` });
      }
      for (const hint of Array.isArray(hints?.sharedMotionTokens) ? hints.sharedMotionTokens as Array<Record<string, unknown>> : []) {
        const components = Array.isArray(hint.components) ? hint.components.map(String) : [];
        if (components.length >= 2) relationCandidates.push({ from: components[0]!, to: components.slice(1, 4).join(", "), type: "sync", evidence: `${hint.duration} / ${hint.easing}; ${components.length} components` });
      }
    }

    const systemDir = join(libraryRoot, "systems", slug);
    await mkdir(systemDir, { recursive: true });
    const sourceRows = pageSources.map((source) => `- [${source.slug}](../../${source.category}/${source.slug}/card.md) - ${source.source} (${source.captured ?? "unknown date"})`).join("\n");
    const candidateHints = relationCandidates.slice(0, 30).map((hint) => `- ${mdCell(hint.from)} -> ${mdCell(hint.to)} (${hint.type}; ${mdCell(hint.evidence)})`).join("\n");
    const relationshipRows = candidateHints ? `\n<details>\n<summary>Candidate hints (unverified)</summary>\n\n${candidateHints}\n\n</details>\n` : "";
    const storyboardRows = (steps ?? []).map((step, index) => {
      const screenshot = typeof step.screenshot === "string" ? step.screenshot : `${String(index).padStart(4, "0")}.png`;
      const sourcePath = typeof step.path === "string" ? step.path : join("raw", "scroll-steps", screenshot);
      const path = relative(systemDir, join(home.directory, sourcePath)).replace(/\\/g, "/");
      const elements = Array.isArray(step.elementsInView) ? step.elementsInView as Array<Record<string, unknown>> : [];
      const focal = elements.find((element) => typeof element.text === "string" && element.text)?.text ?? "TODO";
      const motions = Array.isArray(step.animationsStarted) ? step.animationsStarted.length : 0;
      return `| ${index} | [${screenshot}](${path}) | ${mdCell(String(focal).slice(0, 80))} | ${motions} animation(s) started | TODO | TODO |`;
    }).join("\n") || "| 0 | TODO | TODO | TODO | TODO | TODO |";
    const interactionRows = interactions.slice(0, 30).map((entry) => `| ${mdCell(entry.text || entry.selector)} | ${mdCell(JSON.stringify(entry.change ?? {}))} | ${Array.isArray(entry.animationsStarted) ? entry.animationsStarted.length : 0} started | Candidate; verify |`).join("\n");
    const elementRows = sources.map((source) => `- [${source.slug}](../../${source.category}/${source.slug}/card.md): ${source.summary}`).join("\n");
    const h = (key: Parameters<typeof heading>[1]) => heading(language, key);
    const body = `# ${slug} system\n\n## ${h("summary")}\n\nTODO: one-line system summary\n\n## Sources\n\n${sourceRows}\n\n## ${h("transferableRules")}\n\n| Rule | Evidence | Strength (strong/weak) |\n| --- | --- | --- |\n| TODO | TODO | TODO |\n\n## ${h("relationships")}\n\n| From | To | Type | Evidence |\n| --- | --- | --- | --- |\n${relationshipRows}\n\n## ${h("scrollNarrative")}\n\n| Step | Screenshot | Focal element | Motion state | Information beat | Pacing |\n| --- | --- | --- | --- | --- | --- |\n${storyboardRows}\n${interactionRows ? `\n## ${h("interactions")}\n\n| Element | Feedback | Motion | Notes |\n| --- | --- | --- | --- |\n${interactionRows}\n` : ""}\n## ${h("whatNotToTake")}\n\nTODO\n\n## ${h("elementItems")}\n\n${elementRows}\n`;
    const media: MediaEntry[] = (steps ?? []).slice(0, 20).flatMap((step, index) => {
      const screenshot = typeof step.screenshot === "string" ? step.screenshot : `${String(index).padStart(4, "0")}.png`;
      const sourcePath = typeof step.path === "string" ? step.path : join("raw", "scroll-steps", screenshot);
      return [{ path: relative(systemDir, join(home.directory, sourcePath)).replace(/\\/g, "/"), kind: "scroll-step", caption: `Step ${index}` }];
    });
    const data: CardFrontmatter = { id: slug, kind: "system", lang: language, title: `${slug} system`, source: sourceUrl, captured: new Date().toISOString().slice(0, 10), ...(media.length ? { media } : {}), related: sources.map((source) => source.slug) };
    await writeFile(join(systemDir, "card.md"), serializeCard(data, body), "utf8");
    console.log(`Generated system card -> library/systems/${slug}/card.md`);
    return 0;
  } catch (error) {
    console.error(`System card generation failed: ${errorMessage(error)}`);
    return 1;
  }
}


