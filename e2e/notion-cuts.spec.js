import { test, expect } from "@playwright/test";
import { PHONE, newOnPhone } from "./phone-steps.js";

// A big canvas saved to Notion in small, numbered images, and opened again as one canvas or as images. The server is a stand-in.
const PARENT = { id: "11111111-2222-3333-4444-555555555555", title: "Engineering", url: "https://www.notion.so/eng", parent: { type: "workspace" } };
const NAMES = ["Clients", "Sign in", "Catalog", "Orders", "Payments", "Delivery"];
const MAP_BLOCK = "a".repeat(32);

async function standIn(page) {
  const state = { assets: new Map(), snapshot: null, livePage: null, picture: null };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const json = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "/api/auth/me") return json({ authenticated: true, user: { id: "u1", email: "dev@example.com", name: "Dev" }, role: "free", plan: "free" });
    if (path === "/api/auth/csrf") return json({ token: "csrf-e2e", headerName: "X-XSRF-TOKEN", parameterName: "_csrf" });
    if (path === "/api/notion/status") return json({ configured: true, connected: true, workspaceName: "Acme", imageWarningLimitBytes: 5 * 1024 * 1024, activeJobs: 0 });
    if (path === "/api/notion/targets" || path === "/api/notion/history") return json([]);
    if (path === "/api/notion/pages/recent") return json({ recentDestinations: [], recentlyEdited: [PARENT] });
    if (path === "/api/notion/assets") {
      const assetId = `00000000-0000-4000-8000-${String(state.assets.size + 1).padStart(12, "0")}`;
      state.assets.set(assetId, { bytes: request.postDataBuffer(), type: request.headers()["content-type"] });
      return json({ assetId, sha256: "x", bytes: 10, contentType: "image/png" }, 201);
    }
    if (path === "/api/notion/snapshots") { state.snapshot = JSON.parse(request.postData()); return json({ snapshotId: "snap-1", ...state.snapshot, warnings: [], stats: {} }, 201); }
    if (path.startsWith("/api/notion/publish")) return json({ jobId: "job-1", status: "SUCCESS", step: "complete", percent: 100, currentStep: 8, totalSteps: 8, documentVersion: 1, notionPageTitle: "Shop", notionPageUrl: "https://www.notion.so/new-page" });
    if (path === "/api/notion/live/page") return json(state.livePage);
    if (path === "/api/notion/live/revision") return json({ pageId: state.livePage.pageId, revision: "r1", title: state.livePage.title });
    if (path === "/api/notion/live/picture") return state.picture ? route.fulfill({ status: 200, contentType: "image/png", body: state.picture }) : json({ error: "The picture could not be read from Notion. Try again.", code: "picture_unavailable" }, 502);
    return json({ ok: true });
  });
  return state;
}

