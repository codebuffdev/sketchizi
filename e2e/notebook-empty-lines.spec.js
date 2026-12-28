import { expect, test } from "@playwright/test";

test("empty lines in a notebook are still there after a reload and in the source", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill("");
  await source.click();
  await page.locator(".mdt-paper .mdb-edit").first().click();
  const keys = ["First", "Enter", "Enter", "Enter", "Second", "Enter", "Enter", "- item", "Enter", "Enter", "Enter", "Last", "Enter", "Enter"];
  for (const key of keys) { if (key === "Enter") await page.keyboard.press(key); else await page.keyboard.type(key); }
  const lines = () => page.locator(".mdt-paper .mdb-edit").evaluateAll((all) => all.map((el) => el.textContent.replace(/\u200b/g, "")));
  const written = ["First", "", "", "Second", "", "item", "", "Last", "", ""];
  expect(await lines()).toEqual(written);
  await page.waitForTimeout(1500); // the save
  await page.reload();
  await expect(page.locator(".mdt-paper .mdb-edit", { hasText: "Last" })).toBeVisible({ timeout: 20_000 });
  expect(await lines()).toEqual(written);
  await source.click();
  await expect(page.locator("textarea.mdt-source")).toHaveValue("First\n\n\n\nSecond\n\n\n- item\n\n\nLast\n\n\n");
  await source.click();
  expect(await lines()).toEqual(written);
});
