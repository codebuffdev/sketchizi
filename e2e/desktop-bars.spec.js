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
    await expect(arrow).toHaveAttribute("title", /^(Draft saved in this browser|Nothing to save yet)\. /);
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

const drawBox = async (page, x) => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await page.mouse.move(x, 300); await page.mouse.down(); await page.mouse.move(x + 120, 380, { steps: 4 }); await page.mouse.up();
};
const sign = (page) => page.locator(".ob-save .ob-save-sign").evaluate((node) => [node.querySelector("path").getAttribute("d"), node.closest(".ob-save").className.match(/is-\w+/)[0]].join(" "));
const BROWSER = "M3 5h18v14H3zM3 9h18", FILE = "M3 6h6l2 2.5h10V19H3z";

test("the sign in the tab says where it is kept: grey while empty, green for a draft and a saved canvas, gold offline", async ({ page, context }) => {
  await open(page);
  const arrow = page.locator(".ob-save");
  await expect(arrow).toHaveClass(/is-none/);
  await drawBox(page, 500);
  await expect(arrow).toHaveClass(/is-ok/);
  await expect(arrow).toHaveAttribute("title", /^Draft saved in this browser\./);
  expect(await sign(page)).toBe(`${BROWSER} is-ok`);
  await expect(page.locator(".ob-offline")).toHaveCount(0);
  await page.waitForTimeout(2500); // written, not only promised
  await arrow.click();
  await expect(tabMenu(page)).toContainText(/Every change is kept in this browser as a draft\. .* Last saved at \d/);
  await expect(tabMenu(page).getByRole("button", { name: "Save in browser" })).toContainText("Draft");
  await tabMenu(page).getByRole("button", { name: "Save in browser" }).click();
  await expect(arrow).toHaveAttribute("aria-label", /^Saved in this browser\./);
  expect(await sign(page)).toBe(`${BROWSER} is-ok`);
  await context.setOffline(true);
  await expect(page.locator(".ob-offline")).toHaveText("Offline, still saved");
  await expect(arrow).toHaveClass(/is-off/);
  await context.setOffline(false);
  await page.reload();
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await expect(arrow).toHaveClass(/is-ok/);
});

test("the top bar is two slim groups: 36px high and 8px from the edge, 28px controls, and the canvas starts at the top of the window", async ({ page }) => {
  await open(page);
  const box = (selector) => page.locator(selector).first().boundingBox();
  for (const control of [".desktop-app-menu-trigger-floating", ".desktop-app-workspace-trigger", ".canvas-tab-item.is-active", ".canvas-tabs-add", ".desktop-app-ai-trigger", ".ob-share"]) {
    const { y, height } = await box(control);
    expect([y, height], control).toEqual([12, 28]);
  }
  expect((await box(".auth-header-sign-in-icon")).height).toBe(28);
  expect((await box(".desktop-workspace")).y).toBe(0);
  const groups = await page.evaluate(() => [".desktop-app-canvas-tabs-topbar", ".desktop-app-top-controls"].map((selector) => {
    const element = document.querySelector(selector), shape = getComputedStyle(element, "::before"), { x, y } = element.getBoundingClientRect();
    const left = Math.round(x + parseFloat(shape.left));
    return { y: Math.round(y + parseFloat(shape.top)), height: parseFloat(shape.height), left, right: Math.round(left + parseFloat(shape.width)) };
  }));
  const width = page.viewportSize().width;
  expect(groups[0]).toMatchObject({ y: 8, height: 36, left: 8 });
  expect(groups[1]).toMatchObject({ y: 8, height: 36, right: width - 8 });
  expect(groups[0].right).toBeLessThan(groups[1].left);
  // between the two groups one draws, up to the edge of the window
  const middle = (groups[0].right + groups[1].left) / 2;
  expect(await page.evaluate((x) => document.elementFromPoint(x, 4).tagName, middle)).toBe("CANVAS");
  await page.keyboard.press("r");
  await page.mouse.move(middle, 5);
  await page.mouse.down();
  await page.mouse.move(middle + 90, 90, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".sk-opt-bar").filter({ visible: true })).toBeVisible();
});

