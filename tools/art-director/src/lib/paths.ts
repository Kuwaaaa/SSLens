import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = process.env.ART_DIRECTOR_ROOT
  ? resolve(process.env.ART_DIRECTOR_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function resolveFromProject(path: string): string {
  return resolve(projectRoot, path);
}
