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

test("icons from the library are joined like boxes, and the arrow comes out under the name", async ({ page }) => {
  await press(page, "Control+a", "Delete", "/");
  await expect(page.locator(".icon-lib")).toBeVisible();
  for (const name of ["Database", "Server"]) {
    await page.getByLabel("Search icons").fill(name);
    // The packs arrive a moment after the library first opens; until then only the built-in parts are listed.
    await expect(page.locator(".icon-lib-heading h3").first()).toHaveText("Basic");
    await page.getByRole("button", { name: `Add ${name} to canvas`, exact: true }).first().click();
    await page.waitForTimeout(500);
  }
  await press(page, "Escape", "Escape");
  await arrow(page); // finds the app
  const icons = () => page.evaluate(() => {
    const { state, scene } = window.__skApp;
    return scene.getNonDeletedElements().filter((e) => e.type === "image").map((e) => ({ x: e.x + 32 + state.scrollX, y: e.y + 32 + state.scrollY + state.offsetTop }));
  });
  await expect.poll(async () => (await icons()).length).toBe(2);
  await press(page, "Shift+Alt+V"); await page.mouse.click(1300, 150);
  const [a, b] = await icons();
  await press(page, "a"); await drag(page, a.x, a.y, b.x, b.y);
  await expect.poll(async () => { const c = await arrow(page); return c && [c.from, c.to, c.slope]; }).toEqual(["right", "left", 0]);
  await press(page, "Escape", "Escape", "Shift+Alt+V"); await page.mouse.click(1300, 150);
  await drag(page, b.x, b.y, a.x, a.y - 220);
  await expect.poll(async () => { const c = await arrow(page); return [c.from, c.to]; }).toEqual(["top", "bottom"]);
  const gap = await page.evaluate(() => {
    const all = window.__skApp.scene.getNonDeletedElements(), c = all.find((e) => e.type === "arrow");
    const name = all.filter((e) => e.type === "text").sort((p, q) => p.y - q.y)[0];
    return c.y + c.points.at(-1)[1] - (name.y + name.height);
  });
  expect(gap).toBeGreaterThan(3);
  expect(gap).toBeLessThan(10);
});
