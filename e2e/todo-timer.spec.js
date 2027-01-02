import { test, expect } from "@playwright/test";

const KEY = "sketchizi.taskManager.v1";
const TASKS = [
  { id: "a", title: "Plan the launch", dueDate: "2026-12-30", priority: 0, subtasks: [{ id: "s", title: "Pick a date", done: false }] },
  { id: "b", title: "Test the form", dueDate: "2026-12-30" }, { id: "c", title: "Answer the bank", dueDate: "2026-12-21" },
  { id: "d", title: "Release notes", dueDate: "2026-12-31" }, { id: "e", title: "Holiday photos" },
];
const open = async (page, edges = []) => {
  await page.clock.install({ time: new Date(2026, 11, 30, 10) });
  await page.addInitScript(([key, tasks, edges]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, tasks, edges, prefs: { view: "list" }, meta: { legacyImported: true } })); }, [KEY, TASKS, edges]);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--todo").click();
  await expect(page.locator(".tm-root main")).toBeVisible();
};
const row = (page, title) => page.locator(".tm-row", { hasText: title });
const pill = (page) => page.locator(".ob-timer");
const panel = (page) => page.getByRole("dialog", { name: "Timer" });

test("a Pomodoro, its break and back to work, from the top bar of any tab", async ({ page }) => {
  await page.addInitScript(() => { window.notes = 0; const { start } = OscillatorNode.prototype; OscillatorNode.prototype.start = function (...at) { if (this.context.state === "running") window.notes += 1; return start.apply(this, at); }; });
  await open(page);
  await expect(pill(page)).toHaveCount(0);
  await row(page, "Test the form").hover();
  await page.getByRole("button", { name: "Start focus timer for Test the form" }).click();
  await expect(pill(page)).toContainText("Test the form");
  expect(await pill(page).locator("> span").evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(0); // the tails of g and p are not cut
  await expect(page.locator(".tm-dial")).toHaveCount(0);
  await expect(page).toHaveTitle(/^2[45]:\d\d · Test the form$/);
  await page.locator(".canvas-tab", { hasText: "Canvas 1" }).click();
  await expect(pill(page)).toBeVisible();
  await page.clock.fastForward("25:01");
  await expect(panel(page)).toContainText("Well done, 25 minutes");
  await expect(panel(page)).toContainText("1 today");
  expect(await page.evaluate(() => window.notes)).toBe(2);
  expect(await panel(page).locator(".ob-timer-actions").evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  await panel(page).getByRole("button", { name: "Start break, 5 min" }).click();
  await expect(pill(page)).toContainText("Break");
  await page.clock.fastForward("05:01");
  await expect(panel(page)).toContainText("The break is over");
  expect(await page.evaluate(() => window.notes)).toBe(4);
  await panel(page).getByRole("button", { name: "Back to work" }).click();
  await expect(pill(page)).toContainText("Test the form");
  await pill(page).click();
  await panel(page).getByRole("button", { name: "45 minutes" }).click();
  await expect(panel(page).getByRole("timer")).toContainText("44:");
  await expect(panel(page)).toContainText(/ends 11:1\d/);
  expect((await panel(page).boundingBox()).height).toBeLessThan(230);
  expect(await panel(page).evaluate((node) => [...node.querySelectorAll("button, input")].filter((part) => part.getBoundingClientRect().right > node.getBoundingClientRect().right - 8).length)).toBe(0);
  await panel(page).getByRole("button", { name: "Test the form" }).click();
  await expect(page.getByRole("dialog", { name: "Task", exact: true })).toBeVisible();
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(pill(page)).toHaveCount(0);
  await expect(page.locator(".tm-focus-time")).toHaveText("1 pomodoro25m today25m this week25m in total");
  // The time stays when its task is deleted, also after a reload.
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row(page, "Test the form")).toHaveCount(0);
  await expect(page.locator(".tm-focus-time")).toContainText("25m in total");
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).past.map((item) => item.duration), KEY)).toEqual([25]);
});

