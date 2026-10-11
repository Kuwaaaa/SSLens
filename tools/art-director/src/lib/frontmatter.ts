import { parse, stringify } from "yaml";

export interface PaletteEntry { hex: string; coverage?: number; role?: string }
export interface TypeEntry { family: string; stack?: string; weight?: number | string; size?: number | string; count?: number }
export interface MotionEntry { name: string; duration: number | string; easing: string; count?: number; examples?: string[]; selectors?: string[]; trigger?: string }
export interface MediaEntry { path: string; kind: string; caption?: string }

export interface CardFrontmatter {
  id: string;
  kind: "element" | "system";
  title: string;
  lang?: "zh-CN" | "en";
  category?: string;
  tags?: string[];
  medium?: "page" | "video" | "image" | "gallery";
  source?: string;
  captured?: string;
  parent?: string;
  palette?: PaletteEntry[];
  type?: TypeEntry[];
  fonts?: string[];
  motion?: MotionEntry[];
  media?: MediaEntry[];
  related?: string[];
  [key: string]: unknown;
}

export interface ParsedCard {
  data: Partial<CardFrontmatter>;
  body: string;
  hasFrontmatter: boolean;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function parseCard(markdown: string): ParsedCard {
  const match = markdown.match(FRONTMATTER);
  if (!match) return { data: {}, body: markdown, hasFrontmatter: false };
  const value = parse(match[1] ?? "");
  return {
    data: value && typeof value === "object" ? value as Partial<CardFrontmatter> : {},
    body: markdown.slice(match[0].length),
    hasFrontmatter: true,
  };
}

export function serializeCard(data: CardFrontmatter, body: string): string {
  return `---\n${stringify(data, { lineWidth: 0 }).trimEnd()}\n---\n${body}`;
}

export function markdownTitle(body: string): string {
  return body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "Untitled";
}
