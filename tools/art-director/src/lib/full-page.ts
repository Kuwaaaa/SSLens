import { runProcess } from "./process";

export interface PageTile {
  file: string;
  scrollY: number;
}

export interface PageSlice extends PageTile {
  cropY: number;
  height: number;
}

function boundaryBetween(first: PageTile, second: PageTile, viewportHeight: number): number {
  const overlapStart = second.scrollY;
  const overlapEnd = Math.min(first.scrollY + viewportHeight, second.scrollY + viewportHeight);
  return overlapEnd > overlapStart
    ? Math.round((overlapStart + overlapEnd) / 2)
    : overlapStart;
}

export function calculatePageSlices(
  tiles: PageTile[],
  documentHeight: number,
  viewportHeight: number,
): PageSlice[] {
  const ordered = [...tiles]
    .map((tile) => ({ ...tile, scrollY: Math.max(0, Math.round(tile.scrollY)) }))
    .sort((a, b) => a.scrollY - b.scrollY);
  const unique = ordered.filter((tile, index) => index === 0 || tile.scrollY > ordered[index - 1]!.scrollY);
  return unique.flatMap((tile, index) => {
    const previous = unique[index - 1];
    const next = unique[index + 1];
    const start = previous ? boundaryBetween(previous, tile, viewportHeight) : 0;
    const end = next ? boundaryBetween(tile, next, viewportHeight) : documentHeight;
    const cropY = Math.max(0, start - tile.scrollY);
    const height = Math.min(viewportHeight - cropY, documentHeight - start, end - start);
    return height > 0 ? [{ ...tile, cropY, height }] : [];
  });
}

export async function stitchPageTiles(
  tiles: PageTile[],
  output: string,
  documentHeight: number,
  viewportHeight: number,
): Promise<void> {
  const slices = calculatePageSlices(tiles, documentHeight, viewportHeight);
  if (slices.length === 0) throw new Error("No viewport tiles were available for full-page stitching");
  const inputs = slices.flatMap((slice) => ["-i", slice.file]);
  const filters = slices.map((slice, index) => `[${index}:v]crop=iw:${slice.height}:0:${slice.cropY}[s${index}]`);
  if (slices.length === 1) filters.push("[s0]null[out]");
  else filters.push(`${slices.map((_, index) => `[s${index}]`).join("")}vstack=inputs=${slices.length}[out]`);
  const result = await runProcess([
    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...inputs,
    "-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1", output,
  ]);
  if (result.exitCode !== 0) throw new Error(`ffmpeg full-page stitching failed: ${result.stderr.trim()}`);
}
