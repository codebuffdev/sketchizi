import { test, expect } from "@playwright/test";

const KEY = "sketchizi.taskManager.v1";
const open = async (page, tasks, theme = "dark", view = "week") => {
  await page.clock.setFixedTime(new Date(2026, 11, 30, 10));
  await page.addInitScript(([key, data, value]) => {
    localStorage.setItem("diagram-app-theme", value);
    if (!localStorage.getItem(key)) localStorage.setItem(key, data);
  }, [KEY, JSON.stringify({ version: 1, tasks, edges: [], prefs: { view }, meta: { legacyImported: true } }), theme]);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--todo").click();
  await expect(page.locator(".tm-root main")).toBeVisible();
};
const day = (page, name) => page.locator(".tm-day").filter({ has: page.locator("header strong", { hasText: name }) });
const saved = (page) => page.evaluate((key) => Object.fromEntries(JSON.parse(localStorage.getItem(key)).tasks.map((task) => [task.title, task])), KEY);
const TASKS = [
  { id: "a", title: "Plan the launch", dueDate: "2026-12-28", priority: 0, status: "DONE" },
  { id: "b", title: "Weekly meeting", dueDate: "2026-12-28", timeSlot: "10:00", status: "DONE" },
  { id: "c", title: "Call the hall", dueDate: "2026-12-28" },
  { id: "d", title: "Test with users", dueDate: "Today", priority: 0 },
  { id: "e", title: "Lunch with Ana", dueDate: "2026-12-30", timeSlot: "12:30" },
  { id: "f", title: "Write down everything the five people said about it", dueDate: "2026-12-30" },
  { id: "g", title: "Fix the top 3", dueDate: "Tomorrow", priority: 0 },
  { id: "h", title: "Swim", dueDate: "2027-01-02", timeSlot: "09:00" },
  { id: "i", title: "Pick a photo", dueDate: "2026-12-23" },
  { id: "j", title: "Answer the bank", dueDate: "2026-12-21" },
  { id: "k", title: "Buy a phone case" }, { id: "l", title: "Holiday photos" },
];

