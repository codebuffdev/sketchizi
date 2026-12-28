import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block", viewport: { width: 1600, height: 850 } });

// The installed app's title bar, imitated: its stylesheet rules are made to apply, with 260px for the window's own buttons.
async function installed(page) {
  await page.route(/\.css(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(/@media \(\(display-mode: ?standalone\)[^{]*\{/g, "@media (max-width: 1px) {")
      .replace(/\(display-mode: ?window-controls-overlay\)/g, "screen")
      .replace(/env\(titlebar-area-width, ?100%\)/g, "calc(100vw - 260px)");
    return route.fulfill({ response, body });
  });
}

for (const mode of ["infinity", "markdown"]) {
  test(`the opened side bar stands at the right edge and covers nothing: ${mode}`, async ({ page }) => {
    await installed(page);
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    if (mode === "markdown") {
      await page.getByRole("button", { name: "Create new tab" }).click();
      await page.locator(".canvas-tabs-create-option--markdown").click();
      await expect(page.locator(".mdt-root")).toBeVisible();
      await page.locator(".mdt-root [contenteditable='true']").first().click();
      await page.keyboard.type("Some words for the page. ".repeat(20));
    }
    const handle = page.locator(".desktop-app-header-reveal-handle");
    const at = await handle.boundingBox();
    expect(at.x + at.width).toBeLessThan(1600 - 260); // it is the installed layout
    await handle.click();
    await expect(handle).toHaveClass(/is-expanded/);
    await page.waitForTimeout(400);
    const rail = await page.locator("#desktop-app-header").boundingBox();
    expect(1600 - rail.x - rail.width).toBeLessThanOrEqual(14);
    expect(await handle.boundingBox()).toEqual(at); // the button itself stays where it was
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rail-${mode}.png` });
    if (mode === "markdown") {
      for (const part of [".mdt-minimap-card", ".mdt-root [contenteditable='true']"]) {
        const box = await page.locator(part).first().boundingBox();
        expect(box.x + box.width, part).toBeLessThanOrEqual(rail.x);
      }
    }
  });
}
