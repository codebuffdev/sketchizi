import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Drawings inside a Markdown page: they open the canvas over the page, are saved with it and leave it as pictures.
const START = "First line\n\nLast line";
const textOf = (doc) => doc.extensions.sketchiziWorkspace.markdownDoc.text;
const drawingsOf = (text) => text.match(/drawing:-?\d+_-?\d+/g) || [];
const live = (doc) => doc.elements.filter((element) => !element.isDeleted);
const pageDoc = (text, elements = []) => ({ elements, appState: {}, files: {}, metadata: {}, format: "excalidraw", extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { schema: 1, title: "Notes", text } } } });

async function open(tab, doc = pageDoc(START)) {
  const server = { rev: 3, doc };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await tab.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/workspace/diagrams/d1") {
      if (request.method() === "GET") return json(route, { id: "d1", projectId: "p1", name: "Notes", format: "excalidraw", revision: server.rev, document: server.doc });
      if (request.method() === "PUT") {
        if (String(request.headers()["if-match"]).replace(/\D/g, "") !== String(server.rev)) return json(route, { error: "conflict", code: "revision_conflict" }, 409);
        server.rev += 1; server.doc = request.postDataJSON();
      }
      return json(route, { id: "d1", revision: server.rev });
    }
    return json(route, path.startsWith("/api/workspace") ? { projects: [], diagrams: [] } : {});
  });
  tab.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  await tab.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(tab.getByText("Last line").first()).toBeVisible({ timeout: 20_000 });
  return server;
}
const line = (tab, text) => tab.locator(".mdb[contenteditable=true], .mdb [contenteditable=true]").filter({ hasText: text }).first();
const bar = (tab) => tab.getByRole("toolbar", { name: "Drawing in this page" });
const done = async (tab) => { await bar(tab).getByRole("button", { name: "Done" }).click(); await expect(bar(tab)).toHaveCount(0); };
async function stroke(tab, x = 500, y = 380) {
  await tab.mouse.move(x, y); await tab.mouse.down();
  for (let step = 1; step <= 12; step += 1) await tab.mouse.move(x + step * 14, y + Math.sin(step / 2) * 50);
  await tab.mouse.up();
  await tab.waitForTimeout(150);
}
async function addDrawing(tab, after = "Last line") {
  await line(tab, after).click();
  await tab.keyboard.press("End");
  await tab.getByRole("button", { name: "Draw", exact: true }).first().click();
  await expect(bar(tab)).toBeVisible();
  await tab.waitForTimeout(250);
}

test("a drawing is made on the page, saved with it, and is there after a reload", async ({ page: tab }) => {
  const server = await open(tab);
  await line(tab, "Last line").click();
  await tab.keyboard.press("End"); await tab.keyboard.press("Enter");
  await tab.keyboard.type("/draw"); await tab.keyboard.press("Enter");
  await expect(bar(tab)).toBeVisible();
  await tab.waitForTimeout(250);
  await stroke(tab); await stroke(tab, 500, 520);
  await done(tab);
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
  await expect(tab.locator(".mdb-drawing")).toBeFocused();
  await expect.poll(() => live(server.doc).length).toBe(2);
  expect(drawingsOf(textOf(server.doc))).toHaveLength(1);
  expect(textOf(server.doc)).toContain("Last line");
  await tab.waitForTimeout(800); // the tab itself is written to this browser
  await tab.goto("/?editor=1");
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible({ timeout: 20_000 });
  await tab.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible({ timeout: 20_000 });
});

test("Select all, Delete and Undo stay inside the open drawing", async ({ page: tab }) => {
  const server = await open(tab);
  await addDrawing(tab, "First line"); await stroke(tab); await done(tab);
  await addDrawing(tab); await stroke(tab); await stroke(tab, 500, 520);
  await tab.keyboard.press("Control+a"); await tab.waitForTimeout(150); await tab.keyboard.press("Delete");
  await expect.poll(() => live(server.doc).length).toBe(1);
  for (let step = 0; step < 6; step += 1) await tab.keyboard.press("Control+z");
  await done(tab); // everything is undone, so the empty drawing goes
  await expect(tab.locator(".mdb-drawing")).toHaveCount(1);
  await expect.poll(() => live(server.doc).length).toBe(1);
  await expect.poll(() => drawingsOf(textOf(server.doc)).length).toBe(1);
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
});

