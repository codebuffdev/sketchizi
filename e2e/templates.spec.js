import { test, expect } from "@playwright/test";

const openCanvas = async (page) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
};
const openTemplates = async (page) => {
  await page.keyboard.press("Control+K");
  await page.getByRole("searchbox", { name: "Search commands" }).fill("Browse Templates");
  await page.getByRole("option", { name: /Browse Templates/ }).click();
  await expect(page.getByRole("heading", { name: "Templates", exact: true })).toBeVisible();
};
/** Pictures are drawn as they come near the screen, so every card is scrolled to. */
const allDrawn = async (page) => {
  const pictures = screen(page).locator(".templates-card-picture");
  await expect(pictures).toHaveCount(TOTAL);
  for (let index = 0; index < TOTAL; index += 1) await pictures.nth(index).scrollIntoViewIfNeeded();
  await expect(screen(page).locator('.templates-card-picture[data-state="ready"] img')).toHaveCount(TOTAL, { timeout: 30000 });
};
const TOTAL = 143;
const screen = (page) => page.locator(".templates-screen");
const tabs = (page) => page.locator(".canvas-tab");
/** What the local save holds of the open tab: elements that are not deleted, and the pictures they need. */
const saved = (page) => page.evaluate(async () => {
  const databases = await indexedDB.databases();
  const out = [];
  for (const { name } of databases) {
    const db = await new Promise((resolve, reject) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    for (const store of db.objectStoreNames) out.push(...await new Promise((resolve) => { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => resolve(all.result); }));
    db.close();
  }
  return JSON.stringify(out);
});

for (const theme of ["dark", "light"]) {
  test(`every template shows what it draws (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("diagram-app-theme", value), theme);
    await openCanvas(page);
    await openTemplates(page);
    await allDrawn(page);
    // Drawn at the size it is shown: it fills its frame one way, and is not made smaller by the browser.
    const slack = await screen(page).locator("img").evaluateAll((all) => all.map((image) => Math.min(image.clientWidth - image.naturalWidth, image.clientHeight - image.naturalHeight)));
    for (const pixels of slack) { expect(pixels).toBeGreaterThanOrEqual(0); expect(pixels).toBeLessThan(3); }
    await screen(page).evaluate((node) => { node.scrollTop = 0; });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tpl-new-${theme}.png` });
  });
}

test("search and groups narrow the list, and Escape goes back", async ({ page }) => {
  await openCanvas(page);
  await openTemplates(page);
  const cards = screen(page).locator(".templates-card");
  await page.getByRole("searchbox", { name: "Search templates" }).fill("lambda");
  await expect(cards).toHaveCount(1);
  await expect(screen(page).getByRole("status")).toHaveText("1 template found");
  await page.getByRole("searchbox", { name: "Search templates" }).fill("nothing like this");
  await screen(page).getByRole("button", { name: "Show all" }).click();
  await expect(cards).toHaveCount(TOTAL);
  await screen(page).getByRole("button", { name: "System design", exact: true }).click();
  await expect(cards).toHaveCount(28);
  await screen(page).getByRole("button", { name: "Planning" }).click();
  await expect(cards).toHaveCount(18);
  await page.keyboard.press("Escape");
  await expect(screen(page)).toHaveCount(0);
});

test("a template goes on the empty canvas, and beside a drawing on a new tab", async ({ page }) => {
  await openCanvas(page);
  await expect(tabs(page)).toHaveCount(1);
  await openTemplates(page);
  await screen(page).getByRole("button", { name: "Retrospective" }).click();
  await expect(screen(page)).toHaveCount(0);
  await expect(page.getByText("Retrospective opened")).toBeVisible();
  await expect(tabs(page)).toHaveCount(1);
  if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/tpl-opened-retro.png` }); }

  await openTemplates(page);
  await screen(page).getByRole("button", { name: "AWS web app" }).click();
  await expect(screen(page)).toHaveCount(0);
  await expect(page.locator(".canvas-tab.is-active")).toContainText("AWS web app");
  await expect(tabs(page)).toHaveCount(2);
  if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/tpl-opened-aws.png` }); }

  // Both are there after a reload, with their pictures.
  await expect.poll(async () => { const all = await saved(page); return all.includes("Shipped search on time") && all.includes("shop.example.com") && all.includes("sketchiziNote"); }, { timeout: 25000 }).toBe(true);
  await page.reload();
  await expect(page.locator(".canvas-tab.is-active")).toContainText("AWS web app");
  await expect(tabs(page)).toHaveCount(2);
});

test("a template can be opened from the command palette", async ({ page }) => {
  await openCanvas(page);
  await page.keyboard.press("Control+K");
  await page.getByRole("searchbox", { name: "Search commands" }).fill("Template: Flowchart");
  await page.getByRole("option", { name: /Template: Flowchart/ }).first().click();
  await expect(page.getByText("Flowchart opened")).toBeVisible();
});

test("on a phone nothing is wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCanvas(page);
  await page.keyboard.press("Control+K");
  await page.getByRole("searchbox", { name: "Search commands" }).fill("Browse Templates");
  await page.getByRole("option", { name: /Browse Templates/ }).click();
  await expect(screen(page).locator('.templates-card-picture[data-state="ready"]').first()).toBeVisible({ timeout: 20000 });
  expect(await screen(page).evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  await allDrawn(page);
  const painted = await screen(page).locator(".templates-card-picture img").evaluateAll((images) => Promise.all(images.map((image) => image.decode().then(() => image.naturalWidth > 0, () => false))));
  expect(painted).toEqual(Array(TOTAL).fill(true));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tpl-new-phone.png` });
});