for (const theme of ["dark", "light"]) test(`the week shows each task on its day (${theme})`, async ({ page }) => {
  await open(page, TASKS, theme);
  await expect(day(page, "Wednesday").locator(".tm-week-title")).toHaveText(["Test with users", "Lunch with Ana", "Write down everything the five people said about it"]);
  await expect(day(page, "Thursday").locator(".tm-week-title")).toHaveText(["Fix the top 3"]);
  await expect(page.locator(".tm-day.is-today header strong")).toHaveText("Wednesday");
  // Nothing runs under the filter rail, and nothing sticks out sideways.
  const rail = await page.locator(".tm-rail").boundingBox();
  expect((await day(page, "Monday").boundingBox()).x).toBeGreaterThan(rail.x + rail.width);
  expect(await page.locator(".tm-workspace").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/week-${theme}.png` });
});

test("adding under a day, ticking off, and the same list in List", async ({ page }) => {
  await open(page, TASKS);
  await page.getByLabel("Add for Friday").fill("14:00 Call Leo p0");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Clean up tomorrow");
  await page.keyboard.press("Enter");
  await expect(day(page, "Friday").locator(".tm-week-title")).toHaveText(["Call Leo", "Clean up tomorrow"]);
  expect((await saved(page))["Call Leo"]).toMatchObject({ dueDate: "2027-01-01", timeSlot: "14:00", priority: 0 });
  await page.getByRole("checkbox", { name: "Mark Buy a phone case complete" }).click();
  await expect(page.getByRole("checkbox", { name: "Mark Buy a phone case incomplete" })).toBeVisible();
  await page.getByRole("tab", { name: "List" }).click();
  await expect(page.locator(".tm-row", { hasText: "Call Leo" })).toBeVisible();
  await expect(page.locator(".tm-row", { hasText: "Buy a phone case" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Week" }).click();
  await expect(page.locator(".tm-anyday .tm-week-title")).toHaveText(["Holiday photos"]);
});

test("dragging a task to another day, and to no day", async ({ page }) => {
  await open(page, TASKS);
  await page.locator('[data-task-id="e"]').dragTo(day(page, "Sunday"));
  await expect(day(page, "Sunday").locator(".tm-week-title")).toHaveText(["Lunch with Ana"]);
  await page.locator('[data-task-id="h"]').dragTo(page.locator(".tm-anyday"));
  await expect(page.locator(".tm-anyday .tm-week-title")).toContainText(["Swim"]);
  const now = await saved(page);
  expect([now["Lunch with Ana"].dueDate, now.Swim.dueDate]).toEqual(["2027-01-03", ""]);
  await expect(page.locator(".tm-day.is-over")).toHaveCount(0);
});

test("what was left moves to today, with Undo, and other weeks stay to look at", async ({ page }) => {
  await open(page, TASKS);
  await page.getByRole("button", { name: "Move Call the hall to today" }).click();
  await expect(day(page, "Wednesday")).toContainText("Call the hall");
  await expect(page.locator(".tm-week-left .tm-week-title")).toHaveText(["Pick a photo", "Answer the bank"]);
  await page.getByRole("button", { name: "Move to today", exact: true }).click();
  await expect(day(page, "Wednesday").locator(".tm-week-title")).toHaveCount(6);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".tm-week-left .tm-week-title")).toHaveText(["Pick a photo", "Answer the bank"]);
  await page.getByRole("button", { name: "Week before" }).click();
  await expect(day(page, "Wednesday").locator(".tm-week-title")).toHaveText(["Pick a photo"]);
  await page.getByRole("button", { name: "This week", exact: true }).click();
  await expect(page.locator(".tm-day.is-today")).toBeVisible();
});

test("a title opens the task, and the keys follow the week", async ({ page }) => {
  await open(page, TASKS);
  await page.keyboard.press("j");
  await expect(page.locator(".tm-week-task.is-focused")).toHaveAttribute("data-task-id", "a");
  await page.locator(".tm-week-title", { hasText: "Test with users" }).click();
  await expect(page.getByRole("dialog", { name: "Task", exact: true })).toBeVisible();
  await expect(page.getByLabel("Due date")).toHaveValue("2026-12-30");
  await page.getByLabel("Due date").fill("2027-01-01");
  await page.getByRole("button", { name: "Close task" }).click();
  await expect(day(page, "Friday").locator(".tm-week-title")).toHaveText(["Test with users"]);
});

for (const [width, height] of [[1024, 768], [390, 844]]) test(`the week fits ${width} wide`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, TASKS);
  await page.setViewportSize({ width, height });
  expect(await page.locator(".tm-workspace").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/week-${width}.png`, fullPage: false });
  // The week has the whole width, and the title bar and the dock leave it and its buttons free.
  const box = (selector) => page.locator(selector).first().boundingBox();
  const right = (part) => part.x + part.width;
  if (width > 760) {
    const days = await box(".tm-week-days");
    expect(days.x).toBeGreaterThanOrEqual(0);
    expect(right(days)).toBeLessThanOrEqual(width);
    expect(days.y).toBeGreaterThan(56);
    return;
  }
  // A phone: the filters are a row at the foot, and the last thing on the page scrolls clear of it. The page has its full width.
  await page.locator(".tm-anyday").evaluate((node) => { for (let el = node; el; el = el.parentElement) el.scrollTop = el.scrollHeight; });
  const last = await box(".tm-anyday");
  expect(last.y + last.height).toBeLessThan((await box(".tm-rail")).y);
  expect(last.x).toBeLessThan(20);
  await page.locator(".tm-week-strip").scrollIntoViewIfNeeded();
  await expect(page.locator(".tm-day:visible")).toHaveCount(1);
  await page.locator(".tm-week-strip").getByRole("button", { name: /^Saturday/ }).click();
  await expect(page.locator(".tm-day:visible .tm-week-title")).toHaveText(["Swim"]);
});

test("what has no day waits beside the week, and an empty day that is over takes little room", async ({ page }) => {
  await open(page, TASKS.filter((task) => task.dueDate !== "2026-12-28"));
  const box = (locator) => locator.boundingBox();
  const side = await box(page.locator(".tm-anyday"));
  expect(side.x + side.width).toBeLessThan((await box(day(page, "Monday"))).x);
  expect((await box(day(page, "Monday"))).width).toBeLessThan(50);
  expect((await box(day(page, "Wednesday"))).width).toBeGreaterThan((await box(day(page, "Thursday"))).width);
  await page.locator('[data-task-id="d"]').dragTo(day(page, "Monday"));
  await expect(day(page, "Monday").locator(".tm-week-title")).toHaveText(["Test with users"]);
  await page.locator(".tm-anyday .tm-week-task", { hasText: "Holiday photos" }).hover();
  await page.getByRole("button", { name: "Move Holiday photos to today" }).click();
  await expect(day(page, "Wednesday")).toContainText("Holiday photos");
});
