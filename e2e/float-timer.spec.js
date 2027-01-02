import { expect, test } from "@playwright/test";

const KEY = "sketchizi.taskManager.v1";
const TASKS = [{ id: "a", title: "How the network works: one idea at a time", dueDate: "2026-12-30" }, { id: "b", title: "Test the form", dueDate: "2026-12-30" }];
const NOON = new Date(2026, 11, 30, 10);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/float-${name}.png` }); };
const open = async (page) => {
  await page.clock.install({ time: NOON });
  await page.addInitScript(([key, tasks]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, tasks, edges: [], prefs: { view: "list" }, meta: { legacyImported: true } })); }, [KEY, TASKS]);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--todo").click();
  await expect(page.locator(".tm-root main")).toBeVisible();
};
const press = async (page, title) => { await page.locator(".tm-row", { hasText: title }).hover(); await page.getByRole("button", { name: `Start focus timer for ${title}` }).click(); };
const floating = (page) => page.evaluate(() => Boolean(window.documentPictureInPicture.window));
const float = async (page, context) => { await page.locator(".ob-timer").click(); const [small] = await Promise.all([context.waitForEvent("page"), panel(page).getByRole("button", { name: "Keep on top of other windows" }).click()]); return small; };
const icon = (page) => page.evaluate(() => [...document.head.querySelectorAll("link[rel='icon']")].map((link) => link.getAttribute("href")));
const panel = (page) => page.getByRole("dialog", { name: "Timer" });

test("the timer floats until Stop: pause, time is up, the break and back to work", async ({ page, context }) => {
  await open(page);
  expect(await floating(page)).toBe(false);
  await press(page, TASKS[0].title);
  const small = await float(page, context);
  await expect(small.locator("span")).toHaveText(TASKS[0].title);
  await expect(small.locator("b")).toHaveText(/^2[45]:\d\d$/);
  await expect(small.locator("img")).toBeVisible();
  expect(await small.locator("img").evaluate(async (image) => { await image.decode(); return image.naturalWidth; })).toBe(48);
  await shot(small, "focus");
  await small.locator(".ft").hover();
  await expect(small.locator("b")).toBeHidden();
  await shot(small, "hover");
  await small.getByRole("button", { name: "Pause" }).click();
  await expect(small.locator("span")).toHaveText("Paused");
  await expect(page.locator(".ob-timer")).toBeVisible();
  await shot(small, "paused");
  await small.getByRole("button", { name: "Continue" }).click();
  await expect(small.locator("span")).toHaveText(TASKS[0].title);
  await page.clock.fastForward("25:01");
  await expect(small.locator("span")).toHaveText("Time is up");
  await shot(small, "over");
  await small.getByRole("button", { name: "5 min break" }).click();
  await expect(small.locator("span")).toHaveText("Break");
  await expect(small.locator("b")).toHaveText(/^0?[45]:\d\d$/);
  await shot(small, "break");
  await page.clock.fastForward("05:01");
  await expect(small.locator("span")).toHaveText("Break is over");
  await shot(small, "back");
  await small.getByRole("button", { name: "Back to work" }).click();
  await expect(small.locator("span")).toHaveText(TASKS[0].title);
  if (!await panel(page).isVisible()) await page.locator(".ob-timer").click();
  await shot(page, "panel");
  await panel(page).getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => floating(page)).toBe(false);
});

test("the small window opens from the panel only, and closes there too", async ({ page, context }) => {
  await open(page);
  await press(page, "Test the form");
  await expect(page.locator(".ob-timer")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await floating(page)).toBe(false);
  const small = await float(page, context);
  await expect(small.locator("span")).toHaveText("Test the form");
  await panel(page).getByRole("button", { name: "Close the small window" }).click();
  await expect.poll(() => floating(page)).toBe(false);
});

test("the browser tab is the timer: a ring for its icon, the time and the task for its name", async ({ page }) => {
  await open(page);
  const own = await icon(page), title = await page.title();
  expect(own.length).toBeGreaterThan(0);
  await press(page, "Test the form");
  await expect(page).toHaveTitle(/^2[45]:\d\d · Test the form$/);
  const [first, ...more] = await icon(page);
  expect(more).toEqual([]);
  expect(first).toMatch(/^data:image\/png/);
  await page.clock.fastForward("10:00");
  await expect(page).toHaveTitle(/^1[45]:\d\d · Test the form$/);
  await expect.poll(() => icon(page)).not.toEqual([first]);
  await page.locator(".ob-timer").click();
  await panel(page).getByRole("button", { name: "Pause" }).click();
  await expect(page).toHaveTitle(title);
  expect(await icon(page)).toEqual(own);
  await panel(page).getByRole("button", { name: "Continue" }).click();
  await page.clock.fastForward("15:01");
  await expect(page).toHaveTitle("Time is up · Test the form");
  await panel(page).getByRole("button", { name: "Start break, 5 min" }).click();
  await expect(page).toHaveTitle(/^0?[45]:\d\d · Break$/);
  await page.locator(".ob-timer").click();
  await panel(page).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page).toHaveTitle(title);
  expect(await icon(page)).toEqual(own);
});

test("a browser without such windows offers nothing", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "documentPictureInPicture", { value: undefined }); });
  await open(page);
  await press(page, "Test the form");
  await page.locator(".ob-timer").click();
  await expect(panel(page).getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "Keep on top of other windows" })).toHaveCount(0);
});