test("a tag is given in the open task, has one colour everywhere, and one click shows only its group", async ({ page }) => {
  await open(page);
  const drawer = page.getByRole("dialog", { name: "Task", exact: true }), group = page.getByRole("group", { name: "Tags" });
  await expect(group).toHaveCount(0);
  await row(page, "Test the form").click();
  await drawer.getByRole("button", { name: "Tag: none. Change" }).click();
  await page.keyboard.type("Side project");
  await page.keyboard.press("Enter");
  await expect(drawer.getByRole("button", { name: "Tag: Side-project. Change" })).toBeFocused();
  await expect(group.getByRole("button")).toHaveText(["#Side-project1"]);
  await row(page, "Release notes").click();
  await drawer.getByRole("button", { name: "Tag: none. Change" }).click();
  await drawer.getByRole("option", { name: "#Side-project" }).click();
  await drawer.getByRole("button", { name: "Close task" }).click();
  await page.getByRole("textbox", { name: "New task" }).fill("Water the plants #home");
  await page.keyboard.press("Enter");
  await expect(group.getByRole("button")).toHaveText(["#Side-project2", "#home1"]);
  const colour = (place) => place.locator(".tm-tag-dot").first().evaluate((dot) => getComputedStyle(dot).backgroundColor);
  expect(await colour(row(page, "Release notes"))).toBe(await colour(group));
  expect(await colour(row(page, "Water the plants"))).not.toBe(await colour(group));

  await row(page, "Release notes").getByRole("button", { name: "#Side-project" }).click();   // the tag, not the task
  await expect(drawer).toHaveCount(0);
  await expect(page.locator(".tm-row-title")).toHaveText(["Test the form", "Release notes"]);
  await page.getByRole("textbox", { name: "New task" }).fill("Fix the logo");
  await page.keyboard.press("Enter");
  await expect(row(page, "Fix the logo")).toContainText("#Side-project");
  await page.getByRole("tab", { name: "Board" }).click();
  await expect(page.locator(".tm-card")).toHaveCount(3);
  await group.getByRole("button", { name: "#Side-project" }).click();
  await expect(page.locator(".tm-card")).toHaveCount(7);
});

test("a length can be typed in hours, and is said in hours", async ({ page }) => {
  await open(page);
  await row(page, "Test the form").click();
  const drawer = page.getByRole("dialog", { name: "Task", exact: true }), other = drawer.getByRole("textbox", { name: /^Another length/ });
  for (const [typed, shown, words] of [["2h", "2h", "2 hours"], ["1.5h", "1h 30m", "1 hour 30 minutes"], ["120", "2h", "2 hours"], ["1:15", "1h 15m", "1 hour 15 minutes"]]) {
    await other.fill(typed);
    await page.keyboard.press("Enter");
    await expect(other).toHaveValue(shown);
    await expect(drawer.getByRole("button", { name: `Focus for ${words}` })).toBeVisible();
    expect(await other.evaluate((field) => field.scrollWidth - field.clientWidth)).toBeLessThanOrEqual(0);
  }
  await other.fill("soon");
  await page.keyboard.press("Enter");
  await expect(other).toHaveValue("1h 15m"); // no length: nothing changes
});

test("the list goes by day, late tasks move to today with Undo, and a typed day is understood", async ({ page }) => {
  await open(page);
  const names = page.locator(".tm-group h2");
  await expect(names).toHaveText([/^Late1/, /^Today2/, /^Next days1/, /^Any day1/]);
  await expect(page.locator(".tm-title")).toContainText("3 left today");
  await page.getByRole("button", { name: "Move to today" }).click();
  await expect(names).toHaveText([/^Today3/, /^Next days1/, /^Any day1/]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(names.first()).toContainText("Late");
  await page.getByLabel("New task").fill("Call Leo friday 14:00");
  await expect(page.locator(".tm-parse-preview")).toContainText("14:00");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Next days" }).locator(".tm-row", { hasText: "Call Leo" })).toContainText("14:00");
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).tasks.find((task) => task.title === "Call Leo"), KEY);
  expect(saved).toMatchObject({ dueDate: "2027-01-01", timeSlot: "14:00" });
});

test("an open task stands beside the list, which stays in reach", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await row(page, "Plan the launch").click();
  const side = page.getByRole("dialog", { name: "Task", exact: true });
  await expect(side.getByRole("button", { name: "Focus for 25 minutes" })).toBeVisible();
  const list = await row(page, "Plan the launch").boundingBox(), box = await side.boundingBox();
  expect(list.x + list.width).toBeLessThanOrEqual(box.x);
  await side.getByLabel("Notes").fill("Ask Ana");
  await row(page, "Release notes").click();
  await expect(side.getByLabel("Task title")).toHaveValue("Release notes");
  await row(page, "Plan the launch").click();
  await expect(side.getByLabel("Notes")).toHaveValue("Ask Ana");
  await row(page, "Plan the launch").click();
  await expect(side).toHaveCount(0);
});

