import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileCommand } from "./commands/file";
import { galleryCommand } from "./commands/gallery";
import { projectRoot } from "./lib/paths";
import { videoCommand } from "./commands/video";
import { cardsCommand } from "./commands/cards";
import { systemCommand } from "./commands/system";
import { serveCommand } from "./commands/serve";
import { loadConfig } from "./lib/config";
import { paletteCommand } from "./commands/palette";

const HELP = `art-director

Usage: bun run ad <command> [arguments]

Commands:
  doctor                              Check runtime dependencies
  login <url>                         Open a persistent headed browser
  capture <url> [options]             Capture a page or same-origin crawl
  video <url-or-file>                 Extract video reference frames
  palette [path]                      Extract missing screenshot/frame palettes
  gallery <url> [--cookies <file>]    Download a supported gallery
  file <path> <category> [--tags ...] File an inbox reference
  cards migrate [path]                Add structured data and global IDs
  system <site-host>                  Generate a system card skeleton
  serve [--port N]                    Browse the local reference library
  --lang <zh-CN|en>                  Select generated card and UI language
`;

const rawArgs = process.argv.slice(2);
const languageIndex = rawArgs.indexOf("--lang");
if (languageIndex >= 0) {
  const language = rawArgs[languageIndex + 1];
  if (language !== "zh-CN" && language !== "en") { console.error("--lang must be zh-CN or en"); process.exit(1); }
  process.env.ART_DIRECTOR_LANG = language;
}
const command = rawArgs[0];
const args = rawArgs.slice(1).filter((_, index) => index !== languageIndex - 1 && index !== languageIndex);
let exitCode: number;
await loadConfig();

async function runBrowserCommand(name: string, commandArgs: string[]): Promise<number> {
  const tempDir = join(projectRoot, ".tmp");
  const runnerPath = join(tempDir, "browser-runner.mjs");
  await mkdir(tempDir, { recursive: true });
  const build = await Bun.build({
    entrypoints: [join(projectRoot, "src", "browser-runner.ts")],
    target: "node",
    format: "esm",
    external: ["playwright"],
  });
  if (!build.success || !build.outputs[0]) {
    for (const log of build.logs) console.error(log.message);
    return 1;
  }
  await writeFile(runnerPath, Buffer.from(await build.outputs[0].arrayBuffer()));
  return await new Promise<number>((resolve) => {
    const child = spawn("node", [runnerPath, name, ...commandArgs], {
      cwd: projectRoot,
      stdio: "inherit",
      windowsHide: name !== "login",
      env: { ...process.env, ART_DIRECTOR_ROOT: projectRoot },
    });
    child.on("error", (error) => {
      console.error(`Unable to start browser worker: ${error.message}`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

switch (command) {
  case "doctor": exitCode = await runBrowserCommand("doctor", args); break;
  case "login": exitCode = await runBrowserCommand("login", args); break;
  case "capture": exitCode = await runBrowserCommand("capture", args); break;
  case "video": exitCode = await videoCommand(args); break;
  case "palette": exitCode = await paletteCommand(args); break;
  case "gallery": exitCode = await galleryCommand(args); break;
  case "file": exitCode = await fileCommand(args); break;
  case "cards": exitCode = await cardsCommand(args); break;
  case "system": exitCode = await systemCommand(args); break;
  case "serve": exitCode = await serveCommand(args); break;
  case "help":
  case "--help":
  case "-h":
  case undefined:
    console.log(HELP);
    exitCode = command ? 0 : 1;
    break;
  default:
    console.error(`Unknown command: ${command}\n\n${HELP}`);
    exitCode = 1;
}

process.exitCode = exitCode;

