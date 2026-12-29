import { expect, test } from "@playwright/test";

const dialogStart = async (page) => {
  const start = page.getByRole("dialog").getByRole("button", { name: /^(create|start|skip)/i }).first();
  if (await start.isVisible().catch(() => false)) await start.click();
};
const add = async (page, mode) => {
  const tabs = await page.evaluate(() => document.querySelectorAll(".canvas-tab-item.is-active [data-canvas-tab-id]")[0]?.dataset.canvasTabId);
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${mode}`).click();
  await expect(page.locator(`.canvas-tab-item.is-active [data-canvas-tab-id]:not([data-canvas-tab-id="${tabs}"])`)).toHaveCount(1);
  await page.waitForTimeout(400);
  await dialogStart(page);
};
const open = async (page, { style, modes = ["markdown", "infinity"], size } = {}) => {
  if (size) await page.setViewportSize(size);
  if (style) await page.addInitScript((value) => { if (!localStorage.getItem("sketchizi.tabs.style")) localStorage.setItem("sketchizi.tabs.style", value); }, style);
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  for (const mode of modes) await add(page, mode);
};
const active = (page) => page.locator(".canvas-tab-item.is-active .canvas-tab-name");
const bar = (page) => page.locator(".canvas-tab-item");
const side = (page) => page.locator(".tabs-side-list");
const rows = (page) => page.locator(".tabs-side-row");
const pick = async (page, name) => {
  await page.getByRole("button", { name: "Open application menu" }).click();
  await page.getByRole("group", { name: "How tabs are shown" }).getByRole("button", { name }).click();
  await page.keyboard.press("Escape");
};

test("the menu switches between the three styles, and a reload keeps the choice", async ({ page }) => {
  await open(page);
  await expect(bar(page)).toHaveCount(3); // the joined bar is the default
  await pick(page, "Button");
  await expect(bar(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Active tabs: 3 open" })).toBeVisible();
  await pick(page, "Side list");
  await expect(rows(page)).toHaveCount(3);
  await page.waitForTimeout(800);
  await page.reload();
  await expect(rows(page)).toHaveCount(3, { timeout: 20_000 });
  await pick(page, "Bar");
  await expect(side(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(3);
});

test("bar: tabs stand side by side, keep their size, and show no dots", async ({ page }) => {
  await open(page, { style: "bar" });
  const boxes = () => bar(page).evaluateAll((items) => items.map((item) => { const r = item.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
  const before = await boxes();
  for (let i = 1; i < before.length; i += 1) expect(Math.abs(before[i][0] - before[i - 1][1])).toBeLessThanOrEqual(2);
  await expect(page.locator(".canvas-tab-status-dot").filter({ visible: true })).toHaveCount(0);
  await bar(page).nth(1).hover();
  expect(await boxes()).toEqual(before);
  await bar(page).nth(1).locator(".canvas-tab").click();
  await expect(active(page)).toHaveText("Notebook 1");
});

test("button: the open tab opens the list, which switches and closes", async ({ page }) => {
  await open(page, { style: "button" });
  const list = page.locator(".canvas-tabs-overflow-menu-portal");
  await page.locator(".canvas-tab-item.is-active .canvas-tab").click();
  await expect(list.getByRole("menuitem")).toHaveCount(3);
  await list.getByRole("menuitem", { name: "Notebook 1" }).click();
  await expect(active(page)).toHaveText("Notebook 1");
  await expect(list).toHaveCount(0);
  await page.getByRole("button", { name: "Active tabs: 3 open" }).click();
  await page.locator(".tbn-open-menu").getByRole("button", { name: "Close Canvas 1" }).click();
  const choice = page.locator(".canvas-tab-close-choice[title^='Reopen it from Recently closed']");
  if (await choice.isVisible({ timeout: 1500 }).catch(() => false)) await choice.click();
  await expect(page.getByRole("button", { name: "Active tabs: 2 open" })).toBeVisible();
});

test("side list: switch, reorder, hide, and drawing lands under the pointer", async ({ page }) => {
  await open(page, { style: "side" });
  await expect(rows(page)).toHaveText([/Canvas 1/, /Notebook 1/, /Canvas 2/]);
  const from = await rows(page).nth(2).boundingBox(), to = await rows(page).nth(0).boundingBox();
  await page.mouse.move(from.x + 60, from.y + 15); await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 15, { steps: 8 }); await page.mouse.up();
  await expect(rows(page)).toHaveText([/Canvas 2/, /Canvas 1/, /Notebook 1/]);
  await expect(active(page)).toHaveText("Canvas 2"); // a drag does not switch

  // The dock and the page start after the list; a shape is drawn where the pointer is.
  const list = await side(page).boundingBox(), dock = await page.locator(".sketchizi-tool-sidebar").boundingBox();
  expect(dock.x).toBeGreaterThanOrEqual(list.x + list.width);
  const canvas = await page.locator("canvas.interactive").boundingBox();
  expect(Math.round(canvas.x)).toBe(Math.round(list.x + list.width));
  await page.keyboard.press("r");
  await page.mouse.move(500, 200); await page.mouse.down(); await page.mouse.move(700, 320, { steps: 8 }); await page.mouse.up();
  const selection = () => page.evaluate(() => {
    const c = document.querySelector("canvas.static"), r = c.getBoundingClientRect(), k = c.width / r.width;
    const has = (x, y) => { const d = c.getContext("2d").getImageData((x - r.left - 4) * k, (y - r.top - 4) * k, 8 * k, 8 * k).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return hi - lo > 60; };
    return [has(500, 260), has(700, 260), has(600, 200), has(600, 320), has(600, 260)];
  });
  await expect.poll(selection).toEqual([true, true, true, true, false]);

  await rows(page).filter({ hasText: "Notebook 1" }).locator(".tabs-side-open").click();
  await expect(active(page)).toHaveText("Notebook 1");
  await side(page).getByRole("button", { name: "Hide the tab list" }).click();
  await expect(side(page)).toHaveCount(0);
  await page.getByRole("button", { name: /^Active tabs/ }).click();
  await expect(side(page)).toBeVisible();
  await page.keyboard.press("Alt+z");
  await expect(side(page)).toBeHidden();
  await page.keyboard.press("Alt+z");
  await expect(side(page)).toBeVisible();
});

test("side list on a phone, or next to the AI panel, opens over the page and closes after a choice", async ({ page }) => {
  await open(page, { style: "side", modes: ["markdown"], size: { width: 390, height: 780 } });
  await expect(side(page)).toHaveCount(0);
  await page.getByRole("button", { name: /^Show the tab list/ }).click();
  expect((await page.locator(".mdt-root").boundingBox()).x).toBe(0);
  await rows(page).first().locator(".tabs-side-open").click();
  await expect(active(page)).toHaveText("Canvas 1");
  await expect(side(page)).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 780 });
  await expect(side(page)).toBeVisible();
  await page.keyboard.press("Alt+a");
  await expect(side(page)).toHaveCount(0);
  await page.keyboard.press("Alt+a");
  await expect(side(page)).toBeVisible();
});
