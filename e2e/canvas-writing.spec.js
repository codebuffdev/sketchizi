import { expect, test } from "@playwright/test";

/** Ordinary drawing work on the infinity canvas: writing, copying, the right-click menu and fitting the view. */
const app = (page) => page.evaluate(() => {
  const node = document.querySelector(".excalidraw");
  let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
  while (fiber && !window.__skApp) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) window.__skApp = fiber.stateNode; fiber = fiber.return; }
});
const scene = (page, type) => page.evaluate((type) => window.__skApp.scene.getNonDeletedElements().filter((e) => e.type === type).map((e) => ({ x: e.x, y: e.y, width: e.width, height: e.height, text: e.text, originalText: e.originalText, containerId: e.containerId, points: e.points?.length })), type);
const state = (page) => page.evaluate(() => { const { scrollX, scrollY, zoom, selectedElementIds } = window.__skApp.state; return { scrollX, scrollY, zoom: zoom.value, selected: Object.keys(selectedElementIds).length }; });
const away = async (page) => { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); };
const draw = async (page, key, x, y, x2, y2) => {
  await page.keyboard.press(key);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 }); await page.mouse.move(x2, y2, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(150); await away(page);
};
const editor = (page) => page.locator(".excalidraw-wysiwyg");
const menu = (page) => page.locator(".context-menu");

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await app(page);
});

test("writing past the right and the bottom edge moves the canvas, not the page under it", async ({ page }) => {
  const scrolled = () => page.evaluate(() => { const box = document.querySelector(".excalidraw-container"); return [box.scrollLeft, box.scrollTop]; });
  await page.mouse.dblclick(1000, 400);
  await expect(editor(page)).toHaveCount(1);
  await page.keyboard.type("This is a normal sentence about the login service and how the token is checked");
  await expect.poll(async () => (await state(page)).scrollX).toBeLessThan(-200);
  await expect.poll(scrolled).toEqual([0, 0]);
  await away(page);
  expect((await scene(page, "text"))[0].text).toContain("token is checked");
  await page.mouse.dblclick(300, 690);
  await expect(editor(page)).toHaveCount(1);
  for (let n = 0; n < 6; n += 1) { await page.keyboard.type(`line ${n}`); await page.keyboard.press("Enter"); }
  await expect.poll(async () => (await state(page)).scrollY).toBeLessThan(-60);
  await expect.poll(scrolled).toEqual([0, 0]);
});

test("a long name wraps in its box and leaves the next one free", async ({ page }) => {
  const long = "Customer orders service that also talks to the payment provider and sends mail";
  await draw(page, "r", 250, 250, 420, 340);
  await draw(page, "r", 560, 250, 730, 340);
  await page.mouse.click(335, 252);
  await expect(page.locator(".sk-write-hint")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toHaveCount(1);
  await page.keyboard.type(long);
  await away(page);
  const [box] = await scene(page, "rectangle"), [label] = await scene(page, "text");
  expect(box.width).toBe(280);
  expect(label.originalText).toBe(long);
  expect(label.text.split("\n").length).toBeGreaterThan(2);
  expect(label.width).toBeLessThan(box.width);
  expect(label.height).toBeLessThan(box.height);
  await page.mouse.click(645, 252); // the key is known now
  await expect(page.locator(".sk-shape-measurement").first()).toBeVisible();
  await expect(page.locator(".sk-write-hint")).toHaveCount(0);
});

test("shapes stay where they are while a long text is written in them", async ({ page }) => {
  await draw(page, "o", 500, 350, 670, 440);
  await page.mouse.dblclick(585, 395);
  await expect(editor(page)).toHaveCount(1);
  await page.keyboard.type("Orders service that talks to the payment provider and sends mail");
  await away(page);
  await page.waitForTimeout(300);
  const [shape] = await scene(page, "ellipse"), [label] = await scene(page, "text");
  expect(shape.x + shape.width / 2).toBeCloseTo(585, 0);
  expect(shape.y + shape.height / 2).toBeCloseTo(395, 0);
  expect(label.height).toBeLessThan(shape.height * 0.75);
});

test("the right-click menu lies on top, and Escape, the arrow keys and shortcuts work in it", async ({ page }) => {
  await draw(page, "r", 250, 250, 420, 340);
  await page.mouse.click(335, 252, { button: "right" });
  await expect(menu(page)).toBeVisible();
  await expect(page.locator(".sk-shape-measurements")).toBeHidden();
  const last = menu(page).getByRole("button", { name: /^Delete/ });
  expect(await last.evaluate((row) => { const r = row.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((part) => row.contains(document.elementFromPoint(r.left + r.width * part, r.top + r.height / 2))); })).toBe(true);
  await expect(menu(page).getByText("Add to library")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  expect((await state(page)).selected).toBe(1);
  await page.mouse.click(335, 252, { button: "right" });
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("Enter");
  await expect.poll(async () => (await scene(page, "rectangle")).length).toBe(0);
  await expect(editor(page)).toHaveCount(0);
  await page.mouse.click(700, 500, { button: "right" });
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("t");
  await expect(menu(page)).toHaveCount(0);
});

test("fitting one small box does not zoom in past 100%", async ({ page }) => {
  await draw(page, "r", 250, 250, 420, 340);
  await page.keyboard.press("f");
  await expect.poll(async () => (await state(page)).scrollX).not.toBe(0);
  await page.waitForTimeout(600);
  expect((await state(page)).zoom).toBe(1);
});

test("a double-click on the middle of an arrow writes on it; pulling its line bends it", async ({ page }) => {
  await draw(page, "r", 250, 250, 420, 340);
  await draw(page, "r", 560, 250, 730, 340);
  await draw(page, "a", 422, 295, 558, 295);
  await page.mouse.dblclick(490, 295);
  await expect(editor(page)).toHaveCount(1);
  await page.keyboard.type("calls");
  await away(page);
  expect((await scene(page, "text"))[0].text).toBe("calls");
  expect((await scene(page, "arrow"))[0].points).toBe(2);
  await page.mouse.click(440, 295);
  await expect(page.locator(".sk-arrow-handle").first()).toBeVisible();
  await expect(page.locator(".sk-arrow-handle-mid")).toHaveCount(0); // it would lie on the words
  const x = 530, y = 295;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 60, { steps: 6 }); await page.mouse.up();
  expect((await scene(page, "arrow"))[0].points).toBe(3);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page, "arrow"))[0].points).toBe(2);
});