test("Escape first leaves the tool and the selection, then the drawing; deleting it on the page can be undone", async ({ page: tab }) => {
  await open(tab);
  await addDrawing(tab); await stroke(tab);
  await tab.keyboard.press("Escape");
  await expect(bar(tab)).toBeVisible();
  for (let step = 0; step < 3 && await bar(tab).count(); step += 1) { await tab.keyboard.press("Escape"); await tab.waitForTimeout(200); }
  await expect(bar(tab)).toHaveCount(0);
  await tab.locator(".mdb-drawing-body").dblclick();
  await expect(bar(tab)).toContainText("Drawing in Notes");
  await done(tab);
  await tab.getByRole("button", { name: "Delete drawing" }).click();
  await expect(tab.locator(".mdb-drawing")).toHaveCount(0);
  await tab.locator(".mdt-dock").getByRole("button", { name: "More" }).click();
  await tab.getByRole("menuitem", { name: "Undo", exact: true }).click();
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
});

test("two computers can draw on the same page", async ({ page: tab }) => {
  const server = await open(tab);
  await addDrawing(tab); await stroke(tab); await done(tab);
  await expect.poll(() => live(server.doc).length).toBe(1);
  await tab.waitForTimeout(1200);
  const theirs = { ...live(server.doc)[0], id: "from-elsewhere", x: 5 * 40_000, y: 5 * 40_000, index: "a9" };
  server.rev += 1;
  server.doc = pageDoc(textOf(server.doc).replace("First line", "First line\n\n```sketchizi-diagram\ndrawing:5_5\n```"), [...server.doc.elements, theirs]);
  await tab.locator(".mdb-drawing").focus(); await tab.keyboard.press("Enter");
  await expect(bar(tab)).toBeVisible();
  await tab.waitForTimeout(250);
  await tab.keyboard.press("p"); await stroke(tab, 500, 560); await done(tab);
  await expect.poll(() => live(server.doc).length, { timeout: 15_000 }).toBe(3);
  expect(drawingsOf(textOf(server.doc))).toHaveLength(2);
  await expect(tab.locator(".mdb-drawing-picture svg")).toHaveCount(2);
});

