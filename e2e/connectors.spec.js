import { expect, test } from "@playwright/test";

/** Arrows as connectors: drawn from inside a box into another, and met on the side that faces the other end. */
const drag = async (page, a, b, c, d) => { await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150); };
const press = async (page, ...keys) => { for (const key of keys) await page.keyboard.press(key); };
const arrow = (page) => page.evaluate(() => {
  if (!window.__skApp) {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber && !window.__skApp) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) window.__skApp = fiber.stateNode; fiber = fiber.return; }
  }
  const all = window.__skApp.scene.getNonDeletedElements(), a = all.find((e) => e.type === "arrow" || e.type === "line");
  return a && { from: a.startBinding?.side, to: a.endBinding?.side, slope: Math.round(a.points.at(-1)[1]), start: [Math.round(a.x), Math.round(a.y)], end: [Math.round(a.x + a.points.at(-1)[0]), Math.round(a.y + a.points.at(-1)[1])] };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await press(page, "Escape", "r"); await drag(page, 500, 330, 640, 430);
  await press(page, "Escape", "r"); await page.keyboard.down("Control"); await drag(page, 900, 340, 1040, 440); await page.keyboard.up("Control");
  await press(page, "Escape");
});

for (const [name, key] of [["arrow", "a"], ["line", "l"]]) {
  test(`an ${name} from the inside of one box to the inside of another joins them, level; it follows round and back`, async ({ page }) => {
    await press(page, key); await drag(page, 575, 385, 965, 395);
    await expect(page.locator(".sk-arrow-badge")).toHaveCount(0);
    await press(page, "Escape");
    await expect.poll(async () => { const a = await arrow(page); return a && [a.from, a.to, a.slope]; }).toEqual(["right", "left", 0]);
    const drawn = await arrow(page);
    await press(page, "Shift+Alt+V"); await page.mouse.click(1200, 760);
    await drag(page, 1040, 420, 640, 720); // the right box, by its edge, to below the left one
    await expect.poll(async () => { const a = await arrow(page); return [a.from, a.to]; }).toEqual(["bottom", "top"]);
    await press(page, "Control+z");
    await expect.poll(() => arrow(page)).toEqual(drawn);
  });
}
