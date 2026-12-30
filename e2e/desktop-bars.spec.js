import { expect, test } from "@playwright/test";

// Computers: the two bars, the open tab's own menu, and one panel at a time.
const open = async (page, style) => {
  if (style) await page.addInitScript((value) => localStorage.setItem("sketchizi.tabs.style", value), style);
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
};
const add = async (page, kind) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${kind}`).click();
};
const tabMenu = (page) => page.getByRole("dialog", { name: "Canvas options" });

for (const style of ["bar", "button", "side"]) {
  test(`${style}: the arrow in the open tab opens where it is saved`, async ({ page }) => {
    await open(page, style);
    const arrow = page.locator(".canvas-tab-item.is-active .ob-save");
    await expect(arrow).toHaveAttribute("title", /^(Draft in this browser|Nothing to save yet)\. /);
    await arrow.click();
    for (const row of ["Save in browser", "Save to Saved Files", "Save to file…", "Rename canvas", "Pin this tab", "Version history", "Download recovery backup"]) await expect(tabMenu(page).getByRole("button", { name: row })).toBeVisible();
    const tab = await page.locator(".canvas-tab-item.is-active").boundingBox();
    expect(Math.abs((await tabMenu(page).boundingBox()).x - tab.x)).toBeLessThanOrEqual(2);
    await page.keyboard.press("Escape");
    await expect(tabMenu(page)).toHaveCount(0);
  });
}

test("a right-click on another tab opens it and the same menu", async ({ page }) => {
  await open(page);
  await add(page, "network");
  await page.locator(".canvas-tab-item:not(.is-active) .canvas-tab").first().click({ button: "right" });
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("Canvas 1");
  await expect(tabMenu(page)).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("the dot is grey for a draft, green once saved, gold offline; only offline is also written on the right", async ({ page, context }) => {
  await open(page);
  const arrow = page.locator(".ob-save");
  await expect(arrow).toHaveClass(/is-draft/);
  await expect(page.locator(".ob-offline")).toHaveCount(0);
  await arrow.click();
  await tabMenu(page).getByRole("button", { name: "Save in browser" }).click();
  await expect(arrow).toHaveClass(/is-ok/);
  await expect(arrow).toHaveAttribute("aria-label", /^Saved in this browser\./);
  await context.setOffline(true);
  await expect(page.locator(".ob-offline")).toHaveText("Offline, still saved");
  await expect(arrow).toHaveClass(/is-off/);
});

test("the top bar is 44px high, its controls 32px, the account 28px, and the page starts right under it", async ({ page }) => {
  await open(page);
  const box = (selector) => page.locator(selector).first().boundingBox();
  for (const control of [".desktop-app-menu-trigger-floating", ".desktop-app-workspace-trigger", ".canvas-tab-item.is-active", ".canvas-tabs-add", ".desktop-app-ai-trigger", ".ob-share"]) {
    const { y, height } = await box(control);
    expect([y, height], control).toEqual([6, 32]);
  }
  expect((await box(".auth-header-sign-in-icon")).height).toBe(28);
  expect((await box(".desktop-workspace")).y).toBe(44);
});

test("the view bar is thin: zoom by wheel and keys, the percentage goes back, map and focus are buttons", async ({ page }) => {
  await open(page);
  const bar = page.locator(".ob-view-bar").filter({ visible: true });
  const press = (name) => bar.getByRole("button", { name, exact: true });
  const percent = async () => parseInt(await press("Reset zoom to 100%").textContent(), 10);
  expect(await bar.getByRole("button").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")))).toEqual(["Undo", "Redo", "Reset zoom to 100%", "Fit drawing to window", "Map", "Focus mode", "View options"]);
  expect((await bar.boundingBox()).height).toBe(36);
  expect(await press("Map").boundingBox()).toMatchObject({ width: 32, height: 28 });
  await expect(press("Map")).toHaveAttribute("aria-pressed", "false");
  await press("Map").click();
  await expect(press("Map")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Canvas Overview" })).toBeVisible();
  await page.keyboard.press("m");
  await expect(press("Map")).toHaveAttribute("aria-pressed", "false");
  await press("View options").click();
  await expect(page.getByRole("switch", { name: /^(Map|Focus mode)$/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  for (const kind of [null, "network", "thinking"]) {
    if (kind) await add(page, kind);
    await expect(press("Map")).toHaveCount(kind ? 0 : 1);
    await expect.poll(percent, `${kind} is there`).toBe(100);
    if (kind) await page.waitForTimeout(400); // it starts at 100% once more when it has measured itself
    await page.mouse.move(1000, 700);
    await page.keyboard.press("Control+=");
    await expect.poll(percent, `${kind} key in`).toBeGreaterThan(100);
    await press("Reset zoom to 100%").click();
    await expect.poll(percent).toBe(100);
    await page.keyboard.press("Control+-");
    await expect.poll(percent, `${kind} key out`).toBeLessThan(100);
    await page.keyboard.press("Control+0");
    await expect.poll(percent, `${kind} key back`).toBe(100);
    await page.mouse.move(1000, 700);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -120);
    await page.keyboard.up("Control");
    await expect.poll(percent, `${kind} wheel`).toBeGreaterThan(100);
  }
  // Brainstorming keeps its bars in focus mode: the button leads out again.
  await press("Focus mode").click();
  await expect(press("Focus mode")).toHaveAttribute("aria-pressed", "true");
  await press("Focus mode").click();
  await expect(press("Focus mode")).toHaveAttribute("aria-pressed", "false");
});

test("one panel at a time, by click and by key; Escape and the same button close it", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  const dock = page.locator(".sketchizi-tool-sidebar");
  const slot = (name) => dock.locator(`[data-slot="${name}"]`);
  const PANELS = {
    icons: { shown: page.locator(".icon-lib"), press: () => slot("icons").click() },
    icons_key: { shown: page.locator(".icon-lib"), press: () => page.keyboard.press("/") },
    more: { shown: page.locator(".sketchizi-tool-sidebar-child-rail"), press: () => slot("more").click() },
    files: { shown: page.locator(".workspace-popover"), press: () => page.locator(".desktop-app-workspace-trigger").click() },
    menu: { shown: page.locator(".ob-menu-panel"), press: () => page.locator("[data-hamburger-trigger]").click() },
    tab: { shown: tabMenu(page), press: () => page.locator(".canvas-tab-item.is-active .ob-save").click() },
    plus: { shown: page.locator(".canvas-tabs-create-menu"), press: () => page.getByRole("button", { name: "Create new tab" }).click() },
    share: { shown: page.locator(".ob-share-panel"), press: () => page.locator("button.ob-share").click() },
    view: { shown: page.locator(".ob-view-panel"), press: () => page.getByRole("button", { name: "View options" }).click() },
    search: { shown: page.getByRole("listbox", { name: "Commands" }), press: () => page.keyboard.press("Control+k") },
  };
  const openOnes = async () => { const found = []; for (const [name, { shown }] of Object.entries(PANELS)) if (await shown.isVisible()) found.push(name.split("_")[0]); return [...new Set(found)]; };
  const order = ["icons", "more", "icons_key", "files", "icons_key", "tab", "menu", "icons_key", "share", "view", "plus", "icons", "search"];
  for (const name of order) {
    if ((name === "icons_key") && await page.locator("input:focus").count()) await page.evaluate(() => document.activeElement.blur());
    await PANELS[name].press();
    await expect(PANELS[name].shown, name).toBeVisible();
    await expect.poll(openOnes, name).toEqual([name.split("_")[0]]);
    // The dock never shows two buttons in use.
    expect(await dock.locator(".sketchizi-tool-sidebar-button:is(.is-active, .is-open)").evaluateAll((all) => new Set(all.map((one) => one.dataset.slot)).size), name).toBeLessThanOrEqual(1);
  }
  await page.keyboard.press("Escape");
  await expect.poll(openOnes).toEqual([]);
  for (const name of ["icons", "more", "files", "menu", "tab", "plus", "share", "view"]) {
    await PANELS[name].press();
    await expect(PANELS[name].shown, name).toBeVisible();
    await PANELS[name].press();
    await expect.poll(openOnes, `${name} again`).toEqual([]);
    await PANELS[name].press();
    await expect(PANELS[name].shown, name).toBeVisible();
    await page.keyboard.press("Escape");
    await expect.poll(openOnes, `${name} Escape`).toEqual([]);
  }
  // Picking a tool is done with the panel too.
  await PANELS.icons.press();
  await slot("eraser").click();
  await expect.poll(openOnes).toEqual([]);
  await expect(slot("eraser")).toHaveClass(/is-active/);
});
