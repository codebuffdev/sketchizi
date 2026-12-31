import { expect, test } from "@playwright/test";

const menu = (page) => page.getByRole("dialog", { name: "Menu" });
const openMenu = (page) => page.getByRole("button", { name: "Open application menu" }).click();

test("the menu has the same space left and right, and shows no empty lists", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await openMenu(page);
  await expect(menu(page).getByRole("button", { name: "Templates" })).toBeVisible();
  await expect(menu(page).getByRole("button", { name: /Canvas$|Cloud Files|Open File/ })).toHaveCount(0);
  await expect(menu(page).getByText(/Recent files|Local drafts/).filter({ visible: true })).toHaveCount(0);
  const space = await menu(page).evaluate((box) => {
    const outer = box.getBoundingClientRect(), row = box.querySelector(".ob-row.is-still"), icon = row.querySelector("svg").getBoundingClientRect(), choice = row.querySelector('[aria-label="How tabs are shown"]').getBoundingClientRect();
    return [icon.left - outer.left, outer.right - choice.right].map(Math.round);
  });
  expect(space[0]).toBe(space[1]);
  // Every line has an icon and the same height.
  const rows = await menu(page).locator(".ob-row, .ob-switch").evaluateAll((all) => all.map((row) => [Boolean(row.querySelector(":scope > svg")), Math.round(row.getBoundingClientRect().height)].join()));
  expect(rows.length).toBeGreaterThan(6);
  expect(new Set(rows).size).toBe(1);
  await expect(menu(page).getByRole("link", { name: "Write a review" })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Meet the maker" })).toHaveAttribute("target", "_blank");
});

test("a closed drawing is listed under Files, opens again, and can be deleted", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("r");
  await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(760, 460, { steps: 6 }); await page.mouse.up();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--infinity").click();
  const grid = page.getByRole("dialog").getByRole("button", { name: /^(create|start|continue|close|skip)/i }).first();
  if (await grid.isVisible().catch(() => false)) await grid.click();
  const files = page.locator(".workspace-popover"), row = files.getByRole("option", { name: /^Canvas 1/ });
  const openFiles = () => page.locator(".desktop-app-workspace-trigger").first().click();
  const closeFirst = async () => {
    const tab = page.locator(".canvas-tab-item", { hasText: "Canvas 1" });
    await tab.click(); // the × stands on the open tab
    await tab.locator(".canvas-tab-close").click();
    await page.locator(".canvas-tab-close-choice[title^='Reopen it from Recently closed']").click();
  };
  await closeFirst();
  await openFiles();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-drafts.png`, clip: { x: 0, y: 0, width: 460, height: 620 } });
  await row.getByRole("button", { name: /^Canvas 1/ }).click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await closeFirst();
  await openFiles();
  await row.hover();
  await row.getByRole("button", { name: "Delete draft Canvas 1" }).click();
  await expect(row).toHaveCount(0);
});
