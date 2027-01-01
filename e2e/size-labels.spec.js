import { test, expect } from "@playwright/test";

test("one selected shape shows its size, several show none", async ({ page }) => {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  const labels = page.locator(".sk-shape-measurement, .sketchizi-text-size-indicator");
  await page.mouse.click(1000, 600);
  for (const x of [300, 600]) {
    await page.keyboard.press("r");
    await page.mouse.move(x, 250);
    await page.mouse.down();
    await page.mouse.move(x + 160, 350, { steps: 5 });
    await page.mouse.up();
    await expect(labels).toHaveText(["4.23 cm", "2.65 cm"]);
  }
  await page.keyboard.press("Control+a");
  await expect(labels).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.mouse.click(300, 300);
  await expect(labels).toHaveCount(2);
});