test("the open task covers neither the view switch nor, in the Graph, its own card", async ({ page }) => {
  await open(page);
  const side = page.getByRole("dialog", { name: "Task", exact: true });
  for (const width of [1240, 1440, 2000]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("tab", { name: "Graph" }).click();
    const cards = page.locator("[data-graph-card]");
    for (let i = 0; i < await cards.count(); i += 1) {
      await cards.nth(i).locator(".tm-node-title").click();
      await expect(side).toBeVisible();
      const left = await side.evaluate((node) => node.offsetLeft);
      const tabs = await page.getByRole("tablist", { name: "Task view" }).boundingBox();
      expect(tabs.x + tabs.width).toBeLessThanOrEqual(left);
      await expect.poll(async () => { const card = await cards.nth(i).boundingBox(); return card.x + card.width; }).toBeLessThanOrEqual(left);
      await page.getByRole("button", { name: "Close task" }).click();
    }
  }
});

test("removing a link says so in one line, and Undo brings it back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, [{ id: "ab", from: "a", to: "b" }]);
  await page.getByRole("tab", { name: "Graph" }).click();
  const lines = page.locator(".tm-wire-hit");
  await expect(lines.first()).toBeAttached();
  const count = await lines.count();
  await lines.first().dispatchEvent("click");
  const note = page.locator(".tm-toast");
  await expect(note).toContainText("Link removed");
  await expect(lines).toHaveCount(count - 1);
  expect((await note.boundingBox()).height).toBeLessThanOrEqual(44);
  await note.getByRole("button", { name: "Undo" }).click();
  await expect(lines).toHaveCount(count);
  await expect(note).toHaveCount(0);
});

test("a phone keeps the round timer, and it offers the break", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await row(page, "Test the form").hover();
  await page.getByRole("button", { name: "Start focus timer for Test the form" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".tm-dial")).toBeVisible();
  await page.clock.fastForward("25:01");
  const start = page.locator(".tm-dialcard").getByRole("button", { name: "Take 5 minutes" });
  await expect(start).toBeVisible();
  expect(await start.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  await start.click();
  await expect(page.locator(".tm-dial-time")).toHaveText(/^0[45]:/);
});

test("Board and Graph say what waits, and start the timer like the List", async ({ page }) => {
  await open(page, [{ id: "x", from: "a", to: "d" }]);
  const view = (name) => page.locator(".tm-seg").getByRole("tab", { name }).click();
  await view("Board");
  const cards = page.locator(".tm-column").first().locator(".tm-card-title");
  await expect(cards).toHaveText([/^Answer the bank/, /^Plan the launch/, /^Test the form/, /^Holiday photos/, /^Release notes/]);
  await expect(page.locator(".tm-card", { hasText: "Release notes" })).toContainText("Waits for Plan the launch");
  await page.locator(".tm-card", { hasText: "Test the form" }).hover();
  await page.getByRole("button", { name: "Start focus timer for Test the form" }).click();
  await expect(pill(page)).toContainText("Test the form");
  await expect(page.getByRole("dialog", { name: "Task", exact: true })).toHaveCount(0);
  await view("Graph");
  await expect(page.locator(".tm-node", { hasText: "Release notes" })).toContainText("Waits");
  await page.locator(".tm-node", { hasText: "Holiday photos" }).hover();
  await page.getByRole("button", { name: "Start focus timer for Holiday photos" }).click();
  await expect(pill(page)).toContainText("Holiday photos");
});

test("in the Graph a line goes around the cards between", async ({ page }) => {
  await open(page, [{ id: "x", from: "a", to: "d" }, { id: "y", from: "e", to: "a" }, { id: "z", from: "e", to: "d" }]);
  await page.locator(".tm-seg").getByRole("tab", { name: "Graph" }).click();
  // Which cards lie over a line, apart from its own two ends.
  const covered = () => page.evaluate(() => [...document.querySelectorAll("g[data-edge-from]")].flatMap((group) => {
    const path = group.querySelector(".tm-wire"), length = path.getTotalLength(), world = path.getScreenCTM();
    const own = [group.dataset.edgeFrom, group.dataset.edgeTo];
    const boxes = [...document.querySelectorAll(".tm-node")].filter((node) => !own.includes(node.dataset.taskId)).map((node) => node.getBoundingClientRect());
    return Array.from({ length: 200 }, (_, i) => path.getPointAtLength(length * i / 199).matrixTransform(world))
      .filter((at) => boxes.some((box) => at.x > box.left + 1 && at.x < box.right - 1 && at.y > box.top + 1 && at.y < box.bottom - 1));
  }).length);
  await expect(page.locator(".tm-wire")).toHaveCount(3);
  expect(await covered()).toBe(0);
});

