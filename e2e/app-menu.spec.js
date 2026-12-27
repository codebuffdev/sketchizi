import { expect, test } from "@playwright/test";

const menu = (page) => page.locator(".dropdown-menu:has([data-sketchizi-custom-menu-block])");
const openMenu = (page) => page.getByRole("button", { name: "Open application menu" }).click();

test("the menu has the same space left and right, and shows no empty lists", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await openMenu(page);
  await expect(menu(page).getByText("Appearance")).toBeVisible();
  await expect(menu(page).getByRole("button", { name: /Canvas$|Cloud Files|Open File/ })).toHaveCount(0);
  await expect(menu(page).getByText(/Recent files|Local drafts/).filter({ visible: true })).toHaveCount(0);
  const space = await menu(page).evaluate((box) => {
    const outer = box.getBoundingClientRect(), inner = box.querySelector(".ska-modes").getBoundingClientRect();
    return [inner.left - outer.left, outer.right - inner.right].map(Math.round);
  });
  expect(space[0]).toBe(space[1]);
});

test("a closed drawing is listed under Local drafts and opens again", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("r");
  await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(760, 460, { steps: 6 }); await page.mouse.up();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--infinity").click();
  const grid = page.getByRole("dialog").getByRole("button", { name: /^(create|start|continue|close|skip)/i }).first();
  if (await grid.isVisible().catch(() => false)) await grid.click();
  await page.locator(".canvas-tab-item").first().locator(".canvas-tab-close").click();
  await page.locator(".canvas-tab-close-choice[title^='Reopen it from Recently closed']").click();
  await openMenu(page);
  await expect(menu(page).getByText("Local drafts")).toBeVisible();
  await expect(menu(page).getByText("Recent files", { exact: true })).toBeHidden();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-drafts.png`, clip: { x: 0, y: 0, width: 460, height: 620 } });
  await menu(page).getByRole("button", { name: /^Reopen/ }).click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
});
