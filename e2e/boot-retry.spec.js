import { test, expect } from "@playwright/test";

/** The host answers a missing file with index.html (status 200), which happens for a moment after a deployment. */
const ENTRY = /\/assets\/index-[\w-]+\.js$/;
const missing = (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html>" });

test.use({ serviceWorkers: "block" });

test("the page opens by itself once a file missing after a deployment is there", async ({ page }) => {
  let asked = 0;
  await page.route(ENTRY, (route) => { asked += 1; return asked <= 2 ? missing(route) : route.continue(); });
  await page.goto("/?editor=1");
  await expect(page.locator(".app")).toBeVisible({ timeout: 20_000 });
  expect(asked).toBe(3);
  expect(await page.evaluate(() => sessionStorage.getItem("sketchizi:boot-retry"))).toBeNull();
});

test("a file that stays missing ends in a message, not in endless reloads", async ({ page }) => {
  let asked = 0;
  await page.route(ENTRY, (route) => { asked += 1; return missing(route); });
  await page.goto("/?editor=1");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 25_000 });
  expect(asked).toBe(4);
  await page.waitForTimeout(1500);
  expect(asked).toBe(4);
  await page.unroute(ENTRY);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".app")).toBeVisible({ timeout: 20_000 });
});
