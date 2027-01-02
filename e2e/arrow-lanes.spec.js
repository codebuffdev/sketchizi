import { expect, test } from "@playwright/test";

// Arrows go level with their boxes, run side by side between the same two, and a selected frame is exported with what it holds.
const press = async (page, ...keys) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(70); } };
const drag = async (page, x, y, X, Y) => {
  await page.mouse.move(x, y); await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) await page.mouse.move(x + (X - x) * step / 8, y + (Y - y) * step / 8);
  await page.mouse.up(); await page.waitForTimeout(150);
};
const draw = async (page, key, ...at) => { await press(page, key); await drag(page, ...at); await press(page, "Escape", "Escape"); };
const ways = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().filter((e) => e.type === "arrow").map((e) => e.points.map(([x, y]) => [Math.round(e.x + x), Math.round(e.y + y)])));

test.beforeEach(async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) { window.__skApp = fiber.stateNode; break; } fiber = fiber.return; }
  });
});

test("an arrow drawn aslant is level once its boxes are", async ({ page }) => {
  await draw(page, "r", 300, 250, 450, 330); await draw(page, "r", 700, 310, 850, 390);
  await draw(page, "a", 375, 290, 775, 350);
  const drawn = await ways(page);
  expect(drawn[0][0][1]).not.toBe(drawn[0][1][1]);
  await drag(page, 775, 350, 775, 290);
  await expect.poll(() => ways(page)).toEqual([[[450, 290], [700, 290]]]);
  await press(page, "Control+z");
  await expect.poll(() => ways(page)).toEqual(drawn);
});

test("there and back lie side by side; undo brings the first one back to the middle", async ({ page }) => {
  await draw(page, "r", 300, 250, 450, 330); await draw(page, "r", 700, 250, 850, 330);
  await draw(page, "a", 375, 290, 775, 290); await draw(page, "a", 775, 290, 375, 290);
  const apart = async (axis) => { const [a, b] = await ways(page); return a.map((point, i) => Math.abs(point[axis] - b[1 - i][axis])); };
  await expect.poll(() => apart(1)).toEqual([24, 24]);
  await drag(page, 775, 290, 375, 560);
  await expect.poll(() => apart(0)).toEqual([24, 24]);
  await press(page, "Control+z");
  await expect.poll(() => apart(1)).toEqual([24, 24]);
  await press(page, "Control+z");
  await expect.poll(() => ways(page)).toEqual([[[450, 290], [700, 290]]]);
});

test("only what is selected: a frame comes with the boxes in it", async ({ page }) => {
  await draw(page, "Alt+Shift+f", 250, 180, 560, 420); await draw(page, "r", 300, 250, 450, 330);
  await page.mouse.click(1100, 600); await page.mouse.click(400, 180);
  await press(page, "Control+Shift+e");
  await page.getByText("Only what is selected").click();
  await page.getByText("SVG", { exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG" }).click()]);
  const chunks = []; for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const svg = Buffer.concat(chunks).toString();
  expect(svg).toMatch(/viewBox="0 0 310 240"/);
  expect((svg.match(/<path/g) || []).length).toBeGreaterThan(0);
});
