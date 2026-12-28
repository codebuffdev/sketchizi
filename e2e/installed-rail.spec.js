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

for (const layout of ["installed", "browser"]) {
  test(`the application menu opens right under its button: ${layout}`, async ({ page }) => {
    if (layout === "installed") await installed(page);
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    const menu = page.locator(".dropdown-menu:has([data-sketchizi-custom-menu-block])");
    const button = page.locator(".desktop-app-menu-trigger-floating");
    const under = async () => {
      const at = await button.boundingBox();
      await expect.poll(async () => { const box = await menu.boundingBox(); return [Math.round(box.x - at.x), Math.round(box.y - at.y - at.height)]; }).toEqual([0, 8]);
      const box = await menu.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
    };
    await button.click();
    await under();
    await expect(menu.getByText("Reset the canvas")).toBeVisible();
    await page.setViewportSize({ width: 1200, height: 400 }); // a low window: the menu scrolls inside it
    await under();
    await page.setViewportSize({ width: 1600, height: 850 });
    await page.keyboard.press("Escape");
    // a page of text has no canvas to reset
    await page.getByRole("button", { name: "Create new tab" }).click();
    await page.locator(".canvas-tabs-create-option--markdown").click();
    await expect(page.locator(".mdt-root")).toBeVisible();
    await button.click();
    await under();
    await expect(menu.getByText("Reset the canvas")).toBeHidden();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-${layout}.png` });
  });
}

test("the menus of the title bar open over the side list", async ({ page }) => {
  await installed(page);
  await page.addInitScript(() => localStorage.setItem("sketchizi.tabs.style", "side"));
  await page.goto("/?editor=1");
  await expect(page.locator(".tabs-side-list")).toBeVisible({ timeout: 20_000 });
  // every part of the panel can be seen and clicked
  const covered = (selector) => page.locator(selector).evaluate((panel) => {
    const box = panel.getBoundingClientRect();
    const spots = [0.06, 0.25, 0.5, 0.75, 0.94].flatMap((x) => [0.1, 0.5, 0.9].map((y) => document.elementFromPoint(box.x + box.width * x, box.y + box.height * y)));
    return spots.filter((spot) => !panel.contains(spot)).length;
  });
  for (const [button, panel] of [[".desktop-app-menu-trigger-floating", ".dropdown-menu:has([data-sketchizi-custom-menu-block])"], [".desktop-app-workspace-trigger", ".workspace-popover"]]) {
    await page.locator(button).first().click();
    await expect(page.locator(panel)).toBeVisible();
    await expect.poll(() => covered(panel), { message: panel }).toBe(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(panel)).toBeHidden();
  }
  // and the list itself still works
  await page.locator(".tabs-side-list .tabs-side-row .tabs-side-open").first().click();
  await page.getByRole("button", { name: /hide/i }).first().click();
  await expect(page.locator(".tabs-side-list")).toBeHidden();
});
