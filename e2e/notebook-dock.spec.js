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
  await expect(page.locator(".icon-lib")).toBeHidden(); // the same keys used to open it as well
}
const line = (page, words) => page.locator(".mdt-paper .mdb-edit", { hasText: words });

const view = (page) => page.locator(".mdt-view-bar");
const pressView = (page, name) => view(page).getByRole("button", { name, exact: true }).click();
const focusMode = async (page) => { await pressView(page, "Focus mode"); };
const toggleMore = async (page, name) => { await press(page, "More"); await dock(page).getByRole("menuitemcheckbox", { name }).click(); };
const toggleIn = async (page, name) => { await pressView(page, "View options"); await page.getByRole("dialog", { name: "View" }).getByRole("switch", { name }).click(); await page.keyboard.press("Escape"); };

test("insert and turn into work at the caret", async ({ page }) => {
  await open(page, "First line\n\nSecond line");
  await shot(page, "source");
  await press(page, "Done");
  await line(page, "First").click();
  await press(page, "Insert");
  await shot(page, "insert");
  await pick(page, /^Table/);
  await expect(page.locator(".mdb-table")).toHaveCount(1);
  await line(page, "Second").click({ position: { x: 20, y: 12 } }); // the tools of the table stand over the end of the line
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

test("the view is in the bar below, the rest behind the three dots", async ({ page }) => {
  await open(page, "# Title\n\nSome words here");
  await press(page, "Done");
  await line(page, "Some words").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" more");
  await page.keyboard.press("Control+z");
  await expect(line(page, "Some words")).toHaveText("Some words here");
  await page.keyboard.press("Control+y");
  await expect(line(page, "Some words")).toHaveText("Some words here more");
  await expect(page.locator(".mdt-minimap, .mdt-minimap-card").first()).toBeVisible();
  await toggleMore(page, "Minimap");
  await expect(page.locator(".mdt-minimap, .mdt-minimap-card")).toHaveCount(0);
  await toggleMore(page, "Outline");
  await expect(page.locator(".mdt-outline")).toHaveCount(0);
  const size = () => line(page, "Some words").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await page.keyboard.press("Control+=");
  await expect.poll(size).toBe(before + 1);
  await page.keyboard.press("Control+-");
  await expect.poll(size).toBe(before);
  await line(page, "Some words").hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(size).toBe(before + 1);
  await pressView(page, `Text size, ${before + 1} pixels`);
  expect(await size()).toBe(before);
  const width = () => page.locator(".mdt-paper").evaluate((el) => el.offsetWidth);
  const column = await width();
  await toggleIn(page, "Wide page");
  expect(await width()).toBeGreaterThan(column + 200);
  await toggleIn(page, "Wide page");
  expect(await width()).toBe(column);
  await press(page, "Text");
  await shot(page, "text");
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
  await press(page, "More");
  await dock(page).getByRole("menuitemcheckbox", { name: "Find and replace" }).click();
  await expect(page.getByLabel("Find", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".mdt-find")).toHaveCount(0);
  await press(page, "More");
  await page.locator(".mdt-paper h1").click(); // a click on the page closes it
  await expect(dock(page).getByRole("menu")).toHaveCount(0);
  await focusMode(page);
  await expect(dock(page).getByRole("button", { name: "Insert" })).toHaveCount(0);
  await expect(dock(page).getByRole("button", { name: "Exit focus mode" })).toBeVisible();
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

test("every sign in the bar above selected words has its full size", async ({ page }) => {
  await open(page, "Some words here");
  await press(page, "Done");
  await line(page, "Some words").dblclick({ position: { x: 20, y: 12 } });
  const signs = await page.locator(".mdt-float").evaluate((bar) => [...bar.querySelectorAll("button")].map((button) => {
    const box = button.getBoundingClientRect(), svgs = [...button.querySelectorAll("svg")];
    return { name: button.title, whole: svgs.every((svg) => svg.getBoundingClientRect().width === Number(svg.getAttribute("width"))),
      inside: [...button.children].every((child) => child.getBoundingClientRect().left >= box.left && child.getBoundingClientRect().right <= box.right) };
  }));
  expect(signs.length).toBe(9);
  expect(signs.filter((sign) => !sign.whole || !sign.inside)).toEqual([]);
});

test("the dock stands at the left and covers neither the outline nor the page, and every menu fits a low window", async ({ page }) => {
  await open(page, Array.from({ length: 30 }, (_, i) => `## Heading ${i}\n\nwords ${i}`).join("\n\n"));
  await press(page, "Done");
  const right = async () => { const box = await dock(page).boundingBox(); expect(box.x).toBeLessThan(20); expect(box.height).toBeGreaterThan(box.width * 5); expect(Math.abs(box.y + box.height / 2 - (page.viewportSize().height + 54) / 2)).toBeLessThan(3); return box.x + box.width; };
  await page.locator(".mdt-outline").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  expect((await page.locator(".mdt-outline").boundingBox()).x).toBeGreaterThanOrEqual(await right());
  await toggleMore(page, "Outline");
  for (const width of [1400, 1000, 800]) {
    await page.setViewportSize({ width, height: 420 });
    await line(page, "words 3").last().click();
    const first = width > 1100 ? page.locator(".mdb-handle:visible").first() : line(page, "words 3").last(); // no handles in a narrow window
    expect((await first.boundingBox()).x, String(width)).toBeGreaterThanOrEqual(await right());
  }
  for (const name of ["Insert", "Text", "More"]) {
    await press(page, name);
    const menu = await dock(page).getByRole("menu").boundingBox();
    expect(menu.y, name).toBeGreaterThan(40);
    expect(menu.x, name).toBeGreaterThanOrEqual(await right());
    expect(menu.y + menu.height, name).toBeLessThanOrEqual(420);
    await page.keyboard.press("Escape");
  }
});

test("focus mode has its few buttons in the dock, in the same place, and the page stays clear of it", async ({ page }) => {
  await open(page, Array.from({ length: 30 }, (_, i) => `## Heading ${i}\n\nwords ${i}`).join("\n\n"));
  await press(page, "Done");
  const x = (await dock(page).boundingBox()).x;
  await focusMode(page);
  await expect(page.locator(".app.is-zen-mode")).toHaveCount(1);
  await expect(dock(page).getByRole("button")).toHaveCount(4);
  await expect(page.locator(".sk-hud-dock")).toBeHidden();
  const clear = async (first) => { const box = await dock(page).boundingBox(); expect(box.x).toBe(x); expect((await first.boundingBox()).x).toBeGreaterThanOrEqual(box.x + box.width); };
  for (const width of [1900, 1300, 1120, 800]) {
    await page.setViewportSize({ width, height: 800 });
    await line(page, "words 3").last().click();
    await clear(width > 1100 ? page.locator(".mdb-handle:visible").first() : line(page, "words 3").last());
  }
  await page.setViewportSize({ width: 1400, height: 800 });
  await press(page, "Toggle outline");
  await clear(page.locator(".mdt-outline"));
  await press(page, "Toggle minimap");
  await expect(page.locator(".mdt-minimap")).toBeVisible();
  await shot(page, "zen");
  await press(page, "Save to Notion");
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "Exit focus mode");
  await expect(page.locator(".app.is-zen-mode")).toHaveCount(0);
  await expect(dock(page).getByRole("button", { name: "Insert" })).toBeVisible();
});

test("the outline stands right beside the tools, the text starts 32px after it and is no wider than 900px", async ({ page }) => {
  await open(page, `# Title\n\n${"words and more words ".repeat(40)}\n\n## Part`);
  await press(page, "Done");
  const edges = (selector) => page.locator(selector).first().evaluate((el) => { const box = el.getBoundingClientRect(); return [box.left, box.right].map(Math.round); });
  for (const [width, right] of [[1920, 1204], [1440, 1204], [1024, null]]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => edges(".mdt-outline")).toEqual([76, 272]);
    const text = await edges(".mdt-paper .mdt-h");
    expect(text[0]).toBe(304);
    if (right) expect(text[1]).toBe(right); else expect(text[1]).toBeLessThanOrEqual(width);
  }
});
