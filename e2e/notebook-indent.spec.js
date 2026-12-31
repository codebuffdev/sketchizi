import { test, expect } from "@playwright/test";

test("spaces in front of a line in a notebook are still there after a reload", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const lines = page.locator(".mdb-edit");
  await lines.last().click();
  await page.keyboard.press("Control+End");
  const typed = ["Header", " Logo", "Body", " Restaurant  Container", "  Restaurant Card", "     Five"];
  for (const line of typed) { await page.keyboard.press("Enter"); await page.keyboard.type(line); }
  const last = async () => (await lines.evaluateAll((all) => all.map((line) => line.textContent.replace(/[\u200b]/g, "").replace(/\u00a0/g, " ")).filter((text) => text.trim()))).slice(-typed.length);
  await expect.poll(last).toEqual(typed);
  await page.waitForTimeout(2500);
  for (let round = 0; round < 2; round += 1) { // what was read is written again the same way
    await page.reload();
    await expect(lines.first()).toBeVisible();
    await expect.poll(last).toEqual(typed);
    await lines.last().click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    typed[typed.length - 1] += "!";
    await page.waitForTimeout(2500);
  }
});
