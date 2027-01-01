import { expect, test } from "@playwright/test";

const strip = (page) => page.locator(".canvas-tabs-bar");
const add = async (page, mode) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${mode}`).click();
};
const zen = async (page) => { await page.keyboard.press("Alt+z"); await expect(page.locator(".app.is-zen-mode")).toBeVisible(); await page.waitForTimeout(400); };
/** How far the first thing that can be seen of the page is below the tabs. */
const room = (page) => page.evaluate(() => document.querySelector(".mdt-body, .mdt-scroll, .mdt-paper").getBoundingClientRect().top - document.querySelector(".canvas-tab-item").getBoundingClientRect().bottom);

for (const [width, height] of [[1600, 900], [1000, 700]]) {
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
    // The page takes the room of the bar, the AI button lies on it whole, and nothing peeks out at the foot.
    expect(await page.locator(".desktop-workspace").evaluate((node) => node.getBoundingClientRect().top)).toBe(0);
    expect(await page.evaluate(() => getComputedStyle(document.body, "::before").content)).toBe("none");
    expect((await page.locator(".sk-zen-ai-capsule").boundingBox()).y).toBeGreaterThanOrEqual(8);
    await expect(page.locator(".excalidraw .zoom-actions").filter({ visible: true })).toHaveCount(0);
    await page.keyboard.press("Alt+z");
    await expect(strip(page)).toBeVisible();
    // The bar floats over the canvas, so the drawing does not jump when it comes back.
    expect(await page.locator(".desktop-workspace").evaluate((node) => node.getBoundingClientRect().top)).toBe(0);
  });
}

for (const [style, width] of [["bar", 1280], ["button", 1280], ["side", 1280]]) {
  test(`a notebook in zen mode shows only its own tab, in the middle, without "Check with AI": ${style} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((value) => localStorage.setItem("sketchizi.tabs.style", value), style);
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    await add(page, "infinity");
    await add(page, "markdown");
    await page.locator(".mdt-root [contenteditable='true']").first().click();
    const check = page.locator(".sk-ai-check");
    await expect(check).toBeVisible();
    const seen = () => strip(page).locator(".canvas-tab-item, button").filter({ visible: true }).count();
    const before = await seen();
    await zen(page);
    await expect(check).toBeHidden();
    const tabs = page.locator(".canvas-tab-item").filter({ visible: true });
    await expect(tabs).toHaveCount(1);
    await expect(tabs).toContainText("Notebook 1");
    await expect(page.getByRole("button", { name: "Create new tab" })).toBeHidden();
    const box = await strip(page).boundingBox();
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Alt+z");
    await expect(page.locator(".app.is-zen-mode")).toHaveCount(0);
    await expect.poll(seen).toBe(before);
    await page.locator(".mdt-root [contenteditable='true']").first().click();
    await expect(check).toBeVisible();
  });
}
