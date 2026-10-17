import type { Lens } from "@lumen/schema";

/** Selection and target are open host types; the shared command knows no geometry. */
export interface AuthoringSurface<Selection, Target> {
  draftScope: string;
  getTarget(selection: Selection): Target;
  overlaps(selection: Selection, lens: Lens): boolean;
}
export async function publishSelection<Selection, Target, Input, Result>(
  surface: AuthoringSurface<Selection, Target>, selection: Selection, input: Input,
  publish: (input: Input, target: Target) => Promise<Result>, onAuthRejected?: () => void | Promise<void>,
): Promise<Result> {
  try {
    // Serialize synchronously at the publish boundary, never during view positioning.
    return await publish(input, surface.getTarget(selection));
  } catch (error) {
    if (/\b401\b|unauthorized/i.test(String(error))) await onAuthRejected?.();
    throw error;
  }
}
