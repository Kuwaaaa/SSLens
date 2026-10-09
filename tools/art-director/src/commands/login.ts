import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { errorMessage } from "../lib/fs";
import { resolveFromProject } from "../lib/paths";

export async function loginCommand(args: string[]): Promise<number> {
  const url = args[0];
  if (!url) {
    console.error("Usage: bun run ad login <url>");
    return 1;
  }
  try {
    new URL(url);
  } catch {
    console.error(`Invalid URL: ${url}`);
    return 1;
  }

  const profile = resolveFromProject(".browser-profile");
  await mkdir(profile, { recursive: true });
  console.log("Opening persistent Chromium. Sign in directly on the site, then close the browser window.");
  const context = await chromium.launchPersistentContext(profile, { headless: false });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await new Promise<void>((resolve) => context.on("close", () => resolve()));
    return 0;
  } catch (error) {
    console.error(`Login browser failed: ${errorMessage(error)}`);
    await context.close().catch(() => undefined);
    return 1;
  }
}
