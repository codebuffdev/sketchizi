import { expect, test } from "@playwright/test";

// Computers: the two bars, the open tab's own menu, and one panel at a time.
const open = async (page, style) => {
  if (style) await page.addInitScript((value) => localStorage.setItem("sketchizi.tabs.style", value), style);
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
};
const add = async (page, kind) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${kind}`).click();
};
const tabMenu = (page) => page.getByRole("dialog", { name: "Canvas options" });

for (const style of ["bar", "button", "side"]) {
  test(`${style}: the arrow in the open tab opens where it is saved`, async ({ page }) => {
    await open(page, style);
    const arrow = page.locator(".canvas-tab-item.is-active .ob-save");
    await expect(arrow).toHaveAttribute("title", /^(Draft in this browser|Nothing to save yet)\. /);
    await arrow.click();
    for (const row of ["Save in browser", "Save to Saved Files", "Save to file…", "Rename canvas", "Pin this tab", "Version history", "Download recovery backup"]) await expect(tabMenu(page).getByRole("button", { name: row })).toBeVisible();
    const tab = await page.locator(".canvas-tab-item.is-active").boundingBox();
    expect(Math.abs((await tabMenu(page).boundingBox()).x - tab.x)).toBeLessThanOrEqual(2);
    await page.keyboard.press("Escape");
    await expect(tabMenu(page)).toHaveCount(0);
  });
}

test("a right-click on another tab opens it and the same menu", async ({ page }) => {
  await open(page);
  await add(page, "network");
  await page.locator(".canvas-tab-item:not(.is-active) .canvas-tab").first().click({ button: "right" });
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("Canvas 1");
  await expect(tabMenu(page)).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("the dot is grey for a draft, green once saved, gold offline; only offline is also written on the right", async ({ page, context }) => {
  await open(page);
  const arrow = page.locator(".ob-save");
  await expect(arrow).toHaveClass(/is-draft/);
  await expect(page.locator(".ob-offline")).toHaveCount(0);
  await arrow.click();
  await tabMenu(page).getByRole("button", { name: "Save in browser" }).click();
  await expect(arrow).toHaveClass(/is-ok/);
  await expect(arrow).toHaveAttribute("aria-label", /^Saved in this browser\./);
  await context.setOffline(true);
  await expect(page.locator(".ob-offline")).toHaveText("Offline, still saved");
  await expect(arrow).toHaveClass(/is-off/);
});

test("the top bar is 44px high, its controls 32px, the account 28px, and the page starts right under it", async ({ page }) => {
  await open(page);
  const box = (selector) => page.locator(selector).first().boundingBox();
  for (const control of [".desktop-app-menu-trigger-floating", ".desktop-app-workspace-trigger", ".canvas-tab-item.is-active", ".canvas-tabs-add", ".desktop-app-ai-trigger", ".ob-share"]) {
    const { y, height } = await box(control);
    expect([y, height], control).toEqual([6, 32]);
  }
  expect((await box(".auth-header-sign-in-icon")).height).toBe(28);
  expect((await box(".desktop-workspace")).y).toBe(44);
});