test("Ctrl+D puts copies side by side, and repeats a step made by hand", async ({ page }) => {
  await draw(page, "r", 250, 200, 420, 290);
  await page.mouse.click(335, 202);
  await page.keyboard.press("Control+d");
  await expect.poll(async () => (await scene(page, "rectangle")).map((e) => Math.round(e.x))).toEqual([250, 460]);
  await page.mouse.move(545, 201); await page.mouse.down(); await page.mouse.move(600, 300, { steps: 6 }); await page.mouse.move(545, 341, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const [first, second] = await scene(page, "rectangle");
  await page.keyboard.press("Control+d");
  await expect.poll(async () => (await scene(page, "rectangle")).length).toBe(3);
  const third = (await scene(page, "rectangle"))[2];
  expect(third.x - second.x).toBeCloseTo(second.x - first.x, 3);
  expect(third.y - second.y).toBeCloseTo(second.y - first.y, 3);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page, "rectangle")).length).toBe(2);
});

const paste = async (page, text, keys = "Control+v") => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), text);
  await page.keyboard.press(keys);
};

test("labels of the selected shape lie under open menus, and beside an arrow", async ({ page }) => {
  await draw(page, "r", 900, 110, 1050, 190);
  await page.mouse.click(930, 111);
  await expect(page.locator(".sk-shape-measurement")).toHaveCount(2);
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await expect(page.getByText("Work together, live")).toBeVisible();
  const layer = (selector) => page.locator(selector).first().evaluate((node) => { let z = 0; for (let n = node; n; n = n.parentElement) z = Number(getComputedStyle(n).zIndex) || z; return z; });
  expect(await layer(".sk-shape-measurements")).toBeLessThan(await layer(".ob-share-panel"));
  await away(page);
  await draw(page, "a", 975, 192, 975, 400);
  await page.mouse.click(930, 111);
  const label = await page.locator(".sk-shape-measurement-width").boundingBox();
  expect(label.x > 977 || label.x + label.width < 973).toBe(true);
});

