import type { LensAnchor } from "@lumen/schema";
import type { AuthoringSurface } from "../lens-authoring/surface";
import { makePdfAnchor } from "./anchors";
import type { PdfSelection } from "./surface";

export function pdfAuthoringSurface(documentId: string): AuthoringSurface<PdfSelection, LensAnchor> {
  return {
    draftScope: `pdf:${documentId}`,
    getTarget: selection => {
      const pdf = selection.anchor.pdf;
      if (!pdf) throw new Error("Select readable PDF text before publishing.");
      return makePdfAnchor(pdf.pageIndex, selection.pageText, pdf.textPosition.start, pdf.textPosition.end, pdf.rects);
    },
    overlaps: (selection, lens) => {
      const a = selection.anchor.pdf, b = lens.anchor.pdf;
      return !!a && !!b && a.pageIndex === b.pageIndex && a.textPosition.start < b.textPosition.end && a.textPosition.end > b.textPosition.start;
    },
  };
}
