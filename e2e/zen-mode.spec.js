import { expect, test } from "@playwright/test";

const strip = (page) => page.locator(".canvas-tabs-bar");
const add = async (page, mode) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${mode}`).click();
};
const zen = async (page) => { await page.keyboard.press("Alt+z"); await expect(page.locator(".app.is-zen-mode")).toBeVisible(); await page.waitForTimeout(400); };
/** How far the first thing that can be seen of the page is below the tabs. */
const room = (page) => page.evaluate(() => document.querySelector(".mdt-body, .mdt-scroll, .mdt-paper").getBoundingClientRect().top - document.querySelector(".canvas-tab-item").getBoundingClientRect().bottom);

for (const [width, height] of [[1600, 900], [1000, 700], [390, 844]]) {
  test(`a notebook in zen mode starts below the tabs (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?editor=1");
    await expect(page.locator(".canvas-tab-item").first()).toBeVisible({ timeout: 20_000 });
    await add(page, "markdown");
    await expect(page.locator(".mdt-paper")).toBeVisible();
    await zen(page);
    await expect(strip(page)).toBeVisible();
    expect(await room(page)).toBeGreaterThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/zen-notebook-${width}.png` });
    await page.keyboard.press("Alt+z");
    await expect(page.locator(".app.is-zen-mode")).toHaveCount(0);
    expect(await room(page)).toBeGreaterThanOrEqual(0);
  });
}

for (const mode of ["infinity", "thinking", "network", "system-design"]) {
  test(`zen mode hides the tabs and brings them back: ${mode}`, async ({ page }) => {
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    if (mode !== "infinity") { await add(page, mode); await expect(page.locator(".canvas-tab-item")).toHaveCount(2); await page.waitForTimeout(600); }
    await zen(page);
    await expect(strip(page)).toBeHidden();
    await page.keyboard.press("Alt+z");
    await expect(strip(page)).toBeVisible();
  });
}
