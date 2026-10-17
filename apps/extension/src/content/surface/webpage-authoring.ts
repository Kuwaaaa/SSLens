import type { LensAnchor } from "@lumen/schema";
import { createAnchor } from "@lumen/anchoring";
import type { AuthoringSurface } from "../../features/lens-authoring/surface";
import type { SelectionDraft } from "../types";
import { rangesOverlap } from "../lens-room/active-stack";

export function webpageAuthoringSurface(scope: string, getRange: (id: string) => Range | null, orphanIds: ReadonlySet<string>): AuthoringSurface<SelectionDraft, LensAnchor> {
  return {
    draftScope: scope,
    getTarget: selection => createAnchor(selection.range),
    overlaps: (selection, lens) => {
      if (orphanIds.has(lens.id) || lens.anchor.kind === "image-annotation") return false;
      const range = getRange(lens.id);
      return !!range && rangesOverlap(selection.range, range);
    },
  };
}