async function openShop(page, big = true, phone = false) {
  await page.goto("/?editor=1");
  if (phone) await newOnPhone(page, "infinity");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(({ names, big }) => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) { window.__skApp = fiber.stateNode; break; } fiber = fiber.return; }
    let n = 0;
    const base = (type, x, y, width, height, more) => ({ id: `e${n += 1}`, type, x, y, width, height, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid",
      roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: n, version: 1, versionNonce: n, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more });
    const text = (value, x, y, fontSize) => base("text", x, y, value.length * fontSize * 0.55, fontSize * 1.25, { text: value, originalText: value, fontSize, fontFamily: 5, textAlign: "left", verticalAlign: "top", containerId: null, lineHeight: 1.25, autoResize: true });
    const elements = (big ? names : names.slice(0, 1)).flatMap((name, i) => {
      const [x, y] = [(i % 3) * 900, Math.floor(i / 3) * 720];
      return [text(name, x, y, 40), ...[0, 1, 2].flatMap((row) => [base("rectangle", x, y + 90 + row * 170, 190, 76), text(`Box ${row}`, x + 40, y + 115 + row * 170, 20), base("rectangle", x + 430, y + 90 + row * 170, 190, 76),
        base("arrow", x + 198, y + 128 + row * 170, 224, 0, { points: [[0, 0], [224, 0]], lastCommittedPoint: null, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: "arrow", elbowed: false })])];
    });
    window.__skApp.api.updateScene({ elements });
  }, { names: NAMES, big });
  await page.waitForTimeout(300);
}
const openPanel = async (page) => {
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const panel = page.getByRole("dialog", { name: "Save to Notion" });
  await expect(panel).toBeVisible();
  return panel;
};
const save = async (panel) => {
  const place = panel.locator(".nsv-dest-crumbs");
  await expect(place).toBeVisible();
  if (!(await place.innerText()).includes("Engineering")) {
    await place.click();
    await panel.getByRole("button", { name: "Engineering", exact: true }).click();
  }
  await panel.getByRole("button", { name: "Save to Notion" }).click();
  await expect(panel.getByText("Published to Notion")).toBeVisible({ timeout: 30_000 });
};
const pngSize = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
const headings = (markdown) => markdown.split("\n").filter((line) => line.startsWith("## "));

test("a big canvas goes out as a map and small images in order, and opens again as one canvas", async ({ page }) => {
  const server = await standIn(page);
  await openShop(page);
  const panel = await openPanel(page);
  await expect(panel.getByRole("radio", { name: /6 small images/ })).toBeChecked();
  await expect(panel.locator(".nsv-way-sheet img").first()).toBeVisible();
  await save(panel);

  const { canvases, markdown } = server.snapshot;
  expect(canvases.map((c) => c.name)).toEqual(["Map of the 6 images", "1 of 6", "2 of 6", "3 of 6", "4 of 6", "5 of 6", "6 of 6"]);
  expect(canvases.every((c) => c.status === "INCLUDED")).toBe(true);
  expect(canvases.map((c) => Boolean(c.editUrl))).toEqual([true, false, false, false, false, false, false]);
  expect(headings(markdown)).toEqual(NAMES.map((name, i) => `## ${i + 1}. ${name}`));
  expect([...markdown.matchAll(/sketchizi-canvas\n(\S+)/g)].map((m) => m[1])).toEqual(canvases.map((c) => c.canvasId));
  const pictures = canvases.map((c) => server.assets.get(c.assetId));
  expect(pictures[0].type).toBe("image/png");
  expect(pngSize(pictures[0].bytes)[0]).toBe(2000);
  for (const picture of pictures.slice(1)) { const [width] = pngSize(picture.bytes); expect(width).toBeGreaterThan(1300); expect(width).toBeLessThan(2000); }
  await panel.getByRole("button", { name: "Done" }).click();

  // The same page, opened from Notion.
  const before = await page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => [e.id, e.type, e.x, e.y, e.text || ""]));
  server.picture = pictures[0].bytes;
  const markdownBack = `![Map of the 6 images · Edit in Sketchizi](https://files.example.test/map.png?X=1#sketchizi-block=${MAP_BLOCK})\n\n## 1. Clients\n\nwords`;
  server.livePage = { pageId: PARENT.id, title: "Shop", url: PARENT.url, markdown: markdownBack, base: { title: "Shop", segments: [], revision: "r1" } };
  const fromNotion = async () => {
    await page.locator(".desktop-app-workspace-trigger").first().click();
    await page.getByRole("button", { name: "Open a Notion page" }).click();
    await page.getByRole("option", { name: /Engineering|Shop/ }).first().click();
    const question = page.getByRole("dialog", { name: "Shop" });
    await expect(question.getByText("This page holds a canvas saved as 6 images")).toBeVisible();
    return question;
  };
  let question = await fromNotion();
  await question.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("tab", { selected: true })).toContainText("Shop");
  await expect.poll(() => page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) break; fiber = fiber.return; }
    return fiber.stateNode.scene.getNonDeletedElements().map((e) => [e.id, e.type, e.x, e.y, e.text || ""]);
  })).toEqual(before);

  // When the drawing cannot be read, the images still open, and it says why.
  server.picture = null;
  question = await fromNotion();
  await expect(question.getByText(/could not be read from Notion.*opens as images/)).toBeVisible();
  await expect(question.getByRole("radio", { name: /One canvas/ })).toBeDisabled();
  await question.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator(".mdt-root")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Heading 2" })).toHaveText("1. Clients");
});

