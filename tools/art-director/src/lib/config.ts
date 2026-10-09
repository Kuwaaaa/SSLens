import { readFile } from "node:fs/promises";
import { resolveFromProject } from "./paths";

export interface ArtDirectorConfig {
  capture: {
    viewports: string[];
    videoFrames: number;
    ux: "light" | "deep";
  };
  serve: { port: number };
}

export const DEFAULT_CONFIG: ArtDirectorConfig = {
  capture: { viewports: ["1440x900", "390x844"], videoFrames: 16, ux: "light" },
  serve: { port: 4173 },
};

export function mergeConfig(value: unknown): ArtDirectorConfig {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const capture = input.capture && typeof input.capture === "object"
    ? input.capture as Record<string, unknown> : {};
  const serve = input.serve && typeof input.serve === "object"
    ? input.serve as Record<string, unknown> : {};
  const viewports = Array.isArray(capture.viewports)
    ? capture.viewports.filter((entry): entry is string => typeof entry === "string" && /^\d+x\d+$/.test(entry))
    : DEFAULT_CONFIG.capture.viewports;
  const videoFrames = Number.isInteger(capture.videoFrames) && Number(capture.videoFrames) > 0
    ? Number(capture.videoFrames) : DEFAULT_CONFIG.capture.videoFrames;
  const ux = capture.ux === "deep" ? "deep" : "light";
  const port = Number.isInteger(serve.port) && Number(serve.port) > 0 && Number(serve.port) <= 65_535
    ? Number(serve.port) : DEFAULT_CONFIG.serve.port;
  return { capture: { viewports: viewports.length ? viewports : DEFAULT_CONFIG.capture.viewports, videoFrames, ux }, serve: { port } };
}

export async function loadConfig(): Promise<ArtDirectorConfig> {
  try {
    return mergeConfig(JSON.parse(await readFile(resolveFromProject("art-director.config.json"), "utf8")));
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}
