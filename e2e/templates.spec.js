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
const TOTAL = 144;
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
  await expect(cards).toHaveCount(19);
  await page.keyboard.press("Escape");
  await expect(screen(page)).toHaveCount(0);
});

test("a template goes on the empty canvas, and on a new tab when that is asked for", async ({ page }) => {
  await openCanvas(page);
  await expect(tabs(page)).toHaveCount(1);
  await openTemplates(page);
  await screen(page).getByRole("button", { name: "Retrospective" }).click();
  await expect(screen(page)).toHaveCount(0);
  await expect(page.getByText("Retrospective opened")).toBeVisible();
  await expect(tabs(page)).toHaveCount(1);
  if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/tpl-opened-retro.png` }); }

  await openTemplates(page);
  await screen(page).getByRole("button", { name: "New tab" }).click();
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

/** The elements of the open canvas, and how many of them are selected. */
const scene = (page) => page.evaluate(() => {
  for (const node of document.querySelectorAll(".excalidraw, .excalidraw *")) {
    const key = Object.keys(node).find((name) => name.startsWith("__reactFiber"));
    for (let fiber = key && node[key]; fiber; fiber = fiber.return) {
      const app = fiber.stateNode;
      if (app?.scene?.getNonDeletedElements && app.state?.selectedElementIds) {
        const elements = app.scene.getNonDeletedElements();
        const { scrollX, scrollY, width, height, zoom } = app.state;
        return { view: [-scrollX, -scrollY, width / zoom.value - scrollX, height / zoom.value - scrollY], selected: Object.keys(app.state.selectedElementIds).length, boxes: elements.map(({ id, type, x, y, width, height }) => ({ id, type, x, y, width, height })) };
      }
    }
  }
  return null;
});
/** The box around them. Arrows run between the others, and start at their right end when they point to the left. */
const around = (all) => { const boxes = all.filter((box) => box.type !== "arrow" && box.type !== "line"); return [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y)), Math.max(...boxes.map((b) => b.x + b.width)), Math.max(...boxes.map((b) => b.y + b.height))]; };
const addFromDock = async (page, name, where, place = "This canvas") => {
  await page.locator('[data-slot="more"]').click();
  await page.locator('.sketchizi-tool-sidebar-child[data-tool="templates"]').click();
  await expect(screen(page).getByRole("button", { name: place })).toHaveAttribute("aria-pressed", "true");
  await screen(page).getByRole("button", { name, exact: true }).click();
  await expect(page.getByText(`${name} added to ${where}`)).toBeVisible();
  await expect(screen(page)).toHaveCount(0);
};

test("templates are added to the open drawing from the dock, clear of it, each as one step to undo", async ({ page }) => {
  await openCanvas(page);
  await page.keyboard.press("r");
  await page.mouse.move(600, 300); await page.mouse.down(); await page.mouse.move(800, 420, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await scene(page)).boxes.length).toBe(1);
  let before = (await scene(page)).boxes;
  const counts = [1];
  for (const name of ["Flowchart", "Sort the ideas"]) {
    await addFromDock(page, name, "“Canvas 1”");
    await expect.poll(async () => (await scene(page)).selected).toBeGreaterThan(5); // so that it can be dragged to its place at once
    const { boxes } = await scene(page);
    const old = new Set(before.map((box) => box.id)), added = boxes.filter((box) => !old.has(box.id));
    expect(added.length).toBeGreaterThan(5);
    const [a, b] = [around(added), around(before)];
    expect(a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1]).toBe(true);
    if (process.env.SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOTS}/tpl-added-${counts.length}.png` }); }
    // The whole of it is in view.
    await expect.poll(async () => { const { view } = await scene(page); return a[0] >= view[0] && a[1] >= view[1] && a[2] <= view[2] && a[3] <= view[3]; }).toBe(true);
    counts.push(boxes.length); before = boxes;
  }
  await expect(tabs(page)).toHaveCount(1);
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page)).boxes.length).toBe(counts[1]);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await scene(page)).boxes.length).toBe(1);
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
  await expect(page.getByRole("region", { name: "Sketchizi home" })).toBeVisible(); // it closes what is open as it comes up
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

test("a new canvas: Back and Escape return from the templates to the cards, with the background kept", async ({ page }) => {
  await openCanvas(page);
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-menu").getByRole("menuitem", { name: /Infinity/ }).click();
  const cards = page.locator(".ncc"), background = page.getByRole("group", { name: "Background" });
  await background.getByRole("button", { name: "Grid" }).click();
  await page.getByLabel("Snap to grid").check();
  const back = page.getByRole("button", { name: "Back to “What are you drawing?”" });
  for (const goBack of [() => back.click(), () => page.keyboard.press("Escape")]) {
    await page.getByRole("button", { name: "Browse all templates" }).click();
    await expect(screen(page)).toBeVisible();
    await expect(cards).toBeHidden();
    await goBack();
    await expect(screen(page)).toHaveCount(0);
    await expect(cards).toBeVisible();
    await expect(background.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Snap to grid")).toBeChecked();
  }
  // Only a template that is chosen takes the cards away, and the background stays.
  await page.getByRole("button", { name: "Browse all templates" }).click();
  await screen(page).locator(".templates-card").first().click();
  await expect(screen(page)).toHaveCount(0);
  await expect(cards).toHaveCount(0);
  // The drawing has the templates' plain Back.
  await openTemplates(page);
  await expect(screen(page).getByRole("button", { name: "Back", exact: true })).toBeVisible();
});