test("a long chain in the Graph goes on in the next row, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, [{ id: "1", from: "a", to: "b" }, { id: "2", from: "b", to: "c" }, { id: "3", from: "c", to: "d" }, { id: "4", from: "d", to: "e" }]);
  await page.locator(".tm-seg").getByRole("tab", { name: "Graph" }).click();
  for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".tm-node").first()).toBeVisible();
    expect(await page.locator(".tm-workspace, .tm-graph").evaluateAll((parts) => parts.filter((part) => getComputedStyle(part).overflowX !== "visible" && part.scrollWidth > part.clientWidth).length)).toBe(0);
    const box = (id) => page.locator(`.tm-node[data-task-id="${id}"]`).boundingBox();
    if (width === 900) await expect.poll(async () => (await box("e")).y - (await box("a")).y).toBeGreaterThan(60);
    const last = await box("e");
    expect(last.x + last.width).toBeLessThan(width);
  }
});

test("the Graph puts every card in its place: linked tasks in a row, the rest below, and it stays on the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, [{ id: "x", from: "a", to: "d" }]);
  await page.locator(".tm-seg").getByRole("tab", { name: "Graph" }).click();
  const box = (title) => page.locator(".tm-node", { hasText: title }).boundingBox();
  const [plan, notes, bank] = [await box("Plan the launch"), await box("Release notes"), await box("Answer the bank")];
  expect(notes.y).toBe(plan.y);
  expect(notes.x).toBeGreaterThan(plan.x + plan.width);
  expect(bank.y).toBeGreaterThan(plan.y + plan.height);
  await expect(page.locator(".tm-graph-loose")).toHaveText("Not linked3");
  // Dragging the empty page or turning the wheel moves nothing out of sight.
  await page.mouse.move(700, 800); await page.mouse.down(); await page.mouse.move(200, 200, { steps: 4 }); await page.mouse.up();
  await page.mouse.wheel(0, 600);
  await expect(page.locator(".tm-node", { hasText: "Plan the launch" })).toBeInViewport();
  // A line drawn from a dot: the card moves up behind the one it waits for.
  const dot = await page.getByRole("button", { name: "Connect from Release notes" }).boundingBox();
  await page.mouse.move(dot.x + 7, dot.y + 7); await page.mouse.down();
  await page.mouse.move(bank.x + 60, bank.y + 40, { steps: 6 }); await page.mouse.up();
  await expect(page.locator(".tm-wire")).toHaveCount(2);
  await expect.poll(async () => (await box("Answer the bank")).y).toBe((await box("Release notes")).y);
  await page.getByLabel(/^Add a task/).or(page.locator(".tm-quickadd-input")).first().fill("Buy stamps");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tm-node", { hasText: "Buy stamps" })).toBeInViewport();
});

test("the timer's panel links to its task, and the circle before it ticks the task off", async ({ page }) => {
  await open(page);
  await row(page, "Test the form").hover();
  await page.getByRole("button", { name: "Start focus timer for Test the form" }).click();
  await page.locator(".canvas-tab", { hasText: "Canvas 1" }).click();
  await pill(page).click();
  const link = panel(page).getByRole("button", { name: "Test the form" });
  await expect(link.locator("svg")).toBeVisible();
  await panel(page).getByRole("button", { name: "Pause" }).click();
  await expect(panel(page)).toContainText("Paused");
  await panel(page).getByRole("button", { name: "Stopwatch" }).click();
  await panel(page).getByRole("button", { name: /^(Start|Continue)$/ }).click();
  await expect(panel(page)).toContainText(/Stopwatch\s*since 10:\d\d/);
  await link.click();
  await expect(page.getByRole("dialog", { name: "Task", exact: true }).getByLabel("Task title")).toHaveValue("Test the form");
  await pill(page).click();
  await panel(page).getByRole("button", { name: "Task done" }).click();
  await expect(pill(page)).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).tasks.find((task) => task.id === "b").status, KEY)).toBe("DONE");
});
