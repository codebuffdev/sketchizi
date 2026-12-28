import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block", viewport: { width: 1400, height: 800 } });

const dock = (page) => page.locator(".mdt-dock-pill");
const press = (page, name) => dock(page).getByRole("button", { name, exact: true }).click();
const pick = (page, name) => dock(page).getByRole("menuitem", { name }).click();
const area = (page) => page.locator("textarea.mdt-source");
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dock-${name}.png` }); };
/** The page as Markdown; the page is back on screen afterwards. */
const text = async (page) => {
  await page.keyboard.press("Control+/");
  const value = await area(page).inputValue();
  await press(page, "Done");
  return value.trim();
};
async function open(page, value) {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--markdown").click();
  await page.locator(".mdt-bar").waitFor();
  await page.keyboard.press("Control+/");
  await area(page).fill(value);
  await expect(page.locator(".sk-icon-library-port").getByText("Icon Library")).toBeHidden(); // the same keys used to open it as well
}
const line = (page, words) => page.locator(".mdt-paper .mdb-edit", { hasText: words });

test("insert and turn into work at the caret", async ({ page }) => {
  await open(page, "First line\n\nSecond line");
  await shot(page, "source");
  await press(page, "Done");
  await line(page, "First").click();
  await press(page, "Insert");
  await shot(page, "insert");
  await pick(page, /^Table/);
  await expect(page.locator(".mdb-table")).toHaveCount(1);
  await line(page, "Second").click();
  await press(page, "Insert");
  await pick(page, /^Heading 2/);
  await page.keyboard.type("Below"); // a new line, and the caret is on it
  await line(page, "First").click();
  await press(page, "Text");
  await pick(page, /^Heading 1/);
  await line(page, "Second").click();
  await press(page, "To-do list ([] )");
  const now = await text(page);
  expect(now.startsWith("# First line")).toBe(true);
  expect(now).toMatch(/- \[ \] Second line\n+## Below$/);
});

test("the rest is behind the three dots", async ({ page }) => {
  await open(page, "# Title\n\nSome words here");
  await press(page, "Done");
  await line(page, "Some words").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" more");
  await press(page, "More");
  await shot(page, "more");
  await pick(page, "Undo");
  await expect(line(page, "Some words")).toHaveText("Some words here");
  await pick(page, "Redo"); // the menu stays open for these
  await expect(line(page, "Some words")).toHaveText("Some words here more");
  await expect(page.locator(".mdt-minimap, .mdt-minimap-card").first()).toBeVisible();
  await dock(page).getByRole("menuitemcheckbox", { name: "Minimap" }).click();
  await expect(page.locator(".mdt-minimap, .mdt-minimap-card")).toHaveCount(0);
  await dock(page).getByRole("menuitemcheckbox", { name: "Outline" }).click();
  await expect(page.locator(".mdt-outline")).toHaveCount(0);
  const size = () => line(page, "Some words").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await press(page, "Increase text size");
  expect(await size()).toBe(before + 1);
  await pick(page, /^Color/);
  await shot(page, "colour");
  await press(page, "Back");
  await pick(page, /^Font/);
  await shot(page, "font");
  await page.keyboard.press("Escape");
  await expect(dock(page).getByRole("menu")).toHaveCount(0);
  await press(page, "More");
  await pick(page, /^Download/);
  const file = page.waitForEvent("download");
  await pick(page, /^Markdown/);
  expect((await file).suggestedFilename()).toMatch(/\.md$/);
  await press(page, "Find and replace");
  await expect(page.locator(".mdt-find")).toBeVisible();
  await press(page, "Find and replace");
  await press(page, "More");
  await page.locator(".mdt-paper h1").click(); // a click on the page closes it
  await expect(dock(page).getByRole("menu")).toHaveCount(0);
  await press(page, "More");
  await pick(page, /^Focus mode/);
  await expect(dock(page)).toBeHidden();
});

test("selected words can become a heading, and Escape only closes the list", async ({ page }) => {
  await open(page, "Some words here");
  await press(page, "Done");
  await line(page, "Some words").dblclick({ position: { x: 20, y: 12 } });
  const bar = page.locator(".mdt-float");
  await bar.getByRole("button", { name: "Text", exact: true }).click();
  await shot(page, "turn");
  await page.keyboard.press("Escape");
  await expect(bar.getByRole("menu")).toHaveCount(0);
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "Text", exact: true }).click();
  await bar.getByRole("menuitem", { name: "Heading 2" }).click();
  expect(await text(page)).toBe("## Some words here");
});

test("the line being written stays above the dock, and every menu fits a low window", async ({ page }) => {
  await open(page, "Start");
  await press(page, "Done");
  await line(page, "Start").click();
  await page.keyboard.press("End");
  for (let i = 0; i < 30; i += 1) { await page.keyboard.press("Enter"); await page.keyboard.type(`line ${i}`); }
  const written = await line(page, "line 29").boundingBox();
  const pill = await dock(page).boundingBox();
  expect(written.y + written.height).toBeLessThanOrEqual(pill.y);
  await page.setViewportSize({ width: 800, height: 420 });
  for (const name of ["Insert", "Text", "More"]) {
    await press(page, name);
    const menu = await dock(page).getByRole("menu").boundingBox();
    expect(menu.y, name).toBeGreaterThan(50);
    expect(menu.x, name).toBeGreaterThanOrEqual(0);
    expect(menu.x + menu.width, name).toBeLessThanOrEqual(800);
    await page.keyboard.press("Escape");
  }
});

test("a phone keeps the row of tools", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  await expect(page.locator(".mdt-status")).toBeVisible();
  await expect(dock(page)).toHaveCount(0);
});
