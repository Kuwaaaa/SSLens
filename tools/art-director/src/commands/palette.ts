import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { parseCard, serializeCard } from "../lib/frontmatter";
import { paletteFromMeasurements } from "../lib/card";
import { extractPaletteFromImages } from "../lib/palette-extract";
import { resolveFromProject } from "../lib/paths";
import { safeAssetName } from "../lib/media";

async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) out.push(...await walk(path)); else out.push(path);
  }
  return out;
}

export async function paletteCommand(args: string[]): Promise<number> {
  if (args.length > 1) { console.error("Usage: bun run ad palette [path]"); return 1; }
  const root = resolve(process.cwd(), args[0] ?? resolveFromProject("library"));
  const all = await walk(root);
  const dirs = new Set(all.map(dirname));
  let generated = 0;
  let fonts = 0;
  for (const directory of dirs) {
    const files = all.filter((path) => dirname(path) === directory);
    const screenDir = join(directory, "raw", "screens");
    const screenFiles = (await readdir(screenDir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && /\.(png|jpe?g|webp)$/i.test(entry.name)).map((entry) => join(screenDir, entry.name));
    const screenPalette = join(screenDir, "palette.json");
    if (screenFiles.length && !(await stat(screenPalette).catch(() => null))) {
      const colors: Record<string, unknown> = {};
      for (const file of screenFiles) colors[basename(file)] = await extractPaletteFromImages([file], 64);
      await writeFile(screenPalette, JSON.stringify(colors, null, 2) + "\n", "utf8"); generated++;
    }
    const frameFiles = files.filter((path) => /[\\/]frames[\\/].+\.(png|jpe?g|webp)$/i.test(path));
    const itemPalette = join(directory, "palette.json");
    if (frameFiles.length && !(await stat(itemPalette).catch(() => null))) {
      await writeFile(itemPalette, JSON.stringify({ colors: await extractPaletteFromImages(frameFiles, 64) }, null, 2) + "\n", "utf8"); generated++;
    }
  }
  for (const cardPath of all.filter((path) => path.endsWith("card.md"))) {
    const parsed = parseCard(await readFile(cardPath, "utf8"));
    if (!parsed.hasFrontmatter) continue;
    const directory = dirname(cardPath);
    const paletteFiles = (await walk(directory)).filter((path) => basename(path) === "palette.json");
    const values = await Promise.all(paletteFiles.map(async (path) => {
      const parsed = JSON.parse(await readFile(path, "utf8"));
      if (path.endsWith("raw\\screens\\palette.json") || path.endsWith("raw/screens/palette.json")) {
        const viewport = Object.fromEntries(Object.entries(parsed ?? {}).filter(([key]) => /-viewport\./i.test(key)));
        return Object.keys(viewport).length ? viewport : parsed;
      }
      return parsed;
    }));
    const palette = paletteFromMeasurements(values);
    if (palette.length) await writeFile(cardPath, serializeCard({ ...parsed.data, palette } as any, parsed.body), "utf8");

    const assetsPath = join(directory, "assets.json");
    const assets = JSON.parse(await readFile(assetsPath, "utf8").catch(() => "null")) as Record<string, unknown> | null;
    const listed = Array.isArray(assets?.fonts) ? assets.fonts.filter((font): font is string => typeof font === "string") : [];
    if (assets && listed.length) {
      const fontDir = join(directory, "raw", "assets", "fonts");
      await mkdir(fontDir, { recursive: true });
      const localFonts: string[] = [];
      for (const font of listed) {
        if (font.startsWith("raw/assets/fonts/")) { localFonts.push(font); continue; }
        try {
          const response = await fetch(font, { signal: AbortSignal.timeout(30_000) });
          if (!response.ok || !response.body) continue;
          const body = Buffer.from(await response.arrayBuffer());
          if (body.byteLength > 5 * 1024 * 1024) continue;
          const file = safeAssetName(font, ".woff2");
          await writeFile(join(fontDir, file), body);
          localFonts.push(`raw/assets/fonts/${file}`);
          fonts += 1;
        } catch { /* Keep the original URL when a backfill cannot download it. */ }
      }
      if (localFonts.length) await writeFile(assetsPath, JSON.stringify({ ...assets, fonts: localFonts }, null, 2) + "\n", "utf8");
    }
  }
  console.log(`Generated ${generated} palette file(s), refreshed cards, and downloaded ${fonts} font file(s).`);
  return 0;
}
