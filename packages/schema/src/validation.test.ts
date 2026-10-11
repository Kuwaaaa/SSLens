import {
  validateCreateLensInput,
  validateLensAnchor,
  validateLensRefs,
  validateLensTags,
} from "./index";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const validAnchor = validateLensAnchor({
  quote: { exact: "selected text", prefix: "before ", suffix: " after" },
  position: { start: 10, end: 23 },
  domRange: { ignored: true },
});
assert(validAnchor?.quote.exact === "selected text", "valid anchor exact");
assert(validAnchor?.position?.start === 10, "valid anchor position");
assert(!("domRange" in validAnchor), "domRange is not accepted from input");
assert(validateLensAnchor({ quote: { exact: "" } }) === null, "empty quote rejected");
assert(validateLensAnchor({ quote: { exact: "x" }, position: { start: 4, end: 2 } })?.position === undefined, "invalid position omitted");

const tags = validateLensTags(["alpha", "alpha", "  beta  ", "", "x".repeat(80)]);
assert(tags.length === 2 && tags[0] === "alpha" && tags[1] === "beta", "tags cleaned and deduped");

const refs = validateLensRefs([
  { kind: "url", target: "https://example.com/a", label: "Example" },
  { kind: "url", target: "javascript:alert(1)", label: "Bad" },
  { kind: "lens", target: "01ABC", label: "Lens" },
  { kind: "bad", target: "x" },
]);
assert(refs.length === 2, "refs filtered");
assert(refs[0].kind === "url" && refs[1].kind === "lens", "ref kinds preserved");

const create = validateCreateLensInput({
  roomId: "a".repeat(64),
  url: "https://example.com/page",
  pageTitle: "  Article title  ",
  type: "quick",
  body: "hello",
  anchor: { quote: { exact: "hello" } },
  tags: ["note"],
  refs,
  anonymous: true,
});
assert(create?.anonymous === true, "create input accepts valid body");
assert(create?.pageTitle === "Article title", "page title is trimmed");
assert(validateCreateLensInput({ ...create, url: "ftp://example.com/file" }) === null, "non-http url rejected");
assert(validateCreateLensInput({ ...create, type: "unknown" }) === null, "unknown type rejected");
assert(validateCreateLensInput({ ...create, body: "" }) === null, "empty body rejected");

const pdfAnchor = {
  kind: "pdf-document",
  quote: { exact: "hello", prefix: "before ", suffix: " after" },
  pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: 0,
    textPosition: { start: 7, end: 12 }, rects: [{ x: -20, y: 42, width: 100, height: 12 }] },
};
const pdfInput = { roomId: "b".repeat(64), target: { kind: "pdf-document", documentId: "a".repeat(64), pageCount: 2 },
  type: "quick", body: "A public comment", anchor: pdfAnchor };
const pdfCreate = validateCreateLensInput(pdfInput);
assert(pdfCreate?.target?.documentId === "a".repeat(64) && pdfCreate.url === undefined, "PDF target needs no fabricated URL");
assert(pdfCreate.anchor.quote.prefix === "before " && pdfCreate.anchor.quote.suffix === " after", "PDF context whitespace survives validation");
assert(validAnchor.quote.prefix === "before" && validAnchor.quote.suffix === "after", "webpage context behavior preserved");
assert(validateCreateLensInput({ ...pdfInput, url: "https://example.com" }) === null, "mixed targets rejected");
assert(validateCreateLensInput({ ...pdfInput, target: { ...pdfInput.target, documentId: "not-a-hash" } }) === null, "invalid identity rejected");
for (const pageCount of [0, Number.MAX_SAFE_INTEGER + 1, 1.5]) {
  assert(validateCreateLensInput({ ...pdfInput, target: { ...pdfInput.target, pageCount } }) === null, "invalid page count rejected");
}
assert(validateCreateLensInput({ ...pdfInput, target: { ...pdfInput.target, pageCount: 2000 } }) !== null, "long PDFs are not rejected by an arbitrary page cap");
for (const sourceUrl of ["file:///private.pdf", "https://user:password@example.com/a.pdf", "https://example.com/a?secret=x", "https://example.com/a#secret"]) {
  assert(validateCreateLensInput({ ...pdfInput, target: { ...pdfInput.target, sourceUrl } }) === null, "sensitive provenance rejected");
}
assert(validateCreateLensInput({ ...pdfInput, target: { ...pdfInput.target, sourceUrl: "https://example.com/public.pdf" } }) !== null, "optional safe public provenance accepted");
for (const pdf of [
  { ...pdfAnchor.pdf, version: 2 }, { ...pdfAnchor.pdf, normalizationVersion: 2 },
  { ...pdfAnchor.pdf, coordinateSpace: "viewport" }, { ...pdfAnchor.pdf, pageIndex: 2 },
  { ...pdfAnchor.pdf, textPosition: { start: 7, end: 7 } },
  { ...pdfAnchor.pdf, textPosition: { start: 7, end: 13 } },
  { ...pdfAnchor.pdf, rects: [] },
  { ...pdfAnchor.pdf, rects: [{ x: Infinity, y: 1, width: 1, height: 1 }] },
  { ...pdfAnchor.pdf, rects: [{ x: 1, y: 1, width: 0, height: 1 }] },
]) assert(validateCreateLensInput({ ...pdfInput, anchor: { ...pdfAnchor, pdf } }) === null, "invalid PDF anchor rejected");
assert(validateLensAnchor({ ...pdfAnchor, quote: { exact: " hello", prefix: "" } }) === null, "PDF exact quote is already normalized");
assert(validateLensAnchor({ ...pdfAnchor, quote: { ...pdfAnchor.quote, prefix: "x".repeat(513) } }) === null, "oversized PDF context rejected");
assert(validateCreateLensInput({ ...create, anchor: pdfAnchor }) === null, "webpage target cannot use PDF anchor");
assert(validateCreateLensInput({ ...pdfInput, anchor: { quote: { exact: "hello" } } }) === null, "PDF target cannot use webpage anchor");
console.log("schema validation tests passed");
