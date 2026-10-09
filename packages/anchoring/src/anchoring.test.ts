import { fuzzyFind } from "./match";
import { buildQuoteSelector, findByQuote } from "./quote";
import { flatOffsetsToRange, type TextIndex } from "./text-index";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function index(text: string): TextIndex {
  return { text, entries: [] };
}

function sameRange(actual: { start: number; end: number } | null, start: number, end: number, message: string) {
  assert(actual !== null, `${message}: expected range`);
  assert(actual.start === start && actual.end === end, `${message}: got ${actual.start}-${actual.end}`);
}

const text = "alpha beta gamma beta delta";
const quote = buildQuoteSelector(index(text), 6, 10, 6);
assert(quote.exact === "beta", "buildQuoteSelector exact");
assert(quote.prefix === "alpha ", "buildQuoteSelector prefix");
assert(quote.suffix === " gamma", "buildQuoteSelector suffix");

sameRange(findByQuote({ exact: "gamma" }, index(text)), 11, 16, "findByQuote unique");
sameRange(findByQuote({ exact: "beta", prefix: "gamma ", suffix: " delta" }, index(text)), 17, 21, "findByQuote context");
assert(findByQuote({ exact: "" }, index(text)) === null, "empty quote does not match");

sameRange(fuzzyFind("helo wurld", index("hello world")), 0, 11, "fuzzyFind small edit");
assert(fuzzyFind("", index(text)) === null, "empty fuzzy needle does not match");

const longText = "x".repeat(120) + "needle" + "y".repeat(120);
const longQuote = buildQuoteSelector(index(longText), 120, 126, 32);
assert(longQuote.prefix === "x".repeat(32), "long quote prefix is bounded");
assert(longQuote.suffix === "y".repeat(32), "long quote suffix is bounded");

const precedingNode = { textContent: "before" } as Text;
const targetNode = { textContent: "target" } as Text;
const followingNode = { textContent: "after" } as Text;
const boundaryIndex: TextIndex = {
  text: "beforetargetafter",
  entries: [
    { node: precedingNode, start: 0, end: 6 },
    { node: targetNode, start: 6, end: 12 },
    { node: followingNode, start: 12, end: 17 },
  ],
};
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
try {
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createRange() {
        return {
          startContainer: null as Text | null, endContainer: null as Text | null, startOffset: 0, endOffset: 0,
          setStart(node: Text, offset: number) { this.startContainer = node; this.startOffset = offset; },
          setEnd(node: Text, offset: number) { this.endContainer = node; this.endOffset = offset; },
        };
      },
    },
  });
  const restored = flatOffsetsToRange(6, 12, boundaryIndex);
  assert(restored?.startContainer === targetNode && restored.startOffset === 0, "start boundary excludes preceding block");
  assert(restored?.endContainer === targetNode && restored.endOffset === 6, "end boundary excludes following block");
  const collapsed = flatOffsetsToRange(12, 12, boundaryIndex);
  assert(collapsed?.startContainer === followingNode && collapsed.endContainer === followingNode, "collapsed boundary stays on one node");
  const atEnd = flatOffsetsToRange(17, 17, boundaryIndex);
  assert(atEnd?.startContainer === followingNode && atEnd.startOffset === 5, "collapsed document end remains valid");
} finally {
  if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
  else Reflect.deleteProperty(globalThis, "document");
}

console.log("anchoring core tests passed");
