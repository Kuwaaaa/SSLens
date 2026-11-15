// Isolated HTTP + Chromium acceptance. Uses temporary accounts, database and keys.
import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import assert from "node:assert/strict";

const fixture = mkdtempSync(join(tmpdir(), "lumen-console-browser-"));
const artifacts = resolve(".tmp-operator-artifacts"); mkdirSync(artifacts, { recursive: true });
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const keys = join(fixture, "keys.json");
writeFileSync(keys, JSON.stringify({ privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey), publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) }));
const listener = createServer(); listener.listen(0, "127.0.0.1"); await once(listener, "listening");
const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
const base = `http://127.0.0.1:${port}`;
let server, browser;
async function start() {
  server = spawn("bun", ["apps/server/src/index.ts"], { cwd: process.cwd(), windowsHide: true, env: { ...process.env, PORT: String(port), LUMEN_DB: join(fixture, "console.db"), LUMEN_KEYS: keys, LUMEN_OPERATOR_HANDLES: "console_operator", LUMEN_OPERATOR_USER_IDS: "", LUMEN_INVITES_REQUIRED: "0" }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server startup timeout")), 15000);
    server.stdout.on("data", data => { if (String(data).includes("listening")) { clearTimeout(timer); resolve(); } });
    server.stderr.on("data", data => process.stderr.write(data));
    server.on("error", error => { clearTimeout(timer); reject(error); });
    server.once("exit", code => { clearTimeout(timer); reject(new Error(`Server exited ${code}`)); });
  });
}
async function stop() { if (server && server.exitCode === null) { const exited = once(server, "exit"); server.kill(); await exited; } }
async function api(path, token, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, data: await response.json() };
}
try {
  await start();
  const operator = (await api("/api/redeem", null, { handle: "console_operator" })).data;
  const author = (await api("/api/redeem", null, { handle: "console_author" })).data;
  const room = (await api("/api/room?url=https://example.com/review")).data;
  const input = { roomId: room.roomId, url: room.canonical, pageTitle: "Image review fixture", type: "quick", body: "Annotation report <script>window.bad=true</script>", anonymous: true,
    anchor: { kind: "image-annotation", image: { src: "https://example.com/source.png", sources: [], occurrence: 0, alt: "Source", naturalWidth: 800, naturalHeight: 600 } },
    imageAnnotation: { version: 1, objects: [{ id: "line", type: "stroke", x: 0.1, y: 0.2, rotation: 45, color: "#317ea6", width: 0.004, points: [{ x: 0, y: 0 }, { x: 0.2, y: 0.1 }] }, { id: "text", type: "text", x: 0.3, y: 0.4, rotation: -20, color: "#b83333", fontSize: 0.05, text: "Review this\nsecond line" }] } };
  const lens = (await api("/api/lenses", author.token, input)).data.lens;
  const textRoom = (await api("/api/room?url=https://example.com/text-context")).data;
  assert.equal((await api("/api/lenses", author.token, { roomId: textRoom.roomId, url: textRoom.canonical, type: "quick", body: "Text diagnostic", anchor: { quote: { exact: "Readable stored quote" } } })).status, 201);
  const documentId = "d".repeat(64);
  const pdfRoomId = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`pdf-document:${documentId}`)).then(value => Buffer.from(value).toString("hex"));
  const pdfInput = { roomId: pdfRoomId, target: { kind: "pdf-document", documentId, pageCount: 3 }, type: "quick", body: "PDF diagnostic", anchor: { kind: "pdf-document", quote: { exact: "PDF quote" }, pdf: { version: 1, normalizationVersion: 1, coordinateSpace: "pdf-user-space", pageIndex: 1, textPosition: { start: 0, end: 9 }, rects: [{ x: 1, y: 2, width: 3, height: 4 }] } } };
  assert.equal((await api("/api/lenses", author.token, pdfInput)).status, 201);
  const report = (await api("/api/reports", author.token, { lensId: lens.id, reason: "visual abuse" })).data;
  assert.equal((await api("/api/admin/audit")).status, 401);
  assert.equal((await api(`/api/admin/lenses/${lens.id}`, author.token)).status, 403);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  let sourceRequests = 0;
  await page.route("https://example.com/source.png", route => { sourceRequests++; return route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=", "base64") }); });
  await page.addInitScript(account => { localStorage.setItem("lumen_token", account.token); localStorage.setItem("lumen_user", JSON.stringify({ userId: account.userId, handle: account.handle })); localStorage.setItem("lumen_admin_view", "reports"); }, operator);
  await page.goto(base + "/admin");
  await page.getByRole("button", { name: "Inspect report", exact: true }).click();
  await page.locator("#report-detail svg").waitFor();
  assert.equal(await page.locator("#report-detail polyline").count(), 1);
  assert.equal(await page.locator("#report-detail tspan").count(), 2);
  assert.equal(await page.evaluate(() => window.bad), undefined);
  assert.equal(sourceRequests, 0);
  await page.getByRole("button", { name: "Load source image for context" }).click();
  await page.waitForFunction(() => !!document.querySelector("#report-detail svg image"));
  await page.getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await page.locator("#action-note").fill("Should not save");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal((await api("/api/admin/audit", operator.token)).data.actions.length, 0);
  await page.getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await page.locator("#action-note").fill("Reviewed image geometry");
  let rejected = false;
  await page.route("**/api/admin/reports/*", async route => { if (!rejected && route.request().method() === "PATCH") { rejected = true; await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Temporary review failure" }) }); } else await route.continue(); });
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByText("Temporary review failure", { exact: true }).waitFor();
  assert.equal(await page.locator("#action-note").inputValue(), "Reviewed image geometry");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("#action-dialog").open);
  await page.locator("#report-status").selectOption("reviewed");
  await page.getByRole("button", { name: "Inspect report", exact: true }).click();
  await page.getByText(/Review: reviewed/).waitFor();
  await page.screenshot({ path: join(artifacts, "report-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(artifacts, "report-mobile.png"), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Context navigation must reset unrelated Lens filters before opening a scoped list.
  await page.locator("#report-detail .anchor-diagnostics").getByText("Stored anchor", { exact: true }).waitFor();
  await page.locator('[data-view="lenses"]').click();
  await page.locator("#lens-q").fill("stale search");
  await page.locator("#lens-author").fill("stale author");
  await page.locator("#lens-type").fill("stale type");
  await page.locator("#lens-anchor-kind").selectOption("pdf-document");
  await page.locator("#lens-reported").selectOption("1");
  await page.locator('[data-view="reports"]').click();
  await page.getByRole("button", { name: "Inspect report", exact: true }).click();
  await page.locator("#report-detail").getByRole("button", { name: "Page context", exact: true }).click();
  await page.locator("#pages-table").getByText("Image review fixture", { exact: true }).waitFor();
  await page.locator("#pages-table").getByRole("button", { name: "Lenses", exact: true }).click();
  await page.locator("#lenses-table").getByRole("button", { name: "Inspect", exact: true }).waitFor();
  assert.equal(await page.locator("#lens-room").inputValue(), room.roomId);
  for (const id of ["lens-q", "lens-author", "lens-type", "lens-anchor-kind", "lens-reported"]) assert.equal(await page.locator("#" + id).inputValue(), "");
  await page.locator("#lens-anchor-kind").selectOption("text");
  await page.locator("#lenses-table").getByText("No lenses.", { exact: true }).waitFor();
  await page.locator("#lens-anchor-kind").selectOption("image-annotation");
  await page.locator("#lenses-table").getByRole("button", { name: "Inspect", exact: true }).click();
  await page.locator("#lens-detail .anchor-diagnostics").getByText(/Image · 800/).waitFor();
  await page.locator("#lens-detail").getByRole("button", { name: "Author context", exact: true }).click();
  await page.locator("#users-table").getByRole("button", { name: "Lenses", exact: true }).waitFor();
  await page.locator("#users-table").getByRole("button", { name: "Lenses", exact: true }).click();
  assert.equal(await page.locator("#lens-author").inputValue(), author.userId);
  assert.equal(await page.locator("#lens-room").inputValue(), "");
  assert.equal(await page.locator("#lens-anchor-kind").inputValue(), "");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  assert.equal(await page.locator("#lens-author").inputValue(), "");
  // A delayed older filter response must not replace the latest list.
  let releaseText, textCaptured;
  const textGate = new Promise(resolve => { releaseText = resolve; });
  const captured = new Promise(resolve => { textCaptured = resolve; });
  const lensPattern = "**/api/admin/lenses?*";
  const delayText = async route => {
    if (new URL(route.request().url()).searchParams.get("anchorKind") !== "text") return route.continue();
    const response = await route.fetch();
    textCaptured();
    await textGate;
    await route.fulfill({ response });
  };
  await page.route(lensPattern, delayText);
  await page.locator("#lens-anchor-kind").selectOption("text");
  await captured;
  await page.locator("#lens-anchor-kind").selectOption("image-annotation");
  await page.locator("#lenses-table tr").filter({ hasText: "Annotation report" }).waitFor();
  const delayedResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get("anchorKind") === "text");
  releaseText();
  await delayedResponse;
  await page.waitForLoadState("networkidle");
  assert.match(await page.locator("#lenses-table").textContent(), /Annotation report/);
  assert.doesNotMatch(await page.locator("#lenses-table").textContent(), /Text diagnostic/);
  await page.unroute(lensPattern, delayText);
  for (const [kind, summary] of [["text", "Text · 21 quote characters"], ["pdf-document", "PDF · Page 2 of 3 · 1 rectangles"]]) {
    await page.locator("#lens-anchor-kind").selectOption(kind);
    await page.locator("#lenses-table tr").filter({ hasText: kind === "text" ? "Text diagnostic" : "PDF diagnostic" }).getByRole("button", { name: "Inspect", exact: true }).click();
    await page.locator("#lens-detail .anchor-diagnostics").getByText(summary, { exact: true }).waitFor();
  }
  await page.locator('[data-view="reports"]').click();
  await page.getByRole("button", { name: "Inspect report", exact: true }).click();
  await page.getByRole("button", { name: "Delete Lens", exact: true }).click();
  await page.locator("#action-note").fill("Removed image abuse");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("#action-dialog").open);
  await page.getByText("Deleted Lens · Retained evidence", { exact: true }).waitFor();
  assert.equal((await api(`/api/lenses/${lens.id}`, author.token)).status, 404);
  await page.locator('[data-view="audit"]').click();
  await page.getByRole("button", { name: "Inspect evidence", exact: true }).click();
  await page.locator("#lens-detail svg").waitFor();
  await page.locator("#lens-detail").getByText("Deleted Lens · Retained evidence", { exact: true }).waitFor();
  await stop(); await start();
  const retained = await api(`/api/admin/lenses/${lens.id}`, operator.token);
  assert.deepEqual(retained.data.lens.imageAnnotation, input.imageAnnotation);
  const reports = (await api("/api/admin/reports?status=all", operator.token)).data.reports;
  assert.equal(reports[0].id, report.reportId); assert.equal(reports[0].reviewNote, "Reviewed image geometry");
  assert.equal((await api("/api/admin/audit", operator.token)).data.actions.length, 2);
  await page.locator('[data-view="users"]').click();
  await page.locator(`[data-revoke="${author.userId}"]`).click();
  await page.locator("#action-note").fill("Abuse response");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("#action-dialog").open);
  assert.equal((await api("/api/lenses?room=" + room.roomId, author.token)).status, 401);
  assert.equal((await api("/api/admin/audit", operator.token)).data.actions[0].action, "user.revoke");
  // Layout checks use real fixture data in every view; tables scroll inside panels.
  const viewPaths = { reports: "/api/admin/reports", lenses: "/api/admin/lenses", pages: "/api/admin/pages", users: "/api/admin/users", insights: "/api/admin/analytics", audit: "/api/admin/audit", status: "/api/status" };
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [view, path] of Object.entries(viewPaths)) {
      await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === path),
        page.locator(`[data-view="${view}"]`).click(),
      ]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${view} overflows at ${width}px`);
      assert.equal(await page.locator(`[data-view="${view}"]`).getAttribute("aria-current"), "page");
    }
  }
  await page.locator('[data-view="insights"]').click();
  await page.waitForFunction(() => document.querySelector("#activity-table tbody tr"));
  assert.equal(await page.locator("#activity-table tbody tr").count(), 30);
  assert.match(await page.locator("#activity-coverage").textContent(), /No historical backfill/);
  const activity = (await api("/api/admin/analytics?days=3", operator.token)).data.activity;
  assert.equal(activity.totals.lens_created, 3);
  assert.equal(activity.totals.lens_deleted, 1);
  assert.equal(activity.totals.lens_reported, 1);
  await page.locator("#analytics-days").fill("3");
  await page.locator("#analytics-load").click();
  await page.waitForFunction(() => document.querySelectorAll("#activity-table tbody tr").length === 3);
  await page.screenshot({ path: join(artifacts, "insights-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.screenshot({ path: join(artifacts, "insights-mobile.png"), fullPage: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await page.locator("#refresh-btn").evaluate(element => getComputedStyle(element).transitionDuration), "0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Logout", exact: true }).click();
  assert.equal(await page.locator("#lens-detail").textContent(), "");
  assert.equal(await page.locator("#activity-table").textContent(), "");
  assert.equal(await page.getByLabel("Handle", { exact: true }).isVisible(), true);
  assert.deepEqual(errors, []);
  console.log("Operator console HTTP/browser acceptance passed: context, SVG geometry, escaping, explicit source loading, cancel, review retry, mobile layout, diagnostics filters and navigation, deletion, audit, restart persistence, revoke and logout.");
} finally {
  await browser?.close(); await stop();
  // The fixture is generated inside the OS temporary directory for this run only.
  rmSync(fixture, { recursive: true, force: true, maxRetries: 5 });
}
