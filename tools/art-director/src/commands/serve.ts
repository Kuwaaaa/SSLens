import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { marked } from "marked";
import { loadConfig } from "../lib/config";
import { errorMessage } from "../lib/fs";
import { resolveFromProject } from "../lib/paths";
import { isFile, libraryRoot, readLibrary } from "../serve/library";
import { itemPage } from "../serve/templates/item";
import { overviewPage } from "../serve/templates/overview";
import { escapeHtml, layout } from "../serve/templates/shared";
import { systemPage } from "../serve/templates/system";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

function response(body: BodyInit, type = "text/html; charset=utf-8", status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": type, ...headers } });
}

async function mediaResponse(request: Request, encodedPath: string): Promise<Response> {
  let decoded: string;
  try { decoded = decodeURIComponent(encodedPath); } catch { return response("Bad path", "text/plain", 400); }
  const path = resolve(libraryRoot, decoded.replace(/\//g, sep));
  if (!path.startsWith(libraryRoot + sep) || !await isFile(path)) return response("Not found", "text/plain", 404);
  const file = Bun.file(path);
  const size = file.size;
  const type = TYPES[extname(path).toLowerCase()] ?? file.type ?? "application/octet-stream";
  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (!range) return response(file, type, 200, { "accept-ranges": "bytes", "content-length": String(size) });
  const start = range[1] ? Number(range[1]) : 0;
  const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start >= size) return response("Invalid range", "text/plain", 416, { "content-range": `bytes */${size}` });
  return response(file.slice(start, end + 1), type, 206, { "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) });
}

export async function serveCommand(args: string[]): Promise<number> {
  const config = await loadConfig();
  let port = config.serve.port;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--port" && args[index + 1]) port = Number(args[++index]);
    else { console.error(`Unknown or incomplete option: ${args[index]}`); return 1; }
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535) { console.error("--port must be between 1 and 65535"); return 1; }
  try {
    const server = Bun.serve({
      port,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === "/assets/style.css") return response(Bun.file(resolveFromProject("src/serve/static/style.css")), "text/css; charset=utf-8");
        if (url.pathname === "/assets/app.js") return response(Bun.file(resolveFromProject("src/serve/static/app.js")), "text/javascript; charset=utf-8");
        if (url.pathname.startsWith("/media/")) return await mediaResponse(request, url.pathname.slice(7));
        const state = await readLibrary();
        if (url.pathname === "/") return response(overviewPage(state));
        const itemMatch = url.pathname.match(/^\/item\/([^/]+)\/([^/]+)$/);
        if (itemMatch) {
          const category = decodeURIComponent(itemMatch[1]!);
          const slug = decodeURIComponent(itemMatch[2]!);
          const item = state.items.find((candidate) => candidate.data.category === category && candidate.data.id === slug);
          return item ? response(itemPage(item, state)) : response(layout("<main class=item-page><h1>Item not found</h1></main>"), "text/html; charset=utf-8", 404);
        }
        const systemMatch = url.pathname.match(/^\/system\/([^/]+)$/);
        if (systemMatch) {
          const slug = decodeURIComponent(systemMatch[1]!);
          const system = state.systems.find((candidate) => candidate.libraryPath.split("/").at(-1) === slug);
          return system ? response(systemPage(system, state)) : response("System not found", "text/plain", 404);
        }
        const reviewMatch = url.pathname.match(/^\/reviews\/([^/]+)$/);
        if (reviewMatch) {
          const file = decodeURIComponent(reviewMatch[1]!);
          if (file.includes("/") || file.includes("\\") || !file.endsWith(".md")) return response("Bad path", "text/plain", 400);
          const path = join(libraryRoot, "_reviews", file);
          if (!await isFile(path)) return response("Review not found", "text/plain", 404);
          const markdown = await readFile(path, "utf8");
          return response(layout(`<main class="item-page"><article class="markdown-body">${marked.parse(markdown)}</article></main>`, { title: file, breadcrumb: `<a href="/">library</a><span>/</span><span>reviews</span><span>/</span><span>${escapeHtml(file)}</span>` }));
        }
        return response("Not found", "text/plain", 404);
      },
    });
    console.log(`art-director library: http://localhost:${server.port}`);
    await new Promise<void>((resolvePromise) => {
      const stop = () => { server.stop(); resolvePromise(); };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    });
    return 0;
  } catch (error) {
    console.error(`Server failed: ${errorMessage(error)}`);
    return 1;
  }
}
