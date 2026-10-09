import { chromium } from "playwright";
import { browserCandidates, type BrowserChannel } from "../lib/browser";
import { toolVersion } from "../lib/process";

interface Check {
  name: string;
  version: string | null;
  required: boolean;
  hint?: string;
}

export async function doctorCommand(): Promise<number> {
  const browsers = new Map<BrowserChannel, string | null>();
  for (const channel of browserCandidates()) {
    try {
      const browser = await chromium.launch({
        channel: channel === "chromium" ? undefined : channel,
        headless: true,
      });
      browsers.set(channel, browser.version());
      await browser.close();
    } catch {
      browsers.set(channel, null);
    }
  }
  const selectedBrowser = browserCandidates().find((channel) => browsers.get(channel)) ?? null;

  const checks: Check[] = [
    { name: "bun", version: await toolVersion("bun", ["--version"]), required: true },
    { name: "Google Chrome", version: browsers.get("chrome") ?? null, required: false, hint: "Run: winget install Google.Chrome" },
    { name: "Microsoft Edge", version: browsers.get("msedge") ?? null, required: false, hint: "Run: winget install Microsoft.Edge" },
    { name: "Playwright Chromium", version: browsers.get("chromium") ?? null, required: false, hint: "Run: bunx playwright install chromium" },
    {
      name: "Default capture browser",
      version: selectedBrowser ? `${selectedBrowser} ${browsers.get(selectedBrowser)}` : null,
      required: true,
      hint: "Install Chrome, Edge, or run: bunx playwright install chromium",
    },
    { name: "ffmpeg", version: await toolVersion("ffmpeg", ["-version"]), required: true, hint: "Run: winget install Gyan.FFmpeg" },
    { name: "ffprobe", version: await toolVersion("ffprobe", ["-version"]), required: true, hint: "Run: winget install Gyan.FFmpeg" },
    { name: "yt-dlp", version: await toolVersion("yt-dlp"), required: false, hint: "Run: winget install yt-dlp.yt-dlp" },
    { name: "gallery-dl", version: await toolVersion("gallery-dl"), required: false, hint: "Run: py -m pip install gallery-dl" },
  ];

  console.log("art-director environment\n");
  for (const check of checks) {
    const status = check.version ? "available" : "missing";
    const requirement = check.required ? "required" : "optional";
    console.log(`${check.name}: ${status} (${requirement})${check.version ? ` - ${check.version}` : ""}`);
    if (!check.version && check.hint) console.log(`  Install hint: ${check.hint}`);
  }
  return checks.some((check) => check.required && !check.version) ? 1 : 0;
}
