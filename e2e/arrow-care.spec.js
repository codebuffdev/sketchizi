import { expect, test } from "@playwright/test";

// Arrows keep hold of their boxes when they are dragged, loop or curve, their words find room, and cells become a table.
const open = async (page) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) { window.__skApp = fiber.stateNode; break; } fiber = fiber.return; }
  });
};
const press = async (page, ...keys) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(70); } };
const drag = async (page, x, y, X, Y) => {
  await page.mouse.move(x, y); await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) await page.mouse.move(x + (X - x) * step / 8, y + (Y - y) * step / 8);
  await page.mouse.up(); await page.waitForTimeout(150);
};
const draw = async (page, key, ...at) => { await press(page, key); await drag(page, ...at); await press(page, "Escape", "Escape"); };
const write = async (page, x, y, words) => { await page.mouse.dblclick(x, y); await expect(page.locator("textarea.excalidraw-wysiwyg")).toBeAttached(); await page.waitForTimeout(200); await page.keyboard.type(words); await press(page, "Escape", "Escape"); };
const arrows = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().filter((e) => e.type === "arrow").map((e) => {
  const mirror = e.customData?.connectorBinding || {};
  return { way: e.points.map(([x, y]) => [Math.round(e.x + x), Math.round(e.y + y)]), held: ["start", "end"].map((which) => Boolean(e[`${which}Binding`] || mirror[which])) };
}));
const words = (page) => page.evaluate(() => { const e = window.__skApp.scene.getNonDeletedElements().find((one) => one.type === "text" && one.labelPosition != null); return e && { at: e.labelPosition, x: e.x, y: e.y }; });
const path = (page, style) => page.evaluate((style) => window.__skApp.api.updateScene({ appState: { currentItemArrowType: style === "curved" ? "round" : "sharp", currentItemLineGeometry: style } }), style);

test("dragging an attached arrow bends it, dragging its words slides them, and a free arrow still moves", async ({ page }) => {
  await open(page);
  await draw(page, "r", 300, 250, 450, 330); await draw(page, "r", 800, 250, 950, 330);
  await draw(page, "a", 452, 290, 798, 290);
  await write(page, 625, 290, "REST calls");
  const straight = (await arrows(page))[0].way;
  await drag(page, 625, 292, 520, 320);
  await expect.poll(async () => (await words(page)).at).toBeLessThan(0.3);
  expect(await arrows(page)).toEqual([{ way: straight, held: [true, true] }]);
  await press(page, "Escape");
  await drag(page, 700, 290, 700, 400);
  await expect.poll(() => arrows(page)).toEqual([{ way: [straight[0], [700, 400], straight[1]], held: [true, true] }]);
  await press(page, "Control+z");
  await expect.poll(async () => (await arrows(page))[0].way).toEqual(straight);
  await press(page, "Control+z");
  await expect.poll(async () => (await words(page)).at).toBe(0.5);
  await press(page, "Escape");
  await draw(page, "a", 300, 500, 500, 500); await drag(page, 400, 500, 400, 560);
  await expect.poll(async () => (await arrows(page))[1].way).toEqual([[300, 560], [500, 560]]);
});

test("an arrow back to its own box goes with it, and undo brings both back", async ({ page }) => {
  await open(page);
  await draw(page, "r", 500, 300, 650, 380);
  await press(page, "a");
  for (const at of [[650, 320], [740, 320], [740, 360], [652, 360]]) { await page.mouse.move(...at, { steps: 3 }); await page.mouse.click(...at); }
  await press(page, "Escape", "Escape");
  const [before] = await arrows(page);
  expect(before.held).toEqual([true, true]);
  await drag(page, 510, 301, 610, 401);
  const moved = await page.evaluate(() => { const e = window.__skApp.scene.getNonDeletedElements().find((one) => one.type === "rectangle"); return [Math.round(e.x) - 500, Math.round(e.y) - 300]; });
  expect(moved[0]).toBeGreaterThan(80);
  await expect.poll(async () => (await arrows(page))[0].way).toEqual(before.way.map(([x, y]) => [x + moved[0], y + moved[1]]));
  await press(page, "Control+z");
  await expect.poll(async () => (await arrows(page))[0].way).toEqual(before.way);
});

test("a new curved arrow is a curve, and long words on a short arrow leave the boxes free", async ({ page }) => {
  await open(page);
  await draw(page, "r", 300, 150, 450, 230); await draw(page, "r", 800, 350, 950, 430);
  await press(page, "a"); await path(page, "curved"); await page.waitForTimeout(150);
  await drag(page, 452, 190, 798, 390); await press(page, "Escape", "Escape");
  await expect.poll(async () => { const [one] = await arrows(page); return [one.way.length, one.held]; }).toEqual([3, [true, true]]);
  await press(page, "Control+a", "Delete"); await path(page, "straight");
  await draw(page, "r", 300, 250, 450, 330); await draw(page, "r", 520, 250, 670, 330); await draw(page, "a", 452, 290, 518, 290);
  await write(page, 485, 290, "sends the request");
  await expect.poll(async () => (await words(page))?.y).toBeLessThan(250 - 25);
});

test("cells of a spreadsheet are pasted as a table, a list of numbers as text, and no chart is asked for", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  const paste = async (text) => { await page.evaluate((value) => navigator.clipboard.writeText(value), text); await page.mouse.move(600, 400); await press(page, "Control+v"); };
  const last = () => page.evaluate(() => { const all = window.__skApp.scene.getNonDeletedElements(), e = all.at(-1); return [all.length, e?.customData?.sketchiziTable?.rows || e?.text]; });
  await paste("Service\tCalls\nOrders\t3\nBilling\t4");
  await expect.poll(last).toEqual([1, [["Service", "Calls"], ["Orders", "3"], ["Billing", "4"]]]);
  await paste("10\n20\n30");
  await expect.poll(last).toEqual([2, "10\n20\n30"]);
  await expect(page.getByText("Paste charts")).toHaveCount(0);
});