test("a box held at the edge takes the canvas along", async ({ page }) => {
  await draw(page, "r", 1000, 300, 1150, 380);
  await page.mouse.move(1050, 301); await page.mouse.down();
  await page.mouse.move(1200, 350, { steps: 6 }); await page.mouse.move(1355, 350, { steps: 6 });
  await expect.poll(async () => (await state(page)).scrollX).toBeLessThan(-250);
  await page.mouse.move(700, 350, { steps: 6 });
  await page.waitForTimeout(100);
  const rest = (await state(page)).scrollX;
  await page.waitForTimeout(300);
  expect((await state(page)).scrollX).toBe(rest);
  await page.mouse.up();
  const [box] = await scene(page, "rectangle");
  expect(box.x + rest).toBeGreaterThan(630); expect(box.x + rest).toBeLessThan(670); // still under the pointer
  await page.keyboard.press("Control+z");
  await expect.poll(async () => Math.round((await scene(page, "rectangle"))[0].x)).toBe(1000);
});

test("Ctrl+F finds words on the canvas and Ctrl+K finds them too", async ({ page }) => {
  await draw(page, "r", 300, 250, 450, 330);
  await page.mouse.dblclick(375, 290);
  await page.keyboard.type("Ledger API"); await away(page);
  await page.mouse.move(700, 400);
  for (let n = 0; n < 6; n += 1) await page.mouse.wheel(0, 500);
  await page.keyboard.press("Control+f");
  const list = page.getByRole("listbox", { name: "Commands" });
  await expect(page.getByPlaceholder("Find on this canvas")).toBeFocused();
  await page.keyboard.type("api");
  await expect(list.getByRole("option")).toHaveText([/Ledger API\s*Box/]);
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect.poll(async () => Math.abs((await state(page)).scrollY)).toBeLessThan(400);
  expect((await state(page)).selected).toBe(1);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("ledger");
  await expect(list.getByRole("option", { name: /Ledger API/ })).toBeVisible();
});

test("arranged boxes leave room for their arrows", async ({ page }) => {
  await draw(page, "r", 200, 200, 350, 280); await draw(page, "r", 500, 330, 650, 410);
  await draw(page, "a", 352, 240, 498, 370);
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Align & Arrange" }).click();
  await page.getByText("Horizontal line").click();
  await expect.poll(async () => { const [a, b] = (await scene(page, "rectangle")).sort((p, q) => p.x - q.x); return Math.round(b.x - a.x - a.width); }).toBe(96);
});

test("pasted lines stay one text; Ctrl+Shift+V puts each on its own", async ({ page }) => {
  await page.mouse.click(700, 300);
  await paste(page, "First line\nSecond line\n\nLast line");
  await expect.poll(async () => (await scene(page, "text")).map(({ text }) => text)).toEqual(["First line\nSecond line\n\nLast line"]);
  await expect(page.locator(".Toast")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page, "text")).length).toBe(0);
  await paste(page, "First line\nSecond line\n\nLast line", "Control+Shift+V");
  await expect.poll(async () => (await scene(page, "text")).map(({ text }) => text)).toEqual(["First line", "Second line", "Last line"]);
  expect(new Set((await scene(page, "text")).map(({ x }) => Math.round(x))).size).toBe(1);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page, "text")).length).toBe(0);
});

test("Ctrl+Shift+L only locks; Ctrl+Shift+K opens the links", async ({ page }) => {
  await draw(page, "r", 400, 250, 550, 330);
  await page.mouse.click(430, 251);
  await page.keyboard.press("Control+Shift+l");
  await expect.poll(() => page.evaluate(() => window.__skApp.scene.getNonDeletedElements()[0].locked)).toBe(true);
  await expect(page.getByRole("dialog", { name: "Link to" })).toHaveCount(0);
  await page.keyboard.press("Control+Shift+k");
  await expect(page.getByRole("dialog", { name: "Link to" })).toBeVisible();
});

test("the writing hint shows for one box, not for a box with its arrow", async ({ page }) => {
  await draw(page, "r", 400, 250, 550, 330); await draw(page, "a", 552, 290, 800, 290);
  await page.mouse.click(430, 251);
  await expect(page.locator(".sk-write-hint")).toBeVisible();
  await page.keyboard.press("Control+a");
  await expect(page.locator(".sk-write-hint")).toHaveCount(0);
});

test("numbers from a spreadsheet become a table, and Mermaid still a diagram", async ({ page }) => {
  await page.mouse.click(700, 300);
  await paste(page, "graph TD\n  A[Web] --> B[API]");
  await expect.poll(async () => (await scene(page, "rectangle")).length, { timeout: 15_000 }).toBe(2);
  await paste(page, "Month\tUsers\nJan\t10\nFeb\t24\nMar\t31");
  await expect.poll(() => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => e.customData?.sketchiziTable?.rows).filter(Boolean)))
    .toEqual([[["Month", "Users"], ["Jan", "10"], ["Feb", "24"], ["Mar", "31"]]]);
  await expect(page.locator(".Modal, .Dialog")).toHaveCount(0);
});

