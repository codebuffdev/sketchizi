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

test("a double-click on the middle of an arrow writes on it; pulling its dot bends it", async ({ page }) => {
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
  const dot = await page.locator(".sk-arrow-handle-mid").first().boundingBox();
  const x = dot.x + dot.width / 2, y = dot.y + dot.height / 2;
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
