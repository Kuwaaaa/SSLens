import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const template = await readFile(resolve(root, "scripts/icon-assets/lumen-icon-template.svg"), "utf8");
const variants = {
  default: { primary: "#161616", accent: "#cf6b3c", paper: "#fbfcfc" },
  linusbio: { primary: "#317ea6", accent: "#cf6b3c", paper: "#fbfcfc" },
};
const sizes = [16, 32, 48, 128];
const outDir = resolve(root, "apps/extension/public/icons");

function svgFor(variant) {
  return template
    .replaceAll("__PRIMARY__", variant.primary)
    .replaceAll("__ACCENT__", variant.accent)
    .replaceAll("__PAPER__", variant.paper);
}

function pngFromSvg(svg, size) {
  const escaped = Buffer.from(svg, "utf8").toString("base64");
  return `data:image/svg+xml;base64,${escaped}`;
}

await mkdir(outDir, { recursive: true });
for (const [name, colors] of Object.entries(variants)) {
  const svg = svgFor(colors);
  await writeFile(resolve(outDir, `icon-${name}.svg`), svg);
  for (const size of sizes) {
    const file = name === "default" ? `icon-${size}.png` : `icon-${name}-${size}.png`;
    const target = resolve(outDir, file);
    const html = `<!doctype html><style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent}img{display:block;width:${size}px;height:${size}px}</style><img src="${pngFromSvg(svg, size)}">`;
    const htmlPath = resolve(root, "tmp-icon-render.html");
    await writeFile(htmlPath, html);
    const edge = process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
    const proc = Bun.spawn([edge, "--headless", "--disable-gpu", "--hide-scrollbars", `--window-size=${size},${size}`, `--screenshot=${target}`, `file:///${htmlPath.replaceAll("\\", "/")}`], { stdout: "ignore", stderr: "pipe" });
    const exit = await proc.exited;
    if (exit !== 0) throw new Error(`Edge failed for ${target}: ${exit}`);
  }
}
console.log("Generated default and LinusBio icon assets.");
