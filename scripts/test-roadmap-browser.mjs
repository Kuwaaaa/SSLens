import { chromium } from "../tools/art-director/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, copyFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const fixture = mkdtempSync(join(tmpdir(), "lumen-roadmap-browser-"));
let browser, child;
try {
  copyFileSync(join(root, "docs/roadmap.html"), join(fixture, "roadmap.html"));
  copyFileSync(join(root, "docs/roadmap-thread.html"), join(fixture, "roadmap-thread.html"));
  const code = `
    import {copyFileSync, mkdirSync, writeFileSync} from "node:fs";
    import {join} from "node:path";
    import {createRoadmapStore} from ${JSON.stringify(join(root, "apps/roadmap-studio/src/roadmap/store.ts"))};
    import {createRoadmapHandler} from ${JSON.stringify(join(root, "apps/roadmap-studio/src/http.ts"))};
    const store=createRoadmapStore(${JSON.stringify(fixture)});
    for(const [id,status] of [["first","now"],["second","now"],["third","planned"],["archived","now"]]) {
      store.create({id,title:id==="third"?"Roadmap Image Viewer Drawing Annotations":"Same title",status,summary:id==="first"?"Short summary.":"Long overview. ".repeat(25),phase:"An unusually long phase name ".repeat(5),why:id,scope:["Included"],outOfScope:["Excluded"],resumePoint:"Resume here",links:[{label:"Design",href:"https://example.com/"}]});
    }
    store.create({id:"browser-first",title:"Browser first",status:"now",summary:"First detail",currentStage:"Current implementation",resumePoint:"Working on the review surface.",nextActions:["Finish keyboard acceptance"],stages:[{id:"design",title:"Approved design",status:"done"},{id:"implementation",title:"Current implementation",status:"now"},{id:"acceptance",title:"Browser acceptance",status:"planned"}],acceptanceCriteria:[{id:"overview",statement:"Feature overview is available",evidenceIds:[]}],watch:{contracts:["browser-contract"]},links:[{label:"Design note",href:"./roadmap/features/browser-first/design.md"}],images:[{src:"./roadmap/features/browser-first/assets/fixture.png",alt:"Fixture screenshot",caption:"Zoom and pan fixture"}]});
    store.create({id:"browser-second",title:"Browser second",status:"now",summary:"Second detail",dependencies:["browser-contract"]});
    store.create({id:"browser-history",title:"Browser history",status:"shipped",summary:"Historical iteration coverage"});
    store.createIteration("browser-history", {id:"iteration-history",title:"Browser shipped iteration",status:"shipped",progress:100,goal:"Verify completed iterations stay in detail",acceptanceCriteria:["Homepage remains compact"]});
    store.createIteration("browser-first", {id:"iteration-browser",title:"Browser review iteration",status:"ongoing",progress:60,goal:"Verify the productized review surface",acceptanceCriteria:[{id:"markdown",statement:"Markdown is rendered safely",evidenceIds:[]},{id:"handoffs",statement:"Handoffs are visible",evidenceIds:[]}]});
    store.createIteration("browser-first", {id:"iteration-browser-v1",title:"Browser initial release",status:"shipped",progress:100,goal:"Ship the first browser surface",acceptanceCriteria:[{id:"workspace",statement:"Feature workspace opens",evidenceIds:[]}]});
    writeFileSync(join(${JSON.stringify(fixture)}, "roadmap", "features", "browser-first", "note.md"), "# Browser feature note\\n\\nRendered Markdown paragraph.\\n\\n- First note item\\n- Second note item\\n\\n<script>alert(\'unsafe\')</script>\\n", "utf8");
    writeFileSync(join(${JSON.stringify(fixture)}, "roadmap", "features", "browser-first", "design.md"), "# Design reference\\n\\nReferenced Markdown paragraph.\\n\\n- Reference item\\n", "utf8");
    mkdirSync(join(${JSON.stringify(fixture)}, "roadmap", "features", "browser-first", "assets"), {recursive:true});
    copyFileSync(${JSON.stringify(join(root, "docs/roadmap/features/operator-console/assets/report-context-desktop.png"))}, join(${JSON.stringify(fixture)}, "roadmap", "features", "browser-first", "assets", "fixture.png"));
    const thread=store.createThread({id:"thread-browser",primaryFocus:{featureId:"browser-first",iterationId:"iteration-browser",objective:"Verify Thread workspace"},scope:{primaryPaths:["apps/extension/src/first.ts"],observedPaths:["apps/extension/src/shared.ts"],changedPaths:[]}});
    store.createChangeset({id:"changeset-browser",threadId:thread.id,source:{featureId:"browser-first",iterationId:"iteration-browser"},repository:{workingTree:"clean"},scope:{primaryPaths:[],observedPaths:[],changedPaths:["apps/extension/src/first.ts"],changedContracts:["browser-contract"]},summary:"Browser workspace change",status:"verified"});
    store.createHandoff({id:"handoff-browser",threadId:thread.id,changesetIds:["changeset-browser"],primaryFocus:{featureId:"browser-first",iterationId:"iteration-browser"},repository:{workingTree:"clean"},completedForPrimaryFocus:["Seed browser acceptance fixture"],discoveredOutsidePrimaryFocus:["Review surface is cross-feature"],continueFrom:["Review the next iteration"],decisionsToPreserve:["Keep Thread as a soft boundary"],verification:[{command:"bun test",status:"passed"}],blockers:[]});
    store.archive("archived");
    const handler=createRoadmapHandler(store,${JSON.stringify(fixture)});
    const realHandler=createRoadmapHandler(createRoadmapStore(${JSON.stringify(join(root, "docs"))}),${JSON.stringify(join(root, "docs"))});
    const server=Bun.serve({hostname:"127.0.0.1",port:0,fetch:req=>new URL(req.url).pathname.startsWith("/real/") ? realHandler(new Request(req.url.replace("/real/","/"),req)) : new URL(req.url).pathname.startsWith("/static/") ? (new URL(req.url).pathname.startsWith("/static/api/") ? new Response("missing",{status:404}) : handler(new Request(req.url.replace("/static/","/"),req))) : handler(req)});
    console.log(server.port);
  `;
  child = spawn("bun", ["-e", code], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let buffer = "";
  const port = await new Promise((resolvePort, reject) => {
    child.stdout.on("data", chunk => { buffer += chunk; if (buffer.includes("\n")) resolvePort(Number(buffer.trim())); });
    child.once("exit", status => reject(new Error(`Fixture server exited: ${status}`)));
    setTimeout(() => reject(new Error("Fixture server startup timed out")), 15000).unref();
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  for (const mode of ["api", "static"]) {
    // Force overview fallback and static detail loading, not only static HTML serving.
    if (mode === "static") await page.route(/\/api\/roadmap(?:\?.*)?$/, route => route.fulfill({ status: 404, body: "missing" }));
    await page.goto(`http://127.0.0.1:${port}/${mode === "static" ? "static/" : ""}roadmap.html`);
    await page.waitForSelector(".feature");
    assert.equal(await page.locator(".feature").count(), 6, "archives excluded");
    assert.equal(await page.locator(".feature-workspace:not([hidden])").count(), 0, "workspace starts closed");
    if (mode === "api") {
      const handoffPanel = page.locator(".handoff-panel");
      await handoffPanel.waitFor();
      assert.ok((await handoffPanel.innerText()).includes("browser-first"), "homepage exposes recent handoffs");
      assert.ok((await handoffPanel.innerText()).includes("Review the next iteration"), "homepage exposes handoff continuation context");
    }
    const browserCard = page.locator('article.feature[data-feature-id="browser-first"]');
    assert.match(await browserCard.innerText(), /iteration-browser|Browser review iteration/, "feature card exposes active iteration summary");
    assert.equal(await browserCard.locator(".iteration-progress").count(), 0, "feature cards do not show iteration progress bars");
    assert.equal(await browserCard.locator("[role=progressbar]").count(), 1, "feature cards retain one feature progress bar");
    assert.equal(await browserCard.locator("[data-feature-review]").count(), 0, "review actions are kept inside the detail workspace");
    assert.equal(await browserCard.locator("[data-feature-details]").count(), 0, "cards no longer expose a separate details button");
    assert.doesNotMatch(await browserCard.innerText(), /Open details/i, "cards do not expose an Open details action");
    if (mode === "api") {
      const busPanel = page.locator(".bus-panel");
      assert.equal(await busPanel.locator("[data-bus-panel-body]").getAttribute("hidden"), "", "bus panel starts collapsed");
      await page.locator("[data-open-bus-request]").click();
      await page.locator("#bus-request-overlay:not([hidden])").waitFor();
      assert.equal(await page.locator("#bus-request-form [name=targetFeatureId] option[value=__project__]").count(), 1, "bus form supports project-wide requests");
      await page.locator("#bus-request-form [name=title]").fill("Review shared roadmap direction");
      await page.locator("#bus-request-form [name=body]").fill("Check cross-feature impact.");
      await page.locator("#bus-request-form button[type=submit]").click();
      await page.locator("[data-toggle-bus-panel]").click();
      await page.waitForFunction(() => document.querySelector(".bus-panel")?.innerText.includes("Review shared roadmap direction"));
      assert.equal(await page.locator("[data-bus-panel-body]").getAttribute("hidden"), null, "bus panel expands on demand");
      await page.locator("[data-toggle-bus-panel]").click();
    }
    const historyCard = page.locator('article.feature[data-feature-id="browser-history"]');
    assert.equal(await page.locator(".feature-open-hint").count(), 0, "feature cards do not show an Open details hint");
    assert.equal(await historyCard.locator(".iteration-summary").count(), 0, "feature cards hide completed iteration summaries");
    assert.equal(await historyCard.locator("[role=progressbar]").count(), 1, "feature cards retain one feature progress bar");
    assert.equal(await page.locator(".feature .priority-normal").count(), 0, "default priority adds no label to cards");
    if (mode === "api") {
      for (const [id, priority] of [["first", "urgent"], ["second", "high"], ["third", "low"]]) {
        const response = await page.request.patch(`http://127.0.0.1:${port}/api/roadmap/features/${id}`, { data: { priority } });
        assert.ok(response.ok());
      }
      await page.locator('[data-feature-id="second"] .priority-high').waitFor({ timeout: 12000 });
      assert.equal(await page.locator('[data-feature-id="first"] [aria-label="Urgent priority"]').count(), 1);
      assert.equal(await page.locator('[data-feature-id="third"] [aria-label="Low priority"]').count(), 1);
      assert.equal(await page.locator('[data-feature-id="browser-first"] .priority-badge').count(), 0);
      await page.waitForFunction(() => document.querySelector('.status-now')?.dataset.featureId === "second");
    }
    const boxes = await page.locator(".feature").evaluateAll(cards => cards.map(card => ({ width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height })));
    assert.ok(Math.max(...boxes.map(b => b.width)) - Math.min(...boxes.map(b => b.width)) < 1, "widths match across lanes");
    assert.ok(Math.max(...boxes.map(b => b.height)) - Math.min(...boxes.map(b => b.height)) < 1, "collapsed heights match");
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      const layouts = await page.locator(".feature").evaluateAll(cards => cards.map(card => {
        const rect = selector => { const box = card.querySelector(selector).getBoundingClientRect(); return { left: box.left, top: box.top, bottom: box.bottom }; };
        return { title: card.dataset.featureId, badge: rect(".feature-badges"), heading: rect("h3"), phase: rect(".phase"), summary: rect(".summary"), iteration: rect(".card-iteration-slot"), stage: rect(".feature-stage"), progress: rect(".progress-wrap"), footer: rect(".feature-footer"), bottom: card.getBoundingClientRect().bottom };
      }));
      const flagsFit = await page.locator(".feature-title-row").evaluateAll(rows => rows.every(row => {
        const flag = row.querySelector(".priority-badge");
        if (!flag) return true;
        return row.querySelector("h3").getBoundingClientRect().right <= flag.getBoundingClientRect().left;
      }));
      assert.ok(flagsFit, `${mode}/${width}: priority icons do not overlap titles`);
      for (const layout of layouts) {
        const label = `${mode}/${width}/${layout.title}`;
        assert.ok(Math.abs(layout.badge.left - layout.heading.left) < 1, `${label}: badge and title share the left edge`);
        const regions = [layout.badge, layout.heading, layout.phase, layout.summary, layout.iteration, layout.stage, layout.progress, layout.footer];
        for (let index = 1; index < regions.length; index++) assert.ok(regions[index - 1].bottom <= regions[index].top + 0.5, `${label}: content regions ${index - 1} and ${index} do not overlap`);
        assert.ok(layout.footer.bottom <= layout.bottom - 10, `${label}: footer remains inside the card`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (mode === "api") {
      mkdirSync(join(root, "tmp-shots"), { recursive: true });
      await page.screenshot({ path: join(root, "tmp-shots/roadmap-priority-flags.png"), fullPage: true });
    }
    for (const id of ["first", "second", "browser-first"]) {
      const card = page.locator(`article.feature[data-feature-id="${id}"]`);
      const trigger = card;
      await trigger.click();
      await page.locator(".feature-workspace:not([hidden])").waitFor();
      await page.locator("#workspace-content .workspace-section").first().waitFor();
      if (["first", "second"].includes(id)) assert.ok((await page.locator("#workspace-content").innerText()).includes(id), "same-title details use identity");
      for (const section of ["Execution", "Scope", "Out of scope", "Updates", "References"]) assert.ok((await page.locator("#workspace-content").textContent()).includes(section));
      if (id === "browser-first") {
        const workspaceText = await page.locator("#workspace-content").innerText();
        assert.match(workspaceText, /Overview/, "feature workspace exposes the Overview view by default");
        const overviewSection = page.locator("#workspace-content .workspace-section").filter({ hasText: "Overview" }).first();
        assert.equal(await overviewSection.count(), 1, "Overview is a distinct workspace section");
        assert.ok(await overviewSection.isVisible(), "Overview is visible in the default workspace view");
        const overviewPanelDefault = page.locator('[data-workspace-tab-panel="overview"]');
        const organizationTab = page.getByRole("tab", { name: "Organization", exact: true });
        const organizationPanel = page.locator('[data-workspace-tab-panel="organization"]');
        assert.deepEqual(await page.getByRole("tab").allTextContents(), ["Overview", "Organization", "Feature review"], "workspace exposes three peer tabs in both modes");
        assert.equal(await overviewPanelDefault.locator(".workspace-section > h4").first().textContent(), "Stages", "stages lead the default detail view");
        assert.deepEqual(await overviewPanelDefault.locator(".stage-status").allTextContents(), ["done", "now", "planned"], "completed, current and remaining stages stay expanded");
        assert.match(await overviewPanelDefault.locator('.stage[aria-current="step"]').innerText(), /Current implementation/, "the current stage is identified accessibly");
        assert.equal(await overviewPanelDefault.locator("[data-organization]").count(), 0, "organization does not occupy the overview");
        assert.equal(await organizationPanel.getAttribute("hidden"), "", "organization starts hidden");
        assert.equal(await organizationTab.getAttribute("aria-selected"), "false");
        const executionHeadings = await overviewPanelDefault.locator(".workspace-section").filter({ has: page.getByRole("heading", { name: "Execution", exact: true }) }).locator("h4").allTextContents();
        assert.deepEqual(executionHeadings.slice(0, 3), ["Execution", "Next actions", "Iterations"], "next actions precede iteration history");
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 900 });
          const stageLayout = await overviewPanelDefault.locator(".stages").evaluate(element => {
            const stages = element.getBoundingClientRect(), scroll = element.closest(".workspace-scroll");
            const bounds = scroll.getBoundingClientRect();
            return { visible: stages.top >= bounds.top && stages.bottom <= bounds.bottom, overflow: scroll.scrollWidth > scroll.clientWidth + 1, scrollTop: scroll.scrollTop };
          });
          assert.ok(stageLayout.visible, `${mode}/${width}: stages are visible on opening without scrolling`);
          assert.equal(stageLayout.overflow, false, `${mode}/${width}: workspace has no horizontal overflow`);
          assert.equal(stageLayout.scrollTop, 0, `${mode}/${width}: the workspace opens at the top`);
          if (mode === "api") await page.screenshot({ path: join(root, `tmp-shots/roadmap-feature-stages-${width}.png`) });
        }
        await page.setViewportSize({ width: 1440, height: 1000 });
        await organizationTab.focus();
        await page.keyboard.press("Enter");
        assert.equal(await organizationTab.getAttribute("aria-selected"), "true", "organization can be opened with the keyboard");
        assert.ok(await organizationPanel.locator("[data-organization]").isVisible(), "organization content is available in its own panel");
        assert.equal(await overviewPanelDefault.getAttribute("hidden"), "", "organization hides the overview");
        await organizationPanel.getByRole("button", { name: "Back to Overview" }).click();
        assert.equal(await overviewPanelDefault.getAttribute("hidden"), null, "organization can return to the default view");
        assert.equal(await organizationPanel.getAttribute("hidden"), "");
        await organizationTab.click();
        await page.locator(".workspace-scroll").evaluate(element => { element.scrollTop = element.scrollHeight; });
        await page.locator("#workspace-close").click();
        await page.locator("#feature-workspace").waitFor({ state: "hidden" });
        await card.click();
        await overviewPanelDefault.locator(".stages").waitFor();
        assert.equal(await page.getByRole("tab", { name: "Overview", exact: true }).getAttribute("aria-selected"), "true", "reopening the same feature returns to Overview");
        assert.equal(await page.locator(".workspace-scroll").evaluate(element => element.scrollTop), 0, "reopening the same feature restores the first stages to the top");
        if (mode === "api") {
          assert.match(workspaceText, /Feature review/, "feature workspace exposes the Feature review view");
          const overviewTab = page.locator('[data-workspace-tab="overview"]').first();
          const reviewTab = page.locator('[data-workspace-tab="review"]').first();
          const overviewPanel = page.locator('[data-workspace-tab-panel="overview"]');
          const reviewPanel = page.locator('[data-workspace-tab-panel="review"]');
          assert.equal(await overviewTab.getAttribute("aria-selected"), "true", "Overview tab is selected by default");
          assert.equal(await reviewTab.getAttribute("aria-selected"), "false", "Feature review tab is not selected by default");
          assert.equal(await overviewPanel.getAttribute("hidden"), null, "Overview panel is visible by default");
          assert.equal(await reviewPanel.getAttribute("hidden"), "", "Feature review panel is hidden by default");
          assert.equal(await page.locator("[data-feature-priority]").count(), 1, "Feature review exposes priority controls");
          assert.equal(await page.locator("[data-acceptance-policy]").count(), 1, "Feature review exposes acceptance policy controls");
          assert.equal(await page.locator("[data-note-form]").count(), 1, "Feature review exposes human note controls");
          assert.equal(await page.locator("[data-open-feature-bus-request]").count(), 1, "Feature review exposes collaboration request controls");
          assert.equal(await page.locator('[data-feature-priority]:visible').count(), 0, "review controls are hidden before opening Feature review");
          const workspaceHeightBeforeReview = await page.locator(".feature-workspace-dialog").evaluate(element => element.getBoundingClientRect().height);
          await reviewTab.click();
          await page.waitForFunction(() => document.querySelector('[data-workspace-tab="review"]')?.getAttribute("aria-selected") === "true" && document.querySelector('[data-workspace-tab-panel="review"]')?.hidden === false);
          const workspaceHeightAfterReview = await page.locator(".feature-workspace-dialog").evaluate(element => element.getBoundingClientRect().height);
          assert.ok(Math.abs(workspaceHeightAfterReview - workspaceHeightBeforeReview) < 1, "switching to Feature review keeps the workspace height stable");
          assert.equal(await reviewTab.getAttribute("aria-selected"), "true", "Feature review tab becomes selected");
          assert.equal(await overviewTab.getAttribute("aria-selected"), "false", "Overview tab is deselected after switching");
          assert.equal(await reviewPanel.getAttribute("hidden"), null, "Feature review panel becomes visible");
          assert.ok(await page.locator("[data-feature-priority]").isVisible(), "Feature review priority control is visible after switching");
          assert.ok(await page.locator("[data-acceptance-policy]").isVisible(), "Feature review acceptance policy control is visible after switching");
          await page.locator("[data-acceptance-policy]").selectOption("handoff-required");
          await page.waitForFunction(() => document.querySelector('[data-acceptance-policy]')?.value === "handoff-required" && document.querySelector("#feature-review-panel")?.textContent.includes("4 acceptance items still uncovered"));
          assert.ok(await page.locator("[data-note-form]").isVisible(), "Feature review note control is visible after switching");
          await page.locator("[data-feature-priority]").selectOption("high");
          await page.waitForFunction(() => document.querySelector('[data-feature-id="browser-first"] .priority-high') && document.querySelector('[data-workspace-tab="review"]')?.getAttribute("aria-selected") === "true" && document.querySelector('[data-feature-priority]')?.value === "high");
          const noteBody = page.locator('[data-note-form] textarea');
          await noteBody.fill("Unfinished human review");
          await page.locator("[data-toggle-bus-panel]").evaluate(button => button.click());
          const external = await page.request.patch(`http://127.0.0.1:${port}/api/roadmap/features/first`, { data: { summary: "Updated by another client" } });
          assert.ok(external.ok());
          await page.waitForFunction(() => document.querySelector('.status-now')?.dataset.featureId === "first" && document.querySelector('[data-feature-id="first"] .summary')?.textContent === "Updated by another client", { timeout: 12000 });
          assert.equal(await noteBody.inputValue(), "Unfinished human review", "background refresh preserves unfinished review input");
          assert.equal(await page.locator('[data-workspace-tab="review"]').getAttribute("aria-selected"), "true");
          assert.equal(await page.locator('[data-toggle-bus-panel]').getAttribute("aria-expanded"), "true", "background refresh preserves bus expansion");
          await noteBody.fill("");
          assert.ok(await page.locator("[data-open-feature-bus-request]").isVisible(), "Feature review collaboration control is visible after switching");
          await page.locator('[data-workspace-tab-panel="review"] [data-workspace-tab="overview"]').click();
          await page.waitForFunction(() => document.querySelector('[data-workspace-tab="overview"]')?.getAttribute("aria-selected") === "true" && document.querySelector('[data-workspace-tab-panel="overview"]')?.hidden === false);
          assert.equal(await overviewTab.getAttribute("aria-selected"), "true", "Overview tab is selected after returning");
          assert.equal(await reviewTab.getAttribute("aria-selected"), "false", "Feature review tab is deselected after returning");
          assert.equal(await overviewPanel.getAttribute("hidden"), null, "Overview panel is visible after returning");
          assert.equal(await reviewPanel.getAttribute("hidden"), "", "Feature review panel is hidden after returning");
        }
        const imageButton = page.locator("[data-open-image]");
        assert.equal(await imageButton.count(), 1, "feature workspace exposes screenshot viewer");
        await imageButton.click();
        await page.locator("#image-lightbox.is-open").waitFor();
        await page.waitForFunction(() => document.querySelector("#image-lightbox-image")?.naturalWidth > 0);
        const fitTransform = await page.evaluate(() => window.getComputedStyle(document.querySelector("#image-lightbox-image")).transform);
        assert.notEqual(fitTransform, "none", "screenshot fits the viewing stage by default");
        const centered = await page.evaluate(() => {
          const stage = document.querySelector("[data-image-stage]").getBoundingClientRect();
          const image = document.querySelector("#image-lightbox-image").getBoundingClientRect();
          return { stageCenterX: stage.left + stage.width / 2, stageCenterY: stage.top + stage.height / 2, imageCenterX: image.left + image.width / 2, imageCenterY: image.top + image.height / 2 };
        });
        assert.ok(Math.abs(centered.imageCenterX - centered.stageCenterX) < 1, "screenshot is centered on the detail overlay horizontally");
        assert.ok(Math.abs(centered.imageCenterY - centered.stageCenterY) < 1, "screenshot is centered on the detail overlay vertically");
        assert.equal(await page.locator(".image-lightbox-toolbar").count(), 0, "screenshot viewer has no visible toolbar UI");
        await page.locator("[data-image-stage]").hover();
        await page.mouse.wheel(0, -300);
        const wheelTransform = await page.evaluate(() => window.getComputedStyle(document.querySelector("#image-lightbox-image")).transform);
        assert.notEqual(wheelTransform, fitTransform, "mouse wheel zooms the screenshot");
        await page.mouse.move(500, 450); await page.mouse.down({ button: "right" }); await page.mouse.move(530, 475); await page.mouse.up({ button: "right" });
        const draggedTransform = await page.evaluate(() => window.getComputedStyle(document.querySelector("#image-lightbox-image")).transform);
        assert.notEqual(draggedTransform, wheelTransform, "right-dragging pans the screenshot");
        assert.match(await page.locator("#image-lightbox-caption").textContent(), /Zoom and pan fixture/, "image caption remains visible in viewer");
        assert.match(await page.locator("#image-annotation-status").textContent(), /right-drag/, "viewer explains right-drag panning");
        assert.equal(await page.locator("#image-annotation-toolbar[hidden]").count(), 1, "annotation tools remain hidden in default viewer mode");
        await page.locator("[data-image-stage]").focus();
        await page.keyboard.press("a");
        await page.locator("#image-annotation-toolbar:not([hidden])").waitFor();
        assert.match(await page.locator("#image-annotation-status").textContent(), /Annotating/, "annotation mode is announced");
        const drawingBounds = await page.locator("#image-annotation-canvas").boundingBox();
        assert.ok(drawingBounds && drawingBounds.width > 0 && drawingBounds.height > 0, "annotation canvas follows the transformed image");
        await page.mouse.move(drawingBounds.x + drawingBounds.width * .35, drawingBounds.y + drawingBounds.height * .35);
        await page.mouse.down();
        await page.mouse.move(drawingBounds.x + drawingBounds.width * .62, drawingBounds.y + drawingBounds.height * .55, {steps: 8});
        await page.mouse.up();
        assert.equal(await page.evaluate(() => { const canvas = document.querySelector("#image-annotation-canvas"); const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data; return data.some((value, index) => index % 4 === 3 && value > 0); }), true, "pointer drawing creates visible annotation pixels");
        await page.locator('[data-annotation-action="undo"]').click();
        assert.equal(await page.evaluate(() => { const canvas = document.querySelector("#image-annotation-canvas"); const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data; return data.some((value, index) => index % 4 === 3 && value > 0); }), false, "undo removes the annotation stroke");
        await page.locator('[data-annotation-action="redo"]').click();
        await page.locator('[data-annotation-action="clear"]').click();
        await page.locator('[data-annotation-action="done"]').click();
        await page.waitForFunction(() => document.querySelector("#image-annotation-toolbar")?.hidden === true);
        await page.locator("[data-image-stage]").click({position: {x: 12, y: 12}});
        await page.waitForFunction(() => document.querySelector("#image-lightbox")?.hidden === true);
        assert.equal(await page.locator("#image-lightbox.is-open").count(), 0, "clicking empty viewer space closes the screenshot viewer");
        await imageButton.click();
        await page.locator("#image-lightbox.is-open").waitFor();
        await page.keyboard.press("a");
        await page.locator("#image-annotation-toolbar:not([hidden])").waitFor();
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector("#image-annotation-toolbar")?.hidden === true);
        assert.equal(await page.locator("#image-lightbox.is-open").count(), 1, "Escape first exits annotation mode");
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector("#image-lightbox")?.hidden === true);
        assert.equal(await page.locator("[data-open-markdown]").count(), 1, "feature workspace exposes Markdown reader");
        await page.locator("[data-open-markdown]").click();
        await page.locator("#markdown-reader.is-open").waitFor();
        assert.equal(await page.locator("#markdown-reader-content .markdown-doc h1").count(), 1, "Markdown heading is rendered as a heading");
        assert.equal(await page.locator("#markdown-reader-content .markdown-doc ul li").count(), 2, "Markdown list is rendered as list items");
        assert.equal(await page.locator("#markdown-reader-content .markdown-doc script").count(), 0, "raw script is not inserted into the document");
        await page.locator("#markdown-reader-close").click();
        await page.waitForFunction(() => !document.querySelector("#markdown-reader")?.classList.contains("is-open"));
        const reference = page.locator('[data-open-markdown-reference][data-reference-label="Design note"]');
        assert.equal(await reference.count(), 1, "Markdown references use the workspace reader");
        const urlBeforeReference = page.url();
        await reference.click();
        await page.locator("#markdown-reader.is-open").waitFor();
        assert.equal(page.url(), urlBeforeReference, "reading a reference stays in the current workspace");
        assert.equal(await page.locator("#markdown-reader-title").textContent(), "Design note");
        assert.equal(await page.locator("#markdown-reader-content .markdown-doc h1").textContent(), "Design reference");
        assert.equal(await page.locator("#markdown-reader-content .markdown-doc ul li").count(), 1, "reference Markdown list is rendered");
        await page.locator("#markdown-reader-close").click();
        await page.waitForFunction(() => !document.querySelector("#markdown-reader")?.classList.contains("is-open"));
        assert.equal(await reference.isDisabled(), false, "reference links can be opened again after closing the reader");
        await reference.click();
        await page.locator("#markdown-reader.is-open").waitFor();
        assert.equal(await page.locator("#markdown-reader-title").textContent(), "Design note", "reference can be reopened");
        await page.locator("#markdown-reader-close").click();
        await page.waitForFunction(() => !document.querySelector("#markdown-reader")?.classList.contains("is-open"));
        const workspaceWidth = await page.locator(".feature-workspace-dialog").evaluate(element => element.getBoundingClientRect().width);
        assert.ok(workspaceWidth > 920, "feature workspace uses the expanded desktop width");
        const backUrl = page.url();
        await page.locator("[data-open-markdown]").click();
        await page.locator("#markdown-reader.is-open").waitFor();
        await page.goBack();
        await page.waitForFunction(() => !document.querySelector("#markdown-reader")?.classList.contains("is-open"));
        assert.equal(page.url(), backUrl, "browser back exits the Markdown reader without leaving the workspace");
        assert.equal(await page.locator("#feature-workspace:not([hidden])").count(), 1, "browser back keeps the feature workspace open");
        assert.match(await page.locator("#workspace-content").innerText(), /iteration-browser|Browser review iteration/, "feature workspace exposes iteration context");
        assert.equal(await page.locator("#workspace-content [role=progressbar]").count(), 1, "feature workspace exposes only the active iteration progress bar");
      }
      const cardBox = await card.boundingBox(); const workspaceBox = await page.locator(".feature-workspace-dialog").boundingBox();
      assert.ok(workspaceBox.height <= (await page.evaluate(() => innerHeight)), "workspace fits viewport");
      assert.ok(cardBox.height > 0, "card has a measurable compact height");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector("#feature-workspace")?.hidden === true);
      assert.equal(await page.evaluate(() => document.activeElement?.matches("article.feature")), true, "focus returns to trigger card");
    }
    for (const [width, columns] of [[1440, 4], [1100, 3], [800, 2], [375, 1]]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.locator(".cards").first().evaluate(grid => ({
        columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        heights: [...grid.querySelectorAll(".feature")].map(card => card.getBoundingClientRect().height),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }));
      assert.equal(layout.columns, columns, `${width}px uses ${columns} columns`);
      assert.ok(Math.max(...layout.heights) - Math.min(...layout.heights) < 1, `${width}px retains aligned compact cards`);
      assert.equal(layout.overflow, false, `${width}px has no horizontal overflow`);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await page.goto(`http://127.0.0.1:${port}/roadmap-thread.html?id=thread-browser`);
  await page.waitForSelector("#workspace:not([hidden])");
  assert.equal(await page.locator("#title").textContent(), "Verify Thread workspace");
  for (const section of ["#iteration-review", "#timeline", "#handoffs", "#attentions"]) {
    assert.equal(await page.locator(section).count(), 1, `Thread workspace exposes ${section} review area`);
  }
  assert.equal(await page.locator('.review-nav a[href="#iteration-review"]').count(), 1, "iteration review navigation is available");
  assert.equal(await page.locator('.review-nav a[href="#handoffs"]').count(), 1, "handoff review navigation is available");
  assert.match(await page.locator("#iteration-review").innerText(), /iteration-browser|Browser review iteration/, "Thread workspace shows iteration summary");
  assert.equal(await page.locator(".entry").count(), 2, "changeset and project event are visible");
  assert.equal(await page.locator(".attention").count(), 1, "cross-feature attention is visible");
  await page.locator(".attention button[data-action=review]").click();
  await page.waitForFunction(() => document.querySelector(".attention .status")?.textContent?.includes("reviewing"));
  await page.evaluate(() => {
    const root = document.querySelector("#review-surface");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while (node = walker.nextNode()) {
      const index = node.nodeValue.indexOf("Verify Thread workspace");
      if (index >= 0) {
        const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + "Verify Thread workspace".length);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); return;
      }
    }
    throw new Error("review text target not found");
  });
  await page.locator("#capture-selection").click();
  assert.equal(await page.locator("#capture-selection").getAttribute("aria-describedby"), "annotation-status", "selection action describes its status");
  assert.equal(await page.locator("#annotation-status").getAttribute("role"), "status", "annotation status is announced");
  assert.equal(await page.locator("#annotation-body").getAttribute("aria-describedby"), "annotation-status", "annotation field describes validation status");

  await page.waitForFunction(() => document.querySelector("#annotation-form")?.hidden === false);
  assert.match(await page.locator("#selection-preview").innerText(), /Verify Thread workspace/);
  await page.locator("#annotation-body").fill("Clarify the next review step.");
  await page.locator("#annotation-form button[type=submit]").click();
  await page.waitForFunction(() => document.querySelector("#annotation-count")?.textContent?.includes("1 open"));
  assert.equal(await page.locator(".annotation").count(), 1, "annotation is visible after text selection and submit");
  await page.locator(".annotation button[data-annotation-status=resolved]").click();
  await page.waitForFunction(() => document.querySelector(".annotation .status")?.textContent?.includes("resolved"));
  await page.locator(".annotation button[data-annotation-status=open]").click();
  await page.waitForFunction(() => document.querySelector(".annotation .status")?.textContent?.includes("open"));
  await page.locator("#completed").fill("Verify Thread workspace");
  await page.locator("#continue-from").fill("Review the next iteration");
  await page.locator("#decisions").fill("Keep Thread as a soft boundary");
  await page.locator("#verification").fill("bun test scripts/roadmap/roadmap.test.ts");
  await page.locator("#handoff-form button[type=submit]").click();
  await page.waitForFunction(() => document.querySelector("#handoff-count")?.textContent === "1");
  assert.equal(await page.locator(".handoff").count(), 1, "handoff is visible after submit");
    // Read-only integration against the actual migrated ledger, with no writes.
  await page.goto(`http://127.0.0.1:${port}/real/roadmap.html`);
  await page.waitForSelector(".feature");
  await page.locator('[data-category-group]').selectOption('status');
  const realData = JSON.parse(readFileSync(join(root, "docs/roadmap.json"), "utf8"));
  const expectedFeatures = realData.features.filter(feature => !feature.archivedAt);
  const expectedTracks = expectedFeatures.length;
  assert.equal(await page.locator(".feature").count(), expectedTracks);
  const expectedByStatus = new Map();
  for (const feature of expectedFeatures) {
    const lane = expectedByStatus.get(feature.status) || [];
    lane.push(feature);
    expectedByStatus.set(feature.status, lane);
  }
  for (const lane of expectedByStatus.values()) lane.sort((a, b) => Date.parse(b.modifiedAt || b.updatedAt || b.lastWorkedAt || "1970-01-01") - Date.parse(a.modifiedAt || a.updatedAt || a.lastWorkedAt || "1970-01-01") || (a.order ?? 9999) - (b.order ?? 9999) || String(a.id).localeCompare(String(b.id)));
  const actualByStatus = await page.locator(".lane").evaluateAll(lanes => Object.fromEntries(lanes.map(lane => [lane.getAttribute("aria-labelledby")?.replace(/^lane-/, ""), [...lane.querySelectorAll(".feature")].map(card => card.dataset.featureId)])));
  for (const [status, lane] of expectedByStatus) assert.deepEqual(actualByStatus[status], lane.map(feature => feature.id), `${status} cards are sorted by recent update`);
  const realBoxes = await page.locator(".feature").evaluateAll(cards => cards.map(card => ({ width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height })));
  assert.ok(Math.max(...realBoxes.map(b => b.width)) - Math.min(...realBoxes.map(b => b.width)) < 1);
  assert.ok(Math.max(...realBoxes.map(b => b.height)) - Math.min(...realBoxes.map(b => b.height)) < 1);
  const actualCard = page.locator('article.feature[data-feature-id="roadmap-page"]');
  await actualCard.click();
  await page.waitForSelector("#feature-workspace:not([hidden])");
  await page.locator("#workspace-close").click();
  await page.waitForFunction(() => document.querySelector("#feature-workspace")?.hidden === true);
  await page.setViewportSize({width:375,height:900});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.setViewportSize({width:1440,height:1000});
  await page.locator("main .hero h1").click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await actualCard.scrollIntoViewIfNeeded();
  const widthBeforeOpen = await page.locator("main").evaluate(el => el.getBoundingClientRect().width);
  await actualCard.click();
  const backdrop = page.locator(".feature-workspace-backdrop");
  const blurTransition = await backdrop.evaluate(el => el.getAnimations().find(animation => animation.transitionProperty === "backdrop-filter")?.effect.getKeyframes().map(frame => frame.backdropFilter));
  assert.deepEqual(blurTransition, ["blur(0px)", "blur(5px)"], "blur gradually enters from a sharp background");
  assert.equal(await page.locator(".feature-workspace-dialog").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)", "workspace panel is opaque");
  assert.equal(await page.locator("main").evaluate(el => el.getBoundingClientRect().width), widthBeforeOpen, "scroll lock preserves layout width");
  await backdrop.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  assert.equal(await backdrop.evaluate(el => getComputedStyle(el).opacity), "1", "backdrop finishes fading in");
  assert.equal(await backdrop.evaluate(el => getComputedStyle(el).backdropFilter), "blur(5px)", "blur reaches its intended strength");
  await page.locator("#workspace-close").click();
  const blurExit = await backdrop.evaluate(el => el.getAnimations().find(animation => animation.transitionProperty === "backdrop-filter")?.effect.getKeyframes().map(frame => frame.backdropFilter));
  assert.deepEqual(blurExit, ["blur(5px)", "blur(0px)"], "blur gradually exits before hiding");
  await page.waitForFunction(() => document.querySelector("#feature-workspace")?.hidden === true);
  assert.deepEqual(errors, []);
  mkdirSync(join(root, "tmp-shots"), { recursive: true });
  await page.screenshot({ path: join(root, "tmp-shots/roadmap-verified.png"), fullPage: true });
  console.log("Roadmap browser checks passed: API/static, compact equal cards, 4/3/2/1 columns, modal feature workspace, keyboard, mobile, archives.");
} finally {
  if (browser) await browser.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, "exit"); }
  rmSync(fixture, { recursive: true, force: true });
}
