import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block", viewport: { width: 1600, height: 850 } });

// A stylesheet still on its way when a test ends would fail the test after it.
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

// The installed app's title bar, imitated: its stylesheet rules are made to apply, with 260px for the window's own buttons.
async function installed(page) {
  await page.route(/\.css(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(/@media \(\(display-mode: ?standalone\)[^{]*\{/g, "@media (max-width: 1px) {")
      .replace(/@media ?\(display-mode: ?window-controls-overlay\)/g, "@media screen") // the build leaves the space out
      .replace(/\(display-mode: ?window-controls-overlay\)/g, "screen")
      .replace(/env\(titlebar-area-width, ?100%\)/g, "calc(100vw - 260px)");
    return route.fulfill({ response, body });
  });
}

for (const layout of ["installed", "browser"]) {
  test(`one bar: every part has its own place, at every width: ${layout}`, async ({ page }) => {
    if (layout === "installed") await installed(page);
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    for (const width of [1600, 1280, 1100, 900, 780]) {
      if (layout === "installed" && width < 1000) continue; // 260px of it are the window's own buttons here
      await page.setViewportSize({ width, height: 850 });
      await page.waitForTimeout(400);
      const parts = [page.getByRole("button", { name: "Open application menu" }), page.locator(".desktop-app-workspace-trigger"), page.locator(".canvas-tab-item.is-active"), page.getByRole("button", { name: "Create new tab" }),
        page.getByRole("button", { name: "Search commands" }), page.locator(".desktop-app-ai-trigger"), page.getByRole("button", { name: "Share", exact: true }), page.locator(".desktop-app-header-right-rail .auth-header-sign-in-icon")];
      const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
      const arrow = await page.locator(".ob-save").boundingBox(); // in the open tab, before its ×
      expect(arrow.x).toBeGreaterThan(boxes[2].x);
      expect(arrow.x + arrow.width).toBeLessThanOrEqual((await page.locator(".canvas-tab-item.is-active > .canvas-tab-close").boundingBox()).x + 1);
      boxes.forEach((box, index) => {
        expect(box.y + box.height, `${width}: ${index}`).toBeLessThanOrEqual(44); // a thin bar
        if (index) expect(box.x, `${width}: ${index} after ${index - 1}`).toBeGreaterThanOrEqual(boxes[index - 1].x + boxes[index - 1].width - 1);
      });
      expect(boxes.at(-1).x + boxes.at(-1).width).toBeLessThanOrEqual(layout === "installed" ? width - 260 : width);
    }
  });
}

for (const layout of ["installed", "browser"]) {
  test(`the application menu opens right under its button: ${layout}`, async ({ page }) => {
    if (layout === "installed") await installed(page);
    await page.goto("/?editor=1");
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    const menu = page.getByRole("dialog", { name: "Menu" });
    const button = page.locator(".desktop-app-menu-trigger-floating");
    const under = async () => {
      const at = await button.boundingBox();
      await expect.poll(async () => { const box = await menu.boundingBox(); const gap = box.y - at.y - at.height; return [Math.round(box.x - at.x), gap > 4 && gap <= 20]; }).toEqual([0, true]); // under the bar, which is a little higher than its buttons
      const box = await menu.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
    };
    await button.click();
    await under();
    await expect(menu.getByText("Clear this canvas")).toBeVisible();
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
    await expect(menu.getByText("Clear this canvas")).toBeHidden();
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
  for (const [button, panel] of [[".desktop-app-menu-trigger-floating", ".ob-menu-panel"], [".desktop-app-workspace-trigger", ".workspace-popover"]]) {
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
