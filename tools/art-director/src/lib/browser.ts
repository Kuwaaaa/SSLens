export type BrowserChannel = "chrome" | "msedge" | "chromium";

export function browserCandidates(override?: BrowserChannel): BrowserChannel[] {
  return override ? [override] : ["chrome", "msedge", "chromium"];
}

export function parseBrowserChannel(value: string | undefined): BrowserChannel {
  if (value === "chrome" || value === "msedge" || value === "chromium") return value;
  throw new Error("--browser must be chrome, msedge, or chromium");
}
