import { expect, test } from "@playwright/test";

/** Dragging something near a line: it sticks to it while it is held, not only once it is let go. */
const app = (page) => page.evaluate(() => {
  const node = document.querySelector(".excalidraw");
  let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
  while (fiber && !window.__skApp) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) window.__skApp = fiber.stateNode; fiber = fiber.return; }
});
const boxes = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().filter((e) => e.type === "rectangle").map((e) => ({ x: e.x, y: e.y, width: e.width })));
const lines = (page) => page.locator(".sketchizi-alignment-guides path");
const draw = async (page, x, y, w, h) => {
  await page.keyboard.press("Escape"); await page.keyboard.press("r");
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + w, y + h, { steps: 5 }); await page.mouse.up();
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await app(page);
  await draw(page, 400, 200, 160, 60);
  await draw(page, 700, 420, 120, 60);
  await expect.poll(async () => (await boxes(page)).length).toBe(2);
  await page.keyboard.press("Escape"); await page.keyboard.press("Shift+Alt+V");
});

test("it sits exactly on the line while held, leaves it when pulled on, and one undo takes it back", async ({ page }) => {
  const [first, before] = await boxes(page);
  const drag = async (x, y) => { await page.mouse.move(x, y, { steps: 8 }); await page.waitForTimeout(80); };
  await page.mouse.move(701, 450); await page.mouse.down();
  await drag(405, 450); // 4 px beside the left edge of the one above
  expect((await boxes(page))[1].x).toBeCloseTo(first.x, 3);
  await expect(lines(page).first()).toBeAttached(); // one pixel wide: "visible" would ask for an area
  await expect(page.locator(".sketchizi-text-size-indicator, .sk-shape-measurement")).toHaveCount(0);
  await drag(402, 451); // still held by it
  expect((await boxes(page))[1].x).toBeCloseTo(first.x, 3);
  await drag(413, 453); // pulled away: it follows the pointer again, without having lost a pixel
  expect((await boxes(page))[1].x).toBeCloseTo(before.x + 413 - 701, 3);
  await drag(404, 450);
  await page.mouse.up();
  await expect(lines(page)).toHaveCount(0);
  await page.waitForTimeout(200);
  expect((await boxes(page))[1].x).toBeCloseTo(first.x, 3);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await boxes(page))[1]).toEqual(before);
});

test("with Alt it does not stick", async ({ page }) => {
  const [first] = await boxes(page);
  await page.mouse.move(701, 450); await page.mouse.down();
  await page.mouse.move(500, 450, { steps: 5 });
  await page.keyboard.down("Alt");
  await page.mouse.move(405, 450, { steps: 5 }); await page.waitForTimeout(80);
  await expect(lines(page)).toHaveCount(0);
  expect((await boxes(page)).some((box) => Math.abs(box.x - first.x - 4) < 1.01)).toBe(true);
  await page.mouse.up(); await page.keyboard.up("Alt");
});
