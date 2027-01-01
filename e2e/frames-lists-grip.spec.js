import { expect, test } from "@playwright/test";

// Arrows lead out of frames, empty boxes are taken by their inside, lists in boxes line up, and a paste over the cards lands in the middle.
const app = (page) => page.evaluate(() => {
  const node = [...document.querySelectorAll(".excalidraw")].find((one) => one.offsetParent);
  let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
  while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) { window.__skApp = fiber.stateNode; break; } fiber = fiber.return; }
});
const press = async (page, ...keys) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(70); } };
const drag = async (page, x, y, X, Y) => {
  await page.mouse.move(x, y); await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) await page.mouse.move(x + (X - x) * step / 8, y + (Y - y) * step / 8);
  await page.mouse.up(); await page.waitForTimeout(150);
};
const draw = async (page, key, ...at) => { await press(page, key); await drag(page, ...at); await press(page, "Escape", "Escape"); };
const all = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => ({ id: e.id, type: e.type, x: Math.round(e.x), y: Math.round(e.y), width: e.width, height: e.height, frame: e.frameId, text: e.text, align: e.textAlign })));
const chosen = (page) => page.evaluate(() => Object.keys(window.__skApp.state.selectedElementIds).length);

test.beforeEach(async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await app(page);
});

test("an arrow out of a frame is whole, also while it is drawn, and belongs to the frame again between its boxes", async ({ page }) => {
  const arrow = async () => (await all(page)).find((e) => e.type === "arrow");
  await draw(page, "Alt+Shift+f", 250, 120, 620, 440);
  await draw(page, "r", 330, 200, 430, 260); await draw(page, "r", 850, 200, 950, 260);
  expect((await all(page)).filter((e) => e.type === "rectangle").map((e) => Boolean(e.frame))).toEqual([true, false]);
  await press(page, "a");
  await page.mouse.move(432, 230); await page.mouse.down(); await page.mouse.move(600, 231, { steps: 4 }); await page.mouse.move(780, 231, { steps: 4 });
  expect((await arrow()).frame).toBeNull();
  await page.mouse.move(848, 230, { steps: 3 }); await page.mouse.up(); await press(page, "Escape", "Escape");
  await expect.poll(async () => (await arrow()).frame).toBeNull();
  await drag(page, 870, 201, 490, 341);
  await expect.poll(async () => Boolean((await arrow()).frame)).toBe(true);
  await press(page, "Control+z");
  await expect.poll(async () => (await arrow()).frame).toBeNull();
});

test("an empty box is clicked and dragged by its inside; one around other boxes stays open", async ({ page }) => {
  await draw(page, "r", 300, 150, 450, 230); await draw(page, "d", 600, 150, 750, 230);
  await page.mouse.click(375, 190); expect(await chosen(page)).toBe(1);
  await page.keyboard.down("Shift"); await page.mouse.click(675, 190); await page.keyboard.up("Shift");
  await expect.poll(() => chosen(page)).toBe(2);
  await page.mouse.click(1000, 600); await expect.poll(() => chosen(page)).toBe(0);
  await page.mouse.click(605, 155); expect(await chosen(page)).toBe(0); // beside the diamond
  await drag(page, 375, 190, 375, 260);
  expect((await all(page))[0].y).toBeGreaterThan(200);
  await press(page, "Control+z"); expect((await all(page))[0].y).toBe(150);
  await press(page, "Escape");
  await draw(page, "r", 250, 380, 800, 620); await draw(page, "r", 320, 440, 420, 500);
  await page.mouse.click(700, 580); expect(await chosen(page)).toBe(0);
  await drag(page, 280, 400, 500, 560); expect(await chosen(page)).toBe(1);
});

test("a list in a box lines up and stays where it was written; a marker is not doubled", async ({ page }) => {
  await draw(page, "r", 300, 250, 600, 400);
  await page.mouse.dblclick(450, 325);
  const editor = page.locator('.excalidraw-textEditorContainer [contenteditable="true"], .excalidraw-textEditorContainer textarea:not([data-sk-rich-editor])').first();
  await expect(editor).toBeVisible();
  await page.keyboard.type("- pay"); await press(page, "Enter");
  await page.keyboard.type("- send the receipt");
  await page.waitForTimeout(400);
  const written = await editor.boundingBox();
  expect(await editor.evaluate((node) => { const { x, y } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(x + 20, y + 10)); })).toBe(true);
  await press(page, "Escape", "Escape");
  const text = (await all(page)).find((e) => e.type === "text");
  expect([text.text, text.align]).toEqual(["● pay\n● send the receipt", "left"]);
  expect(Math.abs(text.x - written.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(text.x + text.width / 2 - 450)).toBeLessThanOrEqual(2);
  await draw(page, "r", 800, 250, 1000, 350);
  await page.mouse.dblclick(900, 300); await expect(editor).toBeVisible(); await page.keyboard.type("one");
  await page.locator('[aria-label^="List"]').first().click();
  await page.locator('[aria-label="Bullets"]').first().click();
  await expect.poll(async () => { const { text: words, align } = (await all(page)).filter((e) => e.type === "text").at(-1); return [words, align]; }).toEqual(["● one", "left"]);
});

test("pasted over the cards of a new canvas, things land in the middle", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await draw(page, "r", 300, 250, 450, 330);
  await press(page, "Control+a", "Control+c");
  await page.locator('[aria-label*="ew tab"]').first().click();
  await page.getByText("Infinity", { exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "What are you drawing?" })).toBeVisible();
  await page.waitForTimeout(600); await app(page);
  const card = await page.getByRole("button", { name: /^Process flow/ }).boundingBox();
  await page.mouse.move(card.x + 50, card.y + 50);
  await press(page, "Control+v");
  const { width, height } = page.viewportSize();
  await expect.poll(async () => (await all(page)).map((e) => [Math.abs(e.x + 75 - width / 2) <= 2, Math.abs(e.y + 40 - height / 2) <= 2])).toEqual([[true, true]]);
});
