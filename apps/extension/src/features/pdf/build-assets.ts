import { cpSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

/** Serve/copy only local PDF.js support data; no CDN or remote worker code. */
export function pdfAssets(): Plugin {
  let root = "", outDir = "";
  return {
    name: "lumen-pdf-assets",
    configResolved(config) { root = config.root; outDir = resolve(root, config.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        const match = /^\/pdf-assets\/(cmaps|standard_fonts|wasm|iccs)\/([a-zA-Z0-9_.-]+)$/.exec(pathname);
        if (!match || match[2] === "." || match[2] === "..") return next();
        const path = resolve(root, "node_modules/pdfjs-dist", match[1], match[2]);
        if (!existsSync(path)) { res.statusCode = 404; return res.end(); }
        res.setHeader("Content-Type", path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream");
        res.end(readFileSync(path));
      });
    },
    writeBundle() {
      for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
        cpSync(resolve(root, "node_modules/pdfjs-dist", folder), resolve(outDir, "pdf-assets", folder), { recursive: true });
      }
    },
  };
}
