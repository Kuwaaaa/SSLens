import { createHash } from "node:crypto";
import { afterEach, describe, expect, test } from "bun:test";
import { openByteSource, sampledDocumentId, sampleRanges, SAMPLE_BYTES, type PdfByteSource } from "./ranges";
import { pageOffsets, pageWindow } from "./page-window";
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
describe("PDF sampled identity and byte sources", () => {
  test("large documents read only three fixed windows; unsampled differences are an explicit tradeoff", async () => {
    const length = 100 * 1024 * 1024, calls: Array<[number, number]> = [];
    const source: PdfByteSource = { length, mode: "local-range", dispose() {}, async read(begin, end) { calls.push([begin, end]); return new Uint8Array(end - begin).fill(42); } };
    const id = await sampledDocumentId(source);
    const expectedRanges: Array<[number, number]> = [[0, 65536], [52396032, 52461568], [104792064, 104857600]];
    expect(calls).toEqual(expectedRanges);
    const expected = createHash("sha256")
      .update(JSON.stringify(["lumen-pdf-sample-v1", length, expectedRanges]) + "\n")
      .update(new Uint8Array(3 * SAMPLE_BYTES).fill(42)).digest("hex");
    expect(id).toBe(expected);
    expect(calls).toEqual(sampleRanges(length));
    expect(calls.reduce((sum, [a, b]) => sum + b - a, 0)).toBe(3 * SAMPLE_BYTES);
    expect(await sampledDocumentId(source)).toBe(id);
    expect(await sampledDocumentId({ ...source, length: length + 1 })).not.toBe(id);
    expect(await sampledDocumentId({ ...source, async read(a, b) { return new Uint8Array(b - a).fill(43); } })).not.toBe(id);
    expect(sampleRanges(100)).toEqual([[0, 100]]);
  });
  test("local files are sliced, not read through File.arrayBuffer; disposal and cancellation are checked", async () => {
    const file = new File([new Uint8Array(1024 * 1024)], "local.pdf");
    file.arrayBuffer = async () => { throw new Error("whole-file read"); };
    const controller = new AbortController();
    const source = await openByteSource(file, controller.signal);
    expect((await source.read(100, 200)).length).toBe(100);
    controller.abort(); await expect(source.read(0, 1)).rejects.toThrow();
    const another = await openByteSource(file, new AbortController().signal);
    another.dispose(); await expect(another.read(0, 1)).rejects.toThrow();
  });
  test("remote sources request bounded ranges, reuse initial bytes and refuse changed resources", async () => {
    const requests: string[] = []; let changed = false;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const headers = new Headers(init?.headers), range = headers.get("range")!; requests.push(range);
      expect(init?.credentials).toBe("omit");
      const [begin, end] = range.slice(6).split("-").map(Number);
      return new Response(new Uint8Array(end - begin + 1), { status: 206, headers: {
        "Content-Range": `bytes ${begin}-${end}/1048576`, ETag: changed ? '"changed"' : '"stable"',
      } });
    }) as unknown as typeof fetch;
    const source = await openByteSource("https://example.com/a.pdf", new AbortController().signal);
    await source.read(0, 100); expect(requests.length).toBe(1);
    await source.read(100000, 100100); expect(requests[1]).toBe("bytes=100000-100099");
    const local = await openByteSource(new File([new Uint8Array(1048576)], "renamed.pdf"), new AbortController().signal);
    expect(await sampledDocumentId(source)).toBe(await sampledDocumentId(local)); local.dispose();
    changed = true; await expect(source.read(200000, 200100)).rejects.toThrow("changed");
    source.dispose(); await expect(source.read(0, 100)).rejects.toThrow();
  });
  test("no-range response has an explicit complete-download fallback", async () => {
    globalThis.fetch = (async () => new Response(new Uint8Array(1024))) as unknown as typeof fetch;
    const source = await openByteSource("https://example.com/a.pdf", new AbortController().signal);
    expect(source.mode).toBe("full-download"); expect(source.length).toBe(1024);
    expect((await source.read(10, 20)).length).toBe(10); source.dispose();
  });
  test("bad range headers, unsafe URLs and incomplete reads are rejected", async () => {
    globalThis.fetch = (async () => new Response(new Uint8Array(1), { status: 206 })) as unknown as typeof fetch;
    await expect(openByteSource("https://example.com/a.pdf", new AbortController().signal)).rejects.toThrow("Content-Range");
    await expect(openByteSource("https://user:pass@example.com/a.pdf", new AbortController().signal)).rejects.toThrow();
    await expect(sampledDocumentId({ length: 10, mode: "local-range", dispose() {}, async read() { return new Uint8Array(1); } })).rejects.toThrow("incomplete");
  });
});
describe("PDF page window", () => {
  test("a long document mounts a viewport window and can seek directly to its last page", () => {
    const offsets = pageOffsets(10000, new Map(), 1, 0);
    const initial = pageWindow(offsets, 0, 800);
    expect(initial.start).toBe(0);
    expect(initial.end).toBe(3);
    expect(initial.end - initial.start).toBeLessThan(5);
    const middle = pageWindow(offsets, offsets[5000], 800);
    expect(middle.start).toBe(4998);
    expect(middle.end).toBe(5003);
    const last = pageWindow(offsets, offsets[9999], 800);
    expect(last.end).toBe(10000); expect(last.start).toBe(9997);
    const custom = pageWindow(offsets, offsets[5000], 800, 4);
    expect(custom.start).toBe(4996); expect(custom.end).toBe(5005);
    const measured = pageOffsets(3, new Map([[1, { width: 500, height: 1000 }]]), 2, 90);
    expect(measured[2] - measured[1]).toBe(1024);
  });
});
