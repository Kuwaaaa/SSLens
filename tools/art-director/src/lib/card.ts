import { serializeCard, type CardFrontmatter, type PaletteEntry, type TypeEntry, type MotionEntry } from "./frontmatter";
import { globalSlug, slugify } from "./url";
import { heading, sectionPattern, t, type Language } from "./i18n";

export interface CardInput {
  title: string;
  source: string;
  capturedAt: string;
  detected?: string[];
  id?: string;
  kind?: "element" | "system";
  category?: string;
  tags?: string[];
  medium?: "page" | "video" | "image" | "gallery";
  parent?: string;
  palette?: PaletteEntry[];
  type?: TypeEntry[];
  motion?: MotionEntry[];
  media?: CardFrontmatter["media"];
  related?: string[];
  language?: Language;
}

export function renderCard(input: CardInput): string {
  const language: Language = input.language ?? (process.env.ART_DIRECTOR_LANG === "en" ? "en" : "zh-CN");
  const detected = input.detected?.length ? input.detected.join(", ") : "none";
  const body = `# ${input.title}\n\n<!-- ${t(language, "agentInstruction")} -->\n\n## ${heading(language, "summary")}\n\n${t(language, "todoSummary")}\n\n## ${heading(language, "agentOpinion")}\n\n- ${t(language, "conclusion")}: TODO (adopt / adopt-with-limits / reference-only / reject)\n- ${t(language, "reason")}: TODO\n- ${t(language, "confidence")}: TODO (high / medium / low)\n- 需要人类决定的问题：\n  - ${t(language, "todo")}\n\n## ${heading(language, "source")}\n\n- ${t(language, "urlOrFile")}: ${input.source}\n- ${t(language, "captured")}: ${input.capturedAt}\n- ${t(language, "detected")}: ${detected}\n\n## ${heading(language, "primaryDimension")}\n\n${t(language, "todo")}\n\n## ${heading(language, "secondaryTags")}\n\n${t(language, "todo")}\n\n## ${heading(language, "whatIsGood")}\n\n${t(language, "todo")}：按“感知效果 → 实现机制 → 证据”书写，并在证据后引用图。\n\n## ${heading(language, "figures")}\n\n${(input.media ?? []).map((entry, index) => `- ${t(language, "figuresLabel")}${index + 1}: ![${entry.caption ?? entry.kind}](${entry.path})`).join("\n") || `- ${t(language, "todo")}`}\n\n## ${heading(language, "whatNotToTake")}\n\n${t(language, "todo")}\n\n## ${heading(language, "measuredData")}\n\n${t(language, "todo")}\n\n## ${heading(language, "antiReferenceNotes")}\n\n${t(language, "todo")}\n\n## ${heading(language, "humanReview")}\n\n- ${t(language, "humanReviewer")}:\n- ${t(language, "reviewDate")}:\n- ${t(language, "decision")}: TODO (approve / revise / reject)\n- ${t(language, "notes")}:\n`;
  let inferredId = input.id ?? slugify(input.title);
  try { inferredId = globalSlug(input.source, inferredId); } catch { /* Local sources keep their slug. */ }
  return serializeCard({
    id: inferredId,
    kind: input.kind ?? "element",
    title: input.title,
    lang: language,
    ...(input.category ? { category: input.category } : {}),
    ...(input.tags?.length ? { tags: input.tags } : {}),
    ...(input.medium ? { medium: input.medium } : {}),
    source: input.source,
    captured: input.capturedAt.slice(0, 10),
    ...(input.parent ? { parent: input.parent } : {}),
    ...(input.palette?.length ? { palette: input.palette } : {}),
    ...(input.type?.length ? { type: input.type } : {}),
    ...(input.motion?.length ? { motion: input.motion } : {}),
    ...(input.media?.length ? { media: input.media } : {}),
    ...(input.related?.length ? { related: input.related } : {}),
  }, body);
}

export function readCardSummary(markdown: string): string {
  const match = markdown.match(new RegExp(`${sectionPattern("summary").source}\\s*\\r?\\n+([^\\r\\n]+)`, "mi"));
  return match?.[1]?.trim() || t("en", "todoSummary");
}

export function readCardSource(markdown: string): string {
  const match = markdown.match(/^- (?:URL or file|URL 或文件):\s*(.+)$/mi);
  return match?.[1]?.trim() || "unknown";
}

