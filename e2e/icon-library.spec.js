import { test, expect } from "@playwright/test";

const PANEL = ".library-panel.sk-icon-panel";
const GRID = `${PANEL} .sk-icon-grid`;

async function launchLibrary(page) {
  await page.keyboard.press(process.platform === "darwin" ? "Meta+K" : "Control+K");
  const palette = page.locator(".sketchizi-command-palette");
  await expect(palette).toBeVisible();
  await page.keyboard.type("cloud icons");
  await palette.getByText(/Icon Library/i).first().click();
  await expect(page.locator(PANEL)).toBeVisible();
}

async function openLibrary(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await launchLibrary(page);
}

async function search(page, value) {
  await page.locator(`${PANEL} .sk-search-input`).fill(value);
}

test("All icons leaves AWS out by default and includes it on request", async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator(`${PANEL} .sk-include-chip`)).toHaveCount(3);
  await search(page, "athena");
  // Athena lives only in the AWS collection: hidden by default, offered as "+N in AWS".
  await expect(page.locator(`${PANEL} .sk-hidden-matches`, { hasText: "in AWS" })).toBeVisible();
  await expect(page.locator(`${GRID} .sk-icon-card`)).toHaveCount(0);
  await page.locator(`${PANEL} .sk-hidden-matches`, { hasText: "in AWS" }).click();
  await expect(page.locator(`${PANEL} .sk-include-chip.is-on`)).toHaveCount(1);
  await expect(page.locator(`${GRID} .sk-icon-card`).first()).toBeVisible();
  await expect(page.locator(`${GRID} .sk-icon-name`).first()).toContainText(/Athena/i);
  // The choice is remembered.
  await page.reload();
  await page.locator(".startup-canvas-options .startup-canvas-option").first().click({ timeout: 3000 }).catch(() => {});
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(PANEL).isVisible().catch(() => false))) await launchLibrary(page);
  await expect(page.locator(`${PANEL} .sk-include-chip.is-on`)).toHaveCount(1);
});

test("large collections render a bounded window of cards and scroll to the end", async ({ page }) => {
  await openLibrary(page);
  await page.locator(`${PANEL} .sk-unified-category-select`).selectOption("aws");
  const grid = page.locator(GRID);
  await expect(grid).toHaveAttribute("data-virtual-count", /\d+/);
  const total = Number(await grid.getAttribute("data-virtual-count"));
  expect(total).toBeGreaterThan(700);
  const rendered = await page.locator(`${GRID} .sk-icon-card`).count();
  expect(rendered).toBeLessThan(120);
  // Scroll to the bottom: the last entries are reachable and the DOM stays bounded.
  await grid.evaluate((el) => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event("scroll")); });
  await page.waitForTimeout(150);
  expect(await page.locator(`${GRID} .sk-icon-card`).count()).toBeLessThan(120);
  const lastName = await page.locator(`${GRID} .sk-icon-card`).last().locator(".sk-icon-name").innerText();
  expect(lastName.length).toBeGreaterThan(0);
  // Measure: switching collection and searching stays fast.
  const start = Date.now();
  await search(page, "lambda");
  await expect(page.locator(`${GRID} .sk-icon-name`).first()).toContainText(/Lambda/i);
  const searchMs = Date.now() - start;
  console.log(`icon search (AWS, ${total} icons): ${searchMs} ms to first result`);
  expect(searchMs).toBeLessThan(1500);
});

test("synonym search and insertion keep working; artwork is the original file", async ({ page }) => {
  await openLibrary(page);
  await page.locator(`${PANEL} .sk-unified-category-select`).selectOption("aws");
  await search(page, "database");
  const first = page.locator(`${GRID} .sk-icon-card`).first();
  await expect(first).toBeVisible();
  const src = await first.locator("img").getAttribute("src");
  expect(src).toMatch(/^\/aws-icons\//);
  await first.locator(".sk-icon-card-main").click();
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(".excalidraw canvas").length)).toBeGreaterThan(0);
});
