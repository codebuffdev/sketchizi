import { test, expect } from "@playwright/test";
import { PHONE, newOnPhone, openOnPhone } from "./phone-steps.js";

test.use({ ...PHONE, serviceWorkers: "block" });

const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const button = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const sheet = (page) => page.locator(".ph-sheet");
/** Whatever floats: inside the screen, and nothing on top of another. */
const BARS = [".ph-bar", ".ph-tools", ".ph-ideas", ".ph-style", ".ph-corner", ".ph-hint", ".ph-float", ".sk-map-wrap", ".nl-test", ".sd-test"];
async function clear(page, note = "") {
  const boxes = await page.evaluate((all) => all.flatMap((name) => [...document.querySelectorAll(name)].map((el) => ({ name, el }))).filter(({ el }) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden").map(({ name, el }) => ({ name, ...el.getBoundingClientRect().toJSON() })), BARS);
  const width = await page.evaluate(() => innerWidth);
  for (const [i, a] of boxes.entries()) {
    expect(a.left, `${a.name} ${note}`).toBeGreaterThanOrEqual(0); expect(a.right, `${a.name} ${note}`).toBeLessThanOrEqual(width);
    for (const b of boxes.slice(i + 1)) expect(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1, `${a.name} and ${b.name} ${note}`).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const width of [390, 360]) test(`every kind opens from Home, and nothing lies on anything else (${width})`, async ({ page }) => {
  test.setTimeout(60_000);
  const errors = []; page.on("pageerror", (error) => { if (!/addEventListener/.test(error.message)) errors.push(error.message); });
  await page.setViewportSize({ width, height: 780 });
  await page.goto("/?editor=1");
  for (const mode of ["infinity", "thinking", "network", "system-design", "markdown", "todo"]) {
    await newOnPhone(page, mode);
    await clear(page, mode);
    await shoot(page, `ph-${mode}-${width}`);
    await button(page, "Home").click();
    await expect(page.locator(".ph-home")).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("Home has Files, Tasks and You, and the back button of the browser is not needed", async ({ page }) => {
  await page.goto("/?editor=1");
  const nav = page.getByRole("navigation", { name: "Sketchizi" });
  for (const name of ["Files", "Tasks", "You", "Home"]) {
    await nav.getByRole("button", { name }).click();
    await expect(nav.getByRole("button", { name })).toHaveAttribute("aria-current", "page");
  }
  for (const item of await nav.getByRole("button").all()) { const box = await item.boundingBox(); expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44); }
});

test("a task is added and ticked off on the Tasks page", async ({ page }) => {
  await page.goto("/?editor=1");
  await page.getByRole("navigation", { name: "Sketchizi" }).getByRole("button", { name: "Tasks" }).click();
  await page.getByLabel("New task").fill("Send the bill p1 today");
  await page.getByLabel("New task").press("Enter");
  const tick = page.getByRole("checkbox", { name: "Send the bill" });
  await expect(tick).toHaveAttribute("aria-checked", "false");
  await tick.click();
  await expect(tick).toHaveAttribute("aria-checked", "true");
  await shoot(page, "ph-tasks");
});

test("a box is added, coloured, undone and brought back", async ({ page }) => {
  await openOnPhone(page, "infinity");
  await button(page, "Add").click();
  await sheet(page).getByRole("button", { name: /^(Box|Rectangle)/ }).click();
  await expect(sheet(page)).toHaveCount(0);
  await page.mouse.move(90, 250); await page.mouse.down(); await page.mouse.move(180, 300, { steps: 4 }); await page.mouse.move(290, 370, { steps: 4 }); await page.mouse.up();
  await expect(page.locator(".ph-style")).toBeVisible();
  await clear(page, "with a box");
  await shoot(page, "ph-box");
  await button(page, "Done").click();
  await expect(page.locator(".ph-style")).toHaveCount(0);
  const undo = button(page, "Undo");
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(page.getByText("Your canvas is ready")).toBeVisible();
  await button(page, "Redo").click();
  await expect(page.getByText("Your canvas is ready")).toHaveCount(0);
});

test("the tools are big enough to tap, and one tap arms the pen", async ({ page }) => {
  await openOnPhone(page, "infinity");
  const tools = page.locator(".ph-tools").getByRole("button");
  await expect(tools).toHaveCount(5);
  for (const tool of await tools.all()) { const box = await tool.boundingBox(); expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44); }
  const pen = page.locator(".ph-tools [data-tool=draw]");
  await expect(pen).toHaveAccessibleName(/^Draw/);
  await pen.click();
  await expect(pen).toHaveAttribute("aria-pressed", "true");
  await clear(page, "with the pen");
  await shoot(page, "ph-draw");
});

test("the open canvases are in the sheet under the name; a choice there switches and closes it", async ({ page }) => {
  await openOnPhone(page, "infinity");
  await newOnPhone(page, "markdown");
  const name = page.locator(".ph-name");
  await expect(name).toContainText("Notebook 1");
  await name.click();
  await sheet(page).getByRole("button", { name: /^Canvas 1/ }).first().click();
  await expect(name).toContainText("Canvas 1");
  await expect(sheet(page)).toHaveCount(0);
});

test("brainstorming: the start fits, ideas go on the board and undo works", async ({ page }) => {
  await openOnPhone(page, "thinking");
  const start = await page.locator(".ob-start").boundingBox();
  expect(start.x).toBeGreaterThanOrEqual(0); expect(start.x + start.width).toBeLessThanOrEqual(390);
  const box = page.locator(".ph-ideas input");
  for (const text of ["People open it on the train", "Most only read"]) { await box.fill(text); await box.press("Enter"); }
  await expect(page.locator(".tb-card")).toHaveCount(2);
  await clear(page, "with ideas");
  await button(page, "Undo").click();
  await expect(page.locator(".tb-card")).toHaveCount(1);
  await button(page, "Board tools").click();
  await sheet(page).getByRole("button", { name: /^Draw/ }).click();
  await expect(page.locator(".ph-hint")).toBeVisible();
  await clear(page, "while drawing");
  await button(page, "Done").click();
  await expect(page.locator(".ph-hint")).toHaveCount(0);
});

test("network: an example, its test and the settings of a machine stay inside the screen", async ({ page }) => {
  await openOnPhone(page, "network");
  await page.locator(".nl-root").getByRole("button", { name: /^Home/ }).filter({ visible: true }).first().click();
  await expect(page.locator(".nl-device")).toHaveCount(6);
  await clear(page, "with an example");
  await page.locator(".ph-tools [data-tool=test]").click();
  await clear(page, "while testing");
  await shoot(page, "ph-net-test");
  await button(page, "Stop").click();
  await page.locator(".nl-device", { hasText: "Home-Router" }).click();
  const chosen = await page.locator(".nl-chosen").boundingBox();
  expect(chosen.x).toBeGreaterThanOrEqual(0); expect(chosen.x + chosen.width).toBeLessThanOrEqual(390);
});

test("system design: a ready design, its list and its test stay inside the screen", async ({ page }) => {
  await openOnPhone(page, "system-design");
  const studio = page.getByTestId("system-design-studio");
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(studio.locator(".sd-node").first()).toBeVisible();
  await page.waitForTimeout(500);
  await clear(page, "with a design");
  await page.locator(".ph-tools [data-tool=test]").click();
  await clear(page, "while testing");
  await shoot(page, "ph-sd-test");
  await studio.getByRole("group", { name: "Show as" }).or(studio.locator(".ph-float")).first().getByText("List").click();
  await expect(page.getByRole("list", { name: "Parts of this design" })).toContainText("Order Service");
});

test("notebook: a heading and a to-do from the bar, and the bar stays while writing", async ({ page }) => {
  await openOnPhone(page, "markdown");
  const line = page.locator(".mdt-paper .mdb-edit").first();
  await line.click();
  await page.keyboard.press("Control+a"); await page.keyboard.press("Control+a"); await page.keyboard.press("Delete");
  await page.keyboard.type("Before Friday");
  await button(page, "Heading").click();
  await expect(page.locator(".mdt-paper h2, .mdt-paper .mdb-h2").first()).toContainText("Before Friday");
  await page.keyboard.press("End"); await page.keyboard.press("Enter"); await page.keyboard.type("Share the draft");
  await button(page, "To-do list").click();
  await expect(page.locator(".mdt-paper [role=checkbox], .mdt-paper input[type=checkbox]")).toHaveCount(1);
  await expect(page.locator(".mdt-paper")).toContainText("Share the draft");
  await clear(page, "while writing");
  await shoot(page, "ph-notebook");
  await button(page, "Insert and more").click();
  await sheet(page).getByRole("button", { name: /^Markdown source/ }).click();
  await expect(page.locator("textarea.mdt-source")).toHaveValue(/## Before Friday/);
  await button(page, "Back to the page").click();
  await expect(page.locator(".mdt-paper")).toBeVisible();
});

test("notebook in focus mode: no bars, the page starts at the top, and one button brings them back", async ({ page }) => {
  await openOnPhone(page, "markdown");
  await page.keyboard.press("Alt+z");
  await expect(page.locator(".app.is-zen-mode")).toBeVisible();
  for (const bar of [".ph-bar", ".ph-tools", ".sk-ai-check"]) await expect(page.locator(bar).filter({ visible: true })).toHaveCount(0);
  await shoot(page, "ph-zen");
  await button(page, "Exit Focus Mode").click();
  await expect(page.locator(".app.is-zen-mode")).toHaveCount(0);
  await expect(page.locator(".ph-bar")).toBeVisible();
});

test("diagram from a file: one side at a time, and its text comes back unchanged", async ({ page }) => {
  await page.goto("/?editor=1");
  await page.locator('.ph-home [data-canvas="docker"]').click();
  const studio = page.locator(".docker-studio"), text = studio.locator(".docker-studio-yaml-input");
  await expect(studio.locator(".devops-diagram")).toBeVisible();
  await expect(text).toBeHidden();
  const use = await studio.getByRole("button", { name: "Use this diagram" }).boundingBox();
  expect(use.width).toBeGreaterThan(360); expect(use.y + use.height).toBeLessThanOrEqual(844);
  await studio.getByRole("group", { name: "Show", exact: true }).or(studio.locator(".ph-sides")).first().getByText("Code", { exact: true }).click();
  await expect(text).toBeVisible();
  await expect(studio.locator(".devops-diagram")).toBeHidden();
  await studio.getByRole("button", { name: "Use this diagram" }).click();
  await expect(studio).toHaveCount(0);
  await expect(page.locator(".ph-bar")).toBeVisible();
});

test("a window of its own comes over the bars", async ({ page }) => {
  await openOnPhone(page, "infinity");
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("dialog", { name: /^Save/ })).toContainText("This phone");
  await expect(page.locator(".ph-tools")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ph-tools")).toBeVisible();
});

test("the map stands clear of the tools", async ({ page }) => {
  await openOnPhone(page, "infinity");
  await button(page, "View and more").click();
  await sheet(page).getByRole("switch", { name: "Map" }).click();
  await sheet(page).getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".sk-map-popover")).toBeVisible();
  await clear(page, "with the map");
});