test("the view bar is thin: zoom by wheel and keys, the percentage goes back, map and focus are buttons", async ({ page }) => {
  await open(page);
  const bar = page.locator(".ob-view-bar").filter({ visible: true });
  const press = (name) => bar.getByRole("button", { name, exact: true });
  const percent = async () => parseInt(await press("Reset zoom to 100%").textContent(), 10);
  expect(await bar.getByRole("button").filter({ visible: true }).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")))).toEqual(["Reset zoom to 100%", "Fit drawing to window", "Map", "Focus mode", "View options"]);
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
    // One button glows, the tool in use; what is open has a flat tile, and only one of those.
    await expect(dock.locator(".sketchizi-tool-sidebar-button.is-active"), name).toHaveCount(1);
    await expect(dock.locator(".sketchizi-tool-sidebar-button.is-open"), name).toHaveCount(["icons", "more"].includes(name.split("_")[0]) ? 1 : 0);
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

test("in a browser that can only download files, the sign is a green folder after saving and gold after a change", async ({ page }) => {
  await page.addInitScript(() => { delete window.showSaveFilePicker; delete Window.prototype.showSaveFilePicker; });
  await open(page);
  await drawBox(page, 500);
  const arrow = page.locator(".ob-save");
  await expect(arrow).toHaveAttribute("title", /^Draft saved in this browser\./);
  const save = async () => {
    await arrow.click();
    await tabMenu(page).getByRole("button", { name: "Save to file…" }).click();
    const download = page.waitForEvent("download");
    await page.locator(".file-name-dialog").getByRole("button", { name: "Save" }).click();
    await download;
  };
  await save();
  await expect(arrow).toHaveClass(/is-ok/);
  await expect(arrow).toHaveAttribute("title", /^Saved as a download\./);
  expect(await sign(page)).toBe(`${FILE} is-ok`);
  await drawBox(page, 700);
  await expect(arrow).toHaveClass(/is-wait/);
  await expect(arrow).toHaveAttribute("title", /^Changed since you saved it\./);
  await save();
  await expect(arrow).toHaveClass(/is-ok/);
});

test("undo and redo are buttons on a tablet, not beside a mouse", async ({ page, browser }) => {
  await open(page);
  const undo = (on) => on.locator(".ob-view-bar").getByRole("button", { name: /^(Undo|Redo)$/ }).filter({ visible: true });
  await expect(undo(page)).toHaveCount(0);
  await add(page, "markdown");
  await expect(page.locator(".mdt-view-bar")).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const tablet = await context.newPage();
  await open(tablet);
  await expect(undo(tablet)).toHaveCount(2);
  await context.close();
});

test("the options bar of a tool has icons, no words, and each button still has its name", async ({ page }) => {
  await open(page);
  for (const key of ["l", "a", "r", "p"]) {
    await page.keyboard.press(key);
    const bar = page.locator(".sk-opt-bar").filter({ visible: true });
    await expect(bar).toBeVisible();
    expect((await bar.innerText()).replace(/\s/g, ""), key).toBe("");
    const nameless = await bar.locator("button").evaluateAll((buttons) => buttons.filter((button) => !button.getAttribute("aria-label") && !button.title).length);
    expect(nameless, key).toBe(0);
  }
});

test("Fit drawing and the pages with text stay clear of the floating bar", async ({ page }) => {
  await open(page);
  await page.keyboard.press("r");
  await page.mouse.move(400, 150);
  await page.mouse.down();
  await page.mouse.move(600, 640, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Fit drawing to window" }).filter({ visible: true }).click();
  const room = Number(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--wco-h").replace("px", "")));
  expect(room).toBe(44);
  // nothing of the selected box is drawn under the bar: between the groups the canvas is empty
  await page.waitForTimeout(700);
  const inkAtTop = await page.evaluate(() => {
    const canvas = document.querySelector(".excalidraw canvas.interactive"), scale = canvas.width / canvas.clientWidth;
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, Math.floor(30 * scale));
    let count = 0;
    for (let at = 3; at < data.length; at += 4) if (data[at]) count += 1;
    return count;
  });
  expect(inkAtTop).toBe(0);
  for (const [mode, content] of [["markdown", ".mdt-paper > *"], ["todo", ".tm-header"]]) {
    await page.getByRole("button", { name: "Create new tab" }).click();
    await page.locator(`.canvas-tabs-create-option--${mode}`).click();
    await expect(page.locator(content).first()).toBeVisible();
    expect((await page.locator(content).first().boundingBox()).y, mode).toBeGreaterThanOrEqual(44);
  }
});

test("tasks scroll on behind the bar's two groups, and one reached with the keys stands below them", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 460 });
  const tasks = Array.from({ length: 24 }, (_, index) => ({ id: `t${index}`, title: `Task number ${index + 1}` }));
  await page.addInitScript((list) => localStorage.setItem("sketchizi.taskManager.v1", JSON.stringify({ version: 1, tasks: list, edges: [], prefs: { view: "list" }, meta: { legacyImported: true } })), tasks);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--todo").click();
  const row = page.locator(".tm-row", { hasText: "Task number 8" });
  await expect(row).toBeAttached();
  const heading = await page.locator(".tm-header").boundingBox();
  expect(heading.y).toBeGreaterThan(44); // at rest nothing is under the bar
  await row.evaluate((node) => { const area = node.closest(".tm-workspace"); area.scrollTop += node.getBoundingClientRect().top - 8; });
  await expect.poll(() => page.evaluate(() => Boolean(document.elementFromPoint(640, 24)?.closest(".tm-row")))).toBe(true);
  await row.evaluate((node) => node.scrollIntoView({ block: "nearest" }));
  await expect.poll(async () => (await row.boundingBox()).y).toBeGreaterThan(44);
});

test("a notebook scrolls on behind the groups too: a heading picked in the outline stands below them, the minimap as well", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 520 });
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = page.locator("textarea.mdt-source"), editor = page.locator(".mdt-editor");
  await expect(editor).toBeVisible();
  expect((await page.locator(".mdt-paper > *").first().boundingBox()).y).toBeGreaterThan(54);
  await page.locator(".mdt-paper .mdb-edit").last().click();
  await page.keyboard.press("Control+/");
  await source.fill(Array.from({ length: 12 }, (_, index) => `# Part ${index + 1}\n\n${"Some words here.\n\n".repeat(6)}`).join(""));
  await source.evaluate((node) => { node.scrollTop = 300; });
  expect((await source.boundingBox()).y).toBeLessThanOrEqual(0);
  await source.click();
  await page.keyboard.press("Control+/");
  await editor.evaluate((node) => { node.scrollTop = 400; });
  const words = () => page.evaluate(() => { for (let x = 500; x < 900; x += 20) for (let y = 2; y < 44; y += 4) if (document.elementFromPoint(x, y)?.closest(".mdt-paper > *")) return true; return false; });
  await expect.poll(words).toBe(true);
  expect((await page.locator(".mdt-minimap-card").boundingBox()).y).toBeGreaterThan(54);
  const heading = page.locator(".mdt-paper h1, .mdt-paper .mdt-h", { hasText: /^Part 6$/ }).first();
  await page.locator(".mdt-outline-item", { hasText: /^Part 6$/ }).click();
  await expect.poll(async () => Math.round((await heading.boundingBox()).y)).toBeGreaterThan(54);
  await expect.poll(async () => Math.round((await heading.boundingBox()).y)).toBeLessThan(110);
  await expect(page.locator(".mdt-ol-row.is-active")).toHaveText("Part 6");
});

test("a page colour reaches the top edge in Todo", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--todo").click();
  await expect(page.locator(".tm-root main")).toBeVisible();
  await page.evaluate(() => { document.documentElement.setAttribute("data-page-color", ""); document.documentElement.style.setProperty("--page-color", "rgb(20, 40, 60)"); });
  for (const part of [".tm-workspace", ".tm-root"]) await expect(page.locator(part)).toHaveCSS("background-color", "rgb(20, 40, 60)");
});