test("the rectangles can be changed on the canvas, and the next save keeps them", async ({ page }) => {
  const server = await standIn(page);
  await openShop(page);
  const before = await page.evaluate(() => { const s = window.__skApp.api.getAppState(); return [s.scrollX, s.scrollY, s.zoom.value, window.__skApp.scene.getNonDeletedElements().length]; });
  let panel = await openPanel(page);
  await panel.getByRole("button", { name: "Adjust" }).click();
  const editor = page.getByRole("dialog", { name: "Divide the canvas into images" });
  const rects = editor.locator(".cuts-rect");
  const names = () => editor.locator(".cuts-head > span").allInnerTexts();
  await expect(rects).toHaveCount(6);
  expect(await names()).toEqual(NAMES);

  // Another place in the order.
  await editor.getByRole("button", { name: "Image 6, change its place" }).click();
  await editor.getByRole("textbox").fill("1");
  await page.keyboard.press("Enter");
  expect(await names()).toEqual(["Delivery", "Clients", "Sign in", "Catalog", "Orders", "Payments"]);

  // Move, resize, undo, remove: the drawing under it stays as it is.
  const first = await rects.nth(1).boundingBox();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down(); await page.mouse.move(first.x + first.width / 2 + 30, first.y + first.height / 2 + 20, { steps: 4 }); await page.mouse.up();
  const moved = await rects.nth(1).boundingBox();
  expect(Math.round(moved.x - first.x)).toBe(30); expect(Math.round(moved.width)).toBe(Math.round(first.width));
  await page.keyboard.press("Control+z");
  expect(Math.round((await rects.nth(1).boundingBox()).x)).toBe(Math.round(first.x));
  await page.mouse.move(first.x + first.width / 2, first.y + 1);
  await page.mouse.down(); await page.mouse.move(first.x + first.width / 2, first.y + 21, { steps: 4 }); await page.mouse.up();
  expect(Math.round(first.height - (await rects.nth(1).boundingBox()).height)).toBe(20);
  await page.keyboard.press("Delete");
  await expect(rects).toHaveCount(5);
  await expect(editor.locator(".cuts-note")).toContainText("outside the rectangles");

  // Draw one where it was.
  await editor.getByRole("button", { name: "Rectangle" }).click();
  await page.mouse.move(first.x + 2, first.y + 2);
  await page.mouse.down(); await page.mouse.move(first.x + first.width - 2, first.y + first.height - 2, { steps: 5 }); await page.mouse.up();
  await expect(rects).toHaveCount(6);
  expect((await names())[5]).toBe("Clients");
  await page.keyboard.press("r"); // no tool of the canvas answers
  await editor.getByRole("button", { name: "Done" }).click();

  panel = page.getByRole("dialog", { name: "Save to Notion" });
  await expect(panel.getByRole("radio", { name: /6 small images/ })).toBeChecked();
  await save(panel);
  expect(headings(server.snapshot.markdown)).toEqual(["## 1. Delivery", "## 2. Sign in", "## 3. Catalog", "## 4. Orders", "## 5. Payments", "## 6. Clients"]);
  expect(await page.evaluate(() => { const s = window.__skApp.api.getAppState(); return [s.scrollX, s.scrollY, s.zoom.value, window.__skApp.scene.getNonDeletedElements().length]; })).toEqual(before);

  await panel.getByRole("button", { name: "Save again" }).click();
  await panel.getByRole("button", { name: "Adjust" }).click();
  expect((await names())[0]).toBe("Delivery");
  // Fewer and more, by itself again; Escape leaves without changing anything.
  await editor.getByRole("button", { name: "Divide again" }).click();
  expect(await names()).toEqual(NAMES);
  await editor.getByRole("button", { name: "More images" }).click();
  await expect(rects).toHaveCount(7);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await panel.getByRole("radio", { name: /One image/ }).check({ force: true });
  await save(panel);
  expect(server.snapshot.canvases).toHaveLength(1);
  expect(headings(server.snapshot.markdown)).toEqual([]);
});

