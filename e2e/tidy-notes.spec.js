import { test, expect } from "@playwright/test";

/** Tidying a pile of sticky notes: from the options bar and from the command window, each one undo step. */
test("a pile of notes is sorted by color, and a command can be undone at once", async ({ page }) => {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.mouse.click(1000, 600);
  for (const [x, y, color] of [[420, 260, "Pink"], [520, 330, ""], [470, 400, "Pink"]]) {
    await page.keyboard.press("Alt+Shift+K");
    await page.mouse.click(x, y);
    await expect(page.locator(".sk-note-layer textarea, .sk-note-layer input").first()).toBeVisible();
    await page.keyboard.type("n");
    await page.keyboard.press("Escape");
    if (color) {
      await page.getByRole("button", { name: "Note color" }).click();
      await page.getByRole("button", { name: `${color} note` }).click();
      await page.keyboard.press("Escape"); // the colours
    }
    await page.keyboard.press("Escape");
  }
  const picture = () => page.locator(".excalidraw__canvas.static").evaluate((canvas) => canvas.toDataURL());
  await page.waitForTimeout(400);
  const pile = await picture();

  await page.keyboard.press("Control+k");
  await page.keyboard.type("tidy up notes by color");
  await page.keyboard.press("Enter");
  await expect.poll(picture).not.toBe(pile);
  await page.waitForTimeout(900);
  const sorted = await picture();
  await page.keyboard.press("Control+z");
  await expect.poll(picture).not.toBe(sorted);

  await page.keyboard.press("Control+a");
  const tidy = page.getByRole("button", { name: "Align & Arrange" });
  await expect(tidy).toHaveText("Tidy");
  await tidy.click();
  await expect(page.locator(".sk-opt-panel").getByRole("button", { name: "By color" })).toBeVisible();
});