test("pasting works in a fresh tab, over its cards, after a menu and with the pointer on a bar", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const count = () => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().length);
  const fresh = async () => { await page.evaluate(() => { window.__skApp = null; }); await app(page); };
  await page.evaluate(() => navigator.clipboard.writeText("first words"));
  await page.keyboard.press("Control+v");
  await expect.poll(count).toBe(1);
  await draw(page, "r", 300, 250, 450, 330);
  await page.mouse.click(301, 290);
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await state(page)).selected).toBe(1);
  await page.keyboard.press("Control+c");
  await page.mouse.move(700, 18);
  await page.keyboard.press("Control+v");
  await expect.poll(count).toBe(3);
  await page.locator('[aria-label*="ew tab"]').first().click();
  await page.getByText("Infinity", { exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "What are you drawing?" })).toBeVisible();
  await fresh();
  await expect.poll(count).toBe(0);
  const card = await page.getByRole("button", { name: /^Process flow/ }).boundingBox();
  await page.mouse.move(card.x + 50, card.y + 50);
  await page.keyboard.press("Control+v");
  await expect.poll(() => scene(page, "rectangle").then((all) => all.map(({ width }) => Math.round(width)))).toEqual([150]);
  await expect(page.getByRole("heading", { name: "What are you drawing?" })).toHaveCount(0);
});

test("words pasted in the search field stay out of the drawing", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("orders"));
  await page.keyboard.press("Control+k");
  const field = page.locator(".sketchizi-command-palette-overlay input");
  await field.fill("");
  await page.keyboard.press("Control+v");
  await expect(field).toHaveValue("orders");
  await page.waitForTimeout(500);
  expect(await scene(page, "text")).toHaveLength(0);
});

test("a box with text shows only its own size, and no mark stays behind a pulled arrow end", async ({ page }) => {
  await draw(page, "r", 300, 250, 450, 330);
  await page.mouse.dblclick(375, 290);
  await page.keyboard.type("Web"); await away(page);
  await page.mouse.click(301, 290);
  const labels = page.locator(".sk-shape-measurement, .sketchizi-text-size-indicator");
  await expect(labels).toHaveText(["3.97 cm", "2.12 cm"]);
  await away(page);
  await draw(page, "a", 600, 300, 800, 300);
  await page.mouse.click(700, 300);
  await page.mouse.move(800, 300); await page.mouse.down(); await page.mouse.move(850, 480, { steps: 8 });
  expect(await page.evaluate(() => { const { segmentMidPointHoveredCoords, hoverPointIndex } = window.__skApp.state.selectedLinearElement; return [segmentMidPointHoveredCoords, hoverPointIndex]; })).toEqual([null, -1]);
  await page.mouse.up();
  expect((await scene(page, "arrow"))[0].points).toBe(2);
});

test("the open map follows to another tab and back, and moves the view of that tab", async ({ page }) => {
  const map = page.locator(".sk-map-canvas");
  const picture = () => map.evaluate((canvas) => canvas.toDataURL());
  const fresh = async () => { await page.evaluate(() => { window.__skApp = null; }); await app(page); };
  await draw(page, "r", 300, 200, 450, 280);
  await draw(page, "r", 900, 500, 1050, 580);
  await page.keyboard.press("m");
  await expect(map).toBeVisible();
  await page.waitForTimeout(400);
  const first = await picture();
  await page.locator('[aria-label*="ew tab"]').first().click();
  await page.getByText("Infinity", { exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "What are you drawing?" })).toBeVisible();
  await expect(page.locator(".sk-map-empty")).toBeVisible();
  await page.waitForTimeout(400);
  await fresh();
  await page.keyboard.press("o"); // without Escape, which closes the map
  await page.mouse.move(600, 300); await page.mouse.down(); await page.mouse.move(700, 400, { steps: 5 }); await page.mouse.up();
  await expect(page.locator(".sk-map-empty")).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await picture()).not.toBe(first);
  const before = await state(page), box = await map.boundingBox();
  await page.mouse.click(box.x + 15, box.y + 15);
  await expect.poll(async () => (await state(page)).scrollX).not.toBe(before.scrollX);
  await page.getByRole("tab", { name: /Canvas 1/ }).first().click();
  await page.mouse.move(600, 650);
  await expect.poll(picture).toBe(first);
});