test("an image pulled over others takes them in: the numbers, the names and the count follow", async ({ page }) => {
  const server = await standIn(page);
  await openShop(page);
  const panel = await openPanel(page);
  await panel.getByRole("button", { name: "Adjust" }).click();
  const editor = page.getByRole("dialog", { name: "Divide the canvas into images" });
  const rects = editor.locator(".cuts-rect");
  const count = editor.locator(".cuts-count output");
  await expect(rects).toHaveCount(6);
  const [first, second] = [await rects.nth(0).boundingBox(), await rects.nth(1).boundingBox()];
  const pull = async (from, to) => { await page.mouse.move(from, first.y + first.height / 2); await page.mouse.down(); await page.mouse.move(to, first.y + first.height / 2, { steps: 6 }); await page.mouse.up(); };
  const end = second.x + second.width + 2;
  await pull(first.x + first.width - 1, end);
  await expect(rects).toHaveCount(5);
  await expect(count).toHaveText("5 images");
  expect(await editor.locator("button.cuts-number").allInnerTexts()).toEqual(["1", "2", "3", "4", "5"]);
  expect((await editor.locator(".cuts-head > span").allInnerTexts()).slice(1)).toEqual(NAMES.slice(2));
  await expect(editor.locator(".cuts-note")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cuts-joined.png` });
  await pull(end, first.x + first.width); // pulled back, it returns
  await expect(rects).toHaveCount(6);
  await page.keyboard.press("Control+z");
  await expect(rects).toHaveCount(5);
  await editor.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByRole("radio", { name: /5 small images/ })).toBeChecked();
  await save(panel);
  expect(server.snapshot.canvases).toHaveLength(6);
  expect(headings(server.snapshot.markdown)).toHaveLength(5);
});

test("a small canvas is saved as before, without a question", async ({ page }) => {
  const server = await standIn(page);
  await openShop(page, false);
  const panel = await openPanel(page);
  await expect(panel.getByText("This canvas is big")).toHaveCount(0);
  await save(panel);
  expect(server.snapshot.canvases).toHaveLength(1);
});

test.describe("on a phone", () => {
  test.use({ ...PHONE, serviceWorkers: "block" });
  test("the rectangles can be changed by touch, and nothing lies over their bar", async ({ page }) => {
    await standIn(page);
    await openShop(page, true, true);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("sketchizi:notion-publish")));
    const panel = page.getByRole("dialog", { name: "Save to Notion" });
    await panel.getByRole("button", { name: "Adjust" }).tap();
    const editor = page.getByRole("dialog", { name: "Divide the canvas into images" });
    await expect(editor.locator(".cuts-rect")).toHaveCount(6);
    const bar = await editor.locator(".cuts-bar").boundingBox();
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(page.viewportSize().width);
    await editor.getByRole("button", { name: "Image 2, change its place" }).tap();
    await editor.getByRole("button", { name: "Remove image 2" }).tap();
    await expect(editor.locator(".cuts-rect")).toHaveCount(5);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cuts-phone.png` });
    await editor.getByRole("button", { name: "Done" }).tap();
    await expect(panel.getByRole("radio", { name: /5 small images/ })).toBeChecked();
  });
});
