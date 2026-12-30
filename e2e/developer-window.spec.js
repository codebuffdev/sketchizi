import { test, expect } from "@playwright/test";

const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

for (const [width, height, theme] of [[1440, 900, "dark"], [1280, 620, "light"], [390, 844, "dark"]]) {
  test(`Developer Mode opens in the middle of the welcome screen (${width}x${height}, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((t) => localStorage.setItem("diagram-app-theme", t), theme);
    await page.goto("/?editor=1");
    const phone = width < 768;
    if (phone) await page.getByRole("navigation", { name: "Sketchizi" }).getByRole("button", { name: "You" }).click();
    else {
      await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
      await page.waitForTimeout(500);
      await page.getByRole("button", { name: "Close Canvas 1" }).click();   // no tab left: the welcome screen
    }
    const open = phone ? page.getByRole("button", { name: "Developer Mode" }) : page.locator(".startup-canvas-open-actions button").first();
    await open.click();
    const box = page.getByRole("dialog", { name: "Custom Postgres DB" });
    await expect(box).toBeVisible();
    await page.waitForTimeout(300);
    const at = await box.boundingBox();
    if (width > 520) {
      expect(Math.abs(at.x * 2 + at.width - width)).toBeLessThan(2);
      expect(Math.abs(at.y * 2 + at.height - height)).toBeLessThan(2);
    }
    await shoot(page, `dev-${width}`);
    // Everything can be reached, also with the setup guide open.
    await box.getByRole("button", { name: /how to run sidecar/i }).click();
    await page.waitForTimeout(150);
    const tall = await box.boundingBox();
    expect(tall.y).toBeGreaterThanOrEqual(0);
    expect(tall.y + tall.height).toBeLessThanOrEqual(height);
    await expect(box.getByRole("button", { name: "Test Connection" })).toBeInViewport();
    await box.getByRole("button", { name: /full setup guide/i }).click();
    await expect(box.getByRole("button", { name: /Back to Verify/ })).toBeInViewport();
    await shoot(page, `dev-guide-${width}`);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    if (width < 521) return;
    // A click beside it closes it, but not when something was typed.
    await open.click();
    await box.getByLabel("Sidecar Endpoint", { exact: true }).last().fill("http://localhost:9999");
    await page.mouse.click(20, 300);
    await expect(box).toBeVisible();
    await box.getByRole("button", { name: "Close", exact: true }).click();
    await open.click();
    await page.mouse.click(20, 300);
    await expect(box).toHaveCount(0);
    await expect(page.getByText("What would you like to create today?")).toBeVisible();
  });
}

test("beside a canvas the panel stays docked and the canvas usable", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Open application menu" }).click();
  await page.getByRole("button", { name: /dev(eloper)? mode/i }).first().click();
  const panel = page.getByRole("dialog", { name: "Custom Postgres DB" });
  await expect(panel).toBeVisible();
  await page.waitForTimeout(300);
  const at = await panel.boundingBox();
  expect(Math.round(at.x + at.width)).toBe(page.viewportSize().width);
  await expect(page.locator(".byodb-backdrop")).toHaveCount(0);
  await page.mouse.click(300, 300);
  await expect(panel).toBeVisible();
  await shoot(page, "dev-docked");
});
