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

test("a copy pulled out with Alt lines up with the one it came from, also a whole screen further down", async ({ page }) => {
  const [first] = await boxes(page);
  await page.keyboard.down("Alt");
  await page.mouse.move(401, 230); await page.mouse.down();
  await page.mouse.move(404, 300, { steps: 5 });
  await page.mouse.move(405, 875, { steps: 12 }); await page.waitForTimeout(80);
  await expect(lines(page).first()).toBeAttached();
  await page.mouse.up(); await page.keyboard.up("Alt");
  await expect.poll(async () => (await boxes(page)).length).toBe(3);
  const column = (await boxes(page)).filter((box) => Math.abs(box.x - first.x) < 0.01);
  expect(column.length).toBe(2);
  expect(Math.abs(column[0].y - column[1].y)).toBeGreaterThan(630);
});

test("drawing lines up too: the corner it begins at and the one it is pulled to", async ({ page }) => {
  const [first] = await boxes(page);
  await page.keyboard.press("r");
  await page.mouse.move(800, 203); await page.waitForTimeout(80);
  await expect(page.locator('.sketchizi-alignment-guides path[data-guide-kind="point"]')).toBeAttached();
  await expect(page.locator(".sketchizi-guides-layer")).toHaveText(""); // no words beside the pointer
  await page.mouse.down(); await page.mouse.move(930, 256, { steps: 6 }); await page.waitForTimeout(80);
  await expect(lines(page).first()).toBeAttached();
  await page.mouse.up();
  await expect(lines(page)).toHaveCount(0);
  await expect.poll(async () => (await boxes(page)).length).toBe(3);
  const drawn = await page.evaluate(() => window.__skApp.scene.getNonDeletedElements().slice(-1).map((e) => ({ y: e.y, height: e.height }))[0]);
  expect(drawn.y).toBeCloseTo(first.y, 3);
  expect(drawn.height).toBeCloseTo(60, 3);
});

test("an arrow comes out level; with Alt the lines stay away", async ({ page }) => {
  const last = () => page.evaluate(() => { const e = window.__skApp.scene.getNonDeletedElements().slice(-1)[0]; return { type: e.type, x: e.x, y: e.y, width: e.width, height: e.height, points: e.points }; });
  const count = () => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().length);
  await page.keyboard.press("a");
  await page.mouse.move(300, 700); await page.mouse.down(); await page.mouse.move(600, 704, { steps: 6 }); await page.mouse.up();
  await expect.poll(count).toBe(3);
  expect((await last()).points.at(-1)[1]).toBeCloseTo(0, 3);
  await page.keyboard.press("Escape"); await page.keyboard.press("r");
  await page.keyboard.down("Alt");
  await page.mouse.move(900, 203); await page.waitForTimeout(80);
  await expect(lines(page)).toHaveCount(0);
  await page.keyboard.up("Alt");
  await expect(lines(page).first()).toBeAttached();
});

test("a triangle, which has its own way of being drawn, lines up too", async ({ page }) => {
  await page.evaluate(() => window.__skApp.setActiveTool({ type: "custom", customType: "sketchizi-shape-triangle" }));
  await page.waitForTimeout(150); // the tool is switched
  await page.mouse.move(900, 204, { steps: 4 });
  await expect(lines(page).first()).toBeAttached();
  await page.mouse.down(); await page.mouse.move(1000, 257, { steps: 6 }); await page.mouse.up();
  const all = () => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => ({ type: e.type, y: e.y, height: e.height })));
  await expect.poll(async () => (await all()).length).toBe(3);
  const made = await all(), triangle = made.at(-1);
  expect(triangle.type).toBe("line");
  expect(triangle.height).toBeCloseTo(made[0].height, 2);
});