test("a downloaded page holds its drawings as pictures", async ({ page: tab }) => {
  await open(tab);
  await addDrawing(tab); await stroke(tab); await done(tab);
  await tab.getByLabel("Drawing caption").fill("Plan [A]");
  const save = async (name) => {
    await tab.locator(".mdt-dock").getByRole("button", { name: "More" }).click();
    await tab.getByRole("menuitem", { name: /^Download/ }).click();
    const [file] = await Promise.all([tab.waitForEvent("download"), tab.getByRole("menuitem", { name }).click()]);
    return readFileSync(await file.path(), "utf8");
  };
  const markdown = await save(/^Markdown/);
  expect(markdown).toMatch(/!\[Plan \\\[A\\\]\]\(data:image\/png;base64,/);
  expect(markdown).not.toContain("sketchizi-diagram");
  const html = await save(/HTML/i);
  expect(html).toContain('<figure class="diagram"><img src="data:image/svg+xml');
  expect(html).not.toContain("drawing:");
});

test("a page opened from a file has its drawings", async ({ page: tab }) => {
  await tab.addInitScript(() => { delete window.showOpenFilePicker; });
  await open(tab);
  const box = { id: "box", type: "rectangle", x: 3 * 40_000, y: 4 * 40_000, width: 160, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: "a0" };
  const { elements, extensions } = pageDoc("From a file\n\n```sketchizi-diagram\ndrawing:3_4\n```\n\nEnd", [box]);
  const file = { type: "sketchizi", formatVersion: 1, metadata: {}, extensions, diagram: { type: "excalidraw", version: 2, elements, appState: {}, files: {} } };
  await tab.getByRole("button", { name: "Create new tab" }).click();
  const chooser = tab.waitForEvent("filechooser");
  await tab.getByRole("menuitem", { name: /This computer/ }).click();
  await (await chooser).setFiles({ name: "Plan.sketchizi", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(tab.getByText("From a file").first()).toBeVisible();
  await expect(tab.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
  await tab.locator(".mdb-drawing-body").dblclick();
  await expect(bar(tab)).toBeVisible();
  await tab.waitForTimeout(300);
  await tab.keyboard.press("p"); await stroke(tab, 300, 300);
  await done(tab);
  await expect.poll(() => tab.locator(".mdb-drawing-picture svg path").count()).toBeGreaterThan(1);
});

test("scrolling moves the open drawing and never jumps to another one", async ({ page: tab }) => {
  await open(tab);
  await addDrawing(tab, "First line"); await stroke(tab); await done(tab);
  await addDrawing(tab);
  await tab.mouse.move(700, 450);
  for (let step = 0; step < 4; step += 1) { await tab.mouse.wheel(0, 60); await tab.waitForTimeout(80); }
  await tab.waitForTimeout(900);
  await stroke(tab); await done(tab);
  await expect(tab.locator(".mdb-drawing-picture svg")).toHaveCount(2); // drawn here, not onto the other one
});

test("the bar sits in the row of the tabs, and goes below them only when there is no room", async ({ page: tab }) => {
  await open(tab);
  await addDrawing(tab);
  const place = async () => ({ bar: await bar(tab).boundingBox(), tabs: await tab.locator(".canvas-tabs-bar").boundingBox() });
  const wide = await place();
  expect(Math.abs(wide.bar.y - wide.tabs.y)).toBeLessThan(2);
  expect(wide.bar.x).toBeGreaterThan(wide.tabs.x + wide.tabs.width);
  await tab.setViewportSize({ width: 390, height: 780 });
  await expect.poll(async () => { const { bar: box, tabs } = await place(); return box.y >= tabs.y + tabs.height && box.x >= 0 && box.x + box.width <= 390; }).toBe(true);
  await tab.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => Math.abs((await place()).bar.y - wide.tabs.y)).toBeLessThan(2);
  await stroke(tab); await done(tab);
});

test("the minimap shows the lines of a drawing, and follows a change to it", async ({ page: tab }) => {
  await open(tab);
  // How much is painted where the drawing is, in the miniature of the page.
  const painted = () => tab.evaluate(() => {
    const canvas = document.querySelector(".mdt-minimap-canvas"), editor = document.querySelector(".mdt-editor");
    const box = document.querySelector(".mdb-drawing-picture").getBoundingClientRect();
    const scale = canvas.height / editor.scrollHeight, top = (box.top - editor.getBoundingClientRect().top + editor.scrollTop) * scale;
    const { data } = canvas.getContext("2d").getImageData(0, Math.ceil(top) + 1, canvas.width, Math.max(1, Math.floor(box.height * scale) - 2));
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 60) count += 1;
    return count;
  });
  await addDrawing(tab); await stroke(tab); await done(tab);
  await expect.poll(painted).toBeGreaterThan(5);
  const before = await painted();
  await tab.locator(".mdb-drawing-body").dblclick();
  await tab.keyboard.press("p"); await stroke(tab, 60); await done(tab);
  await expect.poll(painted).toBeGreaterThan(before);
});

test("a template goes into the page's drawing, and Escape in the list does not leave the drawing", async ({ page }) => {
  const server = await open(page);
  await addDrawing(page);
  const templates = async () => { await page.locator('[data-slot="more"]').click(); await page.locator('.sketchizi-tool-sidebar-child[data-tool="templates"]').click(); await expect(page.locator(".templates-screen")).toBeVisible(); };
  await templates();
  await page.keyboard.press("Escape");
  await expect(page.locator(".templates-screen")).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
  await templates();
  await expect(page.getByRole("button", { name: "This drawing" })).toHaveAttribute("aria-pressed", "true");
  await page.locator(".templates-screen").getByRole("button", { name: "Flowchart", exact: true }).click();
  await expect(page.getByText("Flowchart added to this drawing")).toBeVisible();
  await done(page);
  await expect.poll(() => live(server.doc).length, { timeout: 20_000 }).toBeGreaterThan(5);
  const [address] = drawingsOf(textOf(server.doc)), [column, row] = address.match(/-?\d+/g).map(Number);
  expect(live(server.doc).every((element) => Math.abs(element.x - column * 40_000) < 5000 && Math.abs(element.y - row * 40_000) < 5000)).toBe(true);
});