export function paletteFromMeasurements(value: unknown): PaletteEntry[] {
  const found: PaletteEntry[] = [];
  const visit = (candidate: unknown): void => {
    if (Array.isArray(candidate)) {
      for (const entry of candidate) {
        if (!entry || typeof entry !== "object") continue;
        const item = entry as Record<string, unknown>;
        const hex = typeof item.hex === "string" ? item.hex : typeof item.color === "string" ? item.color : null;
        if (hex?.match(/^#[0-9a-f]{6}$/i)) found.push({ hex: hex.toLowerCase(), ...(typeof item.coverage === "number" ? { coverage: item.coverage } : {}) });
        else visit(entry);
      }
      return;
    }
    if (candidate && typeof candidate === "object") {
      for (const nested of Object.values(candidate as Record<string, unknown>)) visit(nested);
    }
  };
  visit(value);
  const unique = new Map<string, PaletteEntry>();
  for (const entry of found) if (!unique.has(entry.hex)) unique.set(entry.hex, entry);
  return [...unique.values()].sort((a, b) => (b.coverage ?? 0) - (a.coverage ?? 0)).slice(0, 6);
}

export function typeFromTokens(value: unknown): TypeEntry[] {
  const tokens = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const values = (key: string) => Array.isArray(tokens[key]) ? tokens[key] as Array<{ value?: unknown; count?: unknown }> : [];
  const familyValues = values("fontFamilies");
  const weights = values("fontWeights");
  const sizes = values("fontSizes");
  const largestSize = values("fontSizes").slice().sort((a, b) => parseFloat(String(b.value ?? 0)) - parseFloat(String(a.value ?? 0)))[0];
  const largestIndex = values("fontSizes").reduce((best, entry, index, list) => parseFloat(String(entry.value ?? 0)) > parseFloat(String(list[best]?.value ?? 0)) ? index : best, 0);
  const families = familyValues
    .filter((entry, index) => Number(entry.count ?? 0) >= 3 || index === largestIndex)
    .filter((entry) => {
      const family = String(entry.value ?? "").toLowerCase();
      return !(family.startsWith("helvetica") && Number(sizes[familyValues.indexOf(entry)]?.value?.toString().replace("px", "")) === 13 && String(weights[familyValues.indexOf(entry)]?.value) === "700");
    })
    .slice(0, 6);
  return families.flatMap((entry, index) => typeof entry.value === "string" ? [{
    family: entry.value.split(",")[0]!.trim().replace(/^['"]|['"]$/g, ""),
    ...(entry.value.includes(",") ? { stack: entry.value } : {}),
    ...(weights[index]?.value !== undefined ? { weight: weights[index]!.value as string | number } : {}),
    ...(sizes[index]?.value !== undefined ? { size: sizes[index]!.value as string | number } : {}),
  }] : []);
}

export function motionFromAnimations(value: unknown): MotionEntry[] {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const runtime = Array.isArray(data.runtime) ? data.runtime as Array<Record<string, unknown>> : [];
  const normalizeEasing = (easing: string) => easing.replace(/\s+/g, "").toLowerCase();
  const durationMs = (value: unknown) => { const text = String(value); const n = Number.parseFloat(text); return Number.isFinite(n) ? Math.round(text.includes("s") && !text.includes("ms") ? n * 1000 : n) : 0; };
  const roleName = (selector: string, property: string, entry: Record<string, unknown>) => {
    const tag = selector.match(/(?:^|\s|>)((?:[a-z]+))(?:[.#:\s]|$)/i)?.[1] ?? "element";
    const aria = typeof entry.aria === "string" ? entry.aria : typeof entry.role === "string" ? entry.role : "";
    const prop = property.replace(/([A-Z])/g, "-$1").toLowerCase();
    const inferred = /rotate/i.test(selector) ? "rotate" : /opacity/i.test(selector) ? "fade" : /translate/i.test(selector) ? "translate" : /scale/i.test(selector) ? "scale" : /blur/i.test(selector) ? "fade" : /button|transition-all/i.test(selector) ? "opacity" : prop || "motion";
    const subject = /rotate/i.test(selector) ? "icon" : /opacity|backdrop/i.test(selector) ? "menu" : /button|transition-all/i.test(selector) ? "nav" : aria || tag;
    return `${subject} ${inferred}`.trim();
  };
  const shortSelector = (selector: string) => selector.split(/\s+|>/).map((part) => part.trim()).filter(Boolean).slice(-2).join(" > ");
  const groups = new Map<string, MotionEntry & { _selectors?: string[] }>();
  for (const entry of runtime) {
    if (typeof entry.easing !== "string") continue;
    const duration = durationMs(entry.duration);
    const easing = normalizeEasing(entry.easing);
    const key = duration + "|" + easing;
    const occurrences = Number(entry.occurrences ?? 1);
    const selector = typeof entry.selector === "string" ? entry.selector : "element";
    const properties = Array.isArray(entry.properties) ? entry.properties.map(String) : [];
    const examples = [shortSelector(selector)].filter(Boolean);
    const name = roleName(selector, properties[0] ?? "", entry);
    const existing = groups.get(key);
    if (existing) {
      existing.count = (existing.count ?? 0) + occurrences;
      for (const example of examples) if (!existing.examples?.includes(example) && (existing.examples?.length ?? 0) < 3) existing.examples!.push(example);
    } else groups.set(key, { name, duration, easing, count: occurrences, examples, ...(typeof entry.trigger === "string" ? { trigger: entry.trigger } : {}) });
  }
  return [...groups.values()].sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 6).map(({ _selectors: _ignored, ...entry }) => entry);
}










