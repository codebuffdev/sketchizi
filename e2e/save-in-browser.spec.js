import { expect, test } from "@playwright/test";

const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/browser-files-${name}.png` }); };
const line = (page) => page.locator(".mdt-paper .mdb-edit").last();
const plus = (page) => page.getByRole("button", { name: "Create new tab" });
const newNote = async (page, text) => {
  await plus(page).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill("");
  await source.click();
  await line(page).click();
  await page.keyboard.type(text);
};
const newCanvas = async (page) => {
  await plus(page).click();
  await page.locator(".canvas-tabs-create-option--infinity").click();
  const grid = page.getByRole("dialog").getByRole("button", { name: /^(create|start|continue|close|skip)/i }).first();
  if (await grid.isVisible().catch(() => false)) await grid.click();
};
const drawBox = async (page) => {
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await expect(async () => { // a canvas that is still starting does not draw yet
    await page.keyboard.press("r"); await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(760, 460, { steps: 6 }); await page.mouse.up();
    await expect(page.getByRole("toolbar", { name: "rectangle options" })).toBeVisible({ timeout: 1000 });
    await expect(page.getByText(/^\d+\.\d\d cm$/).first()).toBeAttached({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
};
const tabMenu = (page) => page.getByRole("dialog", { name: "Canvas options" });
const openTabMenu = async (page) => { await page.locator(".ob-save").first().click(); await expect(tabMenu(page)).toBeVisible(); };
const save = async (page) => { await openTabMenu(page); await tabMenu(page).getByRole("button", { name: "Save in browser" }).click(); };
const files = (page) => page.getByRole("dialog", { name: "This browser" });
const openFiles = async (page) => { await page.locator(".desktop-app-workspace-trigger").first().click({ timeout: 20_000 }); await page.getByRole("button", { name: "This browser", exact: true }).click(); await page.getByRole("button", { name: "Rename or delete…" }).click(); await expect(files(page)).toBeVisible(); };
const closeTab = async (page, name) => { const tab = page.locator(".canvas-tab-item", { hasText: name }); await tab.click(); await tab.locator(".canvas-tab-close").click(); };
const tabs = (page) => page.locator(".canvas-tab-item");

test("a saved note survives closing its tab and the browser, and keeps following edits", async ({ page, context }) => {
  await page.goto("/?editor=1");
  await newNote(page, "kept");
  await save(page);
  await expect(page.getByText("Saved in this browser. Not a backup: clearing browser data deletes it")).toBeVisible();
  await openTabMenu(page);
  await expect(tabMenu(page).getByRole("button", { name: "Save in browser" }).locator("kbd")).toHaveText("Saved");
  await shot(page, "menu");
  await page.keyboard.press("Escape");
  await line(page).click(); await page.keyboard.press("End"); await page.keyboard.type(" and changed");
  const before = await tabs(page).count();
  await closeTab(page, "Notebook 1"); // at once: the last words are not autosaved yet
  await expect(tabs(page)).toHaveCount(before - 1);
  await expect(page.locator(".canvas-tab-close-dialog")).toHaveCount(0);
  await page.locator(".desktop-app-workspace-trigger").first().click();
  await expect(page.locator(".workspace-popover").getByRole("option")).toHaveCount(1); // no second copy among the closed tabs
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  await page.close();
  const next = await context.newPage();
  await next.goto("/?editor=1");
  await openFiles(next);
  await expect(files(next).locator(".browser-files-row")).toHaveCount(1);
  await shot(next, "list");
  await files(next).locator(".browser-files-open").click();
  await expect(line(next)).toHaveText("kept and changed");
  await expect(files(next)).toHaveCount(0);
  // Opening it again shows the open tab.
  const open = await tabs(next).count();
  await openFiles(next);
  await expect(files(next)).toContainText("Open now");
  await files(next).locator(".browser-files-open").click();
  await expect(tabs(next)).toHaveCount(open);
});

test("a drawing: saved from the close question, renamed, found and deleted", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await drawBox(page);
  await newCanvas(page);
  const first = await tabs(page).first().innerText();
  await closeTab(page, "Canvas 1");
  if (process.env.SHOTS) await page.waitForTimeout(400);
  await shot(page, "question");
  await page.locator(".canvas-tab-close-choice", { hasText: "Save in browser" }).click();
  await expect(tabs(page)).toHaveCount(1);
  await openFiles(page);
  await expect(files(page)).toContainText("1 element");
  await files(page).getByRole("button", { name: /^Rename/ }).click({ force: true });
  await files(page).getByLabel("File name").fill("Plan");
  await page.keyboard.press("Enter");
  await expect(files(page).locator(".browser-files-open strong")).toHaveText("Plan");
  await files(page).locator(".browser-files-row").hover();
  await shot(page, "row");
  await files(page).getByRole("searchbox").fill("zzz");
  await expect(files(page)).toContainText("No matching files");
  await files(page).getByRole("searchbox").fill("pla");
  await page.keyboard.press("Enter");
  await expect(tabs(page).filter({ hasText: "Plan" })).toHaveCount(1);
  expect(first).toBeTruthy();
  // Deleting the file leaves the open tab, as a draft again.
  await openFiles(page);
  await files(page).getByRole("button", { name: "Delete Plan" }).click({ force: true });
  await files(page).getByRole("button", { name: "Keep" }).click();
  await files(page).getByRole("button", { name: "Delete Plan" }).click({ force: true });
  await files(page).getByRole("button", { name: "Delete for good" }).click();
  await expect(files(page)).toContainText("Nothing here yet");
  await shot(page, "empty");
  await page.keyboard.press("Escape");
  await expect(tabs(page).filter({ hasText: "Plan" })).toHaveCount(1);
  await closeTab(page, "Plan");
  await expect(page.locator(".canvas-tab-close-dialog")).toBeVisible();
});

test("renaming works both ways while the file is open", async ({ page }) => {
  await page.goto("/?editor=1");
  await newNote(page, "text");
  await save(page);
  await page.keyboard.press("Escape");
  await openFiles(page);
  await files(page).getByRole("button", { name: /^Rename/ }).click({ force: true });
  await files(page).getByLabel("File name").fill("From the list");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(tabs(page).filter({ hasText: "From the list" })).toHaveCount(1);
  await expect(line(page)).toHaveText("text");
  await openTabMenu(page);
  await tabMenu(page).getByRole("button", { name: "Rename canvas" }).click();
  await page.getByLabel("Canvas name").fill("From the tab");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  await openFiles(page);
  await expect(files(page).locator(".browser-files-open strong")).toHaveText("From the tab");
});

test("when it cannot be written the tab stays open and asks", async ({ page }) => {
  await page.goto("/?editor=1");
  await newNote(page, "text");
  await save(page);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (value, key) { if (this.name === "content") throw new DOMException("full", "QuotaExceededError"); return put.call(this, value, key); };
  });
  await closeTab(page, "Notebook 1");
  await expect(page.locator(".canvas-tab-close-dialog")).toBeVisible();
  await expect(page.getByText(/Not saved: this browser has no room left/)).toBeVisible();
  await expect(tabs(page).filter({ hasText: "Notebook 1" })).toHaveCount(1);
});

test("the welcome page opens a saved file", async ({ page }) => {
  await page.goto("/?editor=1");
  await newNote(page, "from welcome");
  await save(page);
  await page.keyboard.press("Escape");
  for (let n = await tabs(page).count(); n > 0; n -= 1) {
    await tabs(page).first().click();
    await tabs(page).first().locator(".canvas-tab-close").click();
    if (n > 1) await expect(tabs(page)).toHaveCount(n - 1);
  }
  await page.getByRole("button", { name: "Files in this browser" }).click();
  await shot(page, "welcome");
  await files(page).locator(".browser-files-open").click();
  await expect(line(page)).toHaveText("from welcome");
});

test("a file that is open in two windows is one file, and a deleted one does not come back", async ({ page, context }) => {
  await page.goto("/?editor=1");
  await newNote(page, "one");
  await save(page);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  const other = await context.newPage();
  await other.goto("/");
  await expect(line(other)).toHaveText("one", { timeout: 20_000 });
  await line(other).click(); await other.keyboard.press("End"); await other.keyboard.type(" two");
  await other.waitForTimeout(900);
  await openFiles(page);
  await expect(files(page).locator(".browser-files-row")).toHaveCount(1);
  await expect(files(page)).toContainText("2 words");
  await files(page).getByRole("button", { name: /^Delete/ }).click({ force: true });
  await files(page).getByRole("button", { name: "Delete for good" }).click();
  await expect(files(page)).toContainText("Nothing here yet");
  await line(other).click(); await other.keyboard.press("End"); await other.keyboard.type(" three");
  await other.waitForTimeout(900);
  await other.locator(".desktop-app-workspace-trigger").first().click();
  await other.getByRole("button", { name: "This browser", exact: true }).click();
  await expect(other.locator(".workspace-popover")).toBeVisible();
  await expect(other.locator(".workspace-popover").getByRole("option").filter({ hasNotText: "Closed" })).toHaveCount(0); // only drafts that can be reopened, no saved file
});

test("in the dark theme", async ({ page }) => {
  await page.goto("/?editor=1");
  await newNote(page, "text");
  await save(page);
  await page.keyboard.press("Escape");
  await page.evaluate(() => { document.querySelector(".app")?.classList.replace("theme-light", "theme-dark"); });
  await openFiles(page);
  await page.evaluate(() => { document.querySelector(".cloud-save-dialog-backdrop").dataset.theme = "dark"; });
  await files(page).locator(".browser-files-row").hover();
  await shot(page, "dark");
});

for (const kind of ["infinity", "system-design", "network", "thinking"]) {
  test(`a ${kind} tab comes back as what it was`, async ({ page }) => {
    await page.goto("/?editor=1");
    await plus(page).click({ timeout: 20_000 });
    await page.locator(`.canvas-tabs-create-option--${kind}`).click();
    const grid = page.getByRole("dialog").getByRole("button", { name: /^(create|start|continue|close|skip)/i }).first();
    if (await grid.isVisible().catch(() => false)) await grid.click();
    await expect(tabs(page)).toHaveCount(2);
    const icon = () => tabs(page).last().locator(".canvas-tab-icon").getAttribute("class");
    const before = await icon();
    await save(page);
    await page.keyboard.press("Escape");
    await tabs(page).last().locator(".canvas-tab-close").click();
    await expect(tabs(page)).toHaveCount(1);
    await openFiles(page);
    await files(page).locator(".browser-files-open").click();
    await expect(tabs(page)).toHaveCount(2);
    expect(await icon()).toBe(before);
  });
}

/** Turns the last tab into one that was opened from the cloud, as the app stores it, and loads the page again. */
const asCloudTab = async (page, diagramId, text) => {
  await page.waitForTimeout(700);
  await page.goto("/robots.txt"); // the same storage, without the app writing to it
  await page.evaluate(() => localStorage.clear()); // or the last words of the page that just closed would win
  await page.evaluate(([id, words]) => new Promise((resolve, reject) => {
    const request = indexedDB.open("sketchizi-local-state");
    request.onsuccess = () => {
      const transaction = request.result.transaction("documents", "readwrite");
      const store = transaction.objectStore("documents");
      const get = store.get("canvas-tabs-manifest");
      get.onsuccess = () => {
        const { tabs: list, savedAt } = get.result;
        const tab = list.at(-1);
        tab.markdownDoc.text = words;
        tab.snapshot = { ...tab.snapshot, cloudDetached: false, cloudSession: { active: true, diagramId: id, projectId: "p", revision: 1, name: tab.name }, cloudSaveState: { state: "saved", error: "" } };
        store.put({ tabs: list, savedAt }, "canvas-tabs-manifest");
      };
      transaction.oncomplete = () => { request.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  }), [diagramId, text]);
  await page.goto("/");
  await expect(tabs(page).last()).toBeVisible({ timeout: 20_000 });
};
const saveCopy = async (page) => { await openTabMenu(page); await tabMenu(page).getByRole("button", { name: "Save a copy in browser" }).click(); await expect(page.getByText(/A copy is saved in this browser/)).toBeVisible(); await page.keyboard.press("Escape"); };
const question = (page) => page.getByRole("alertdialog", { name: /^Replace / });

test("a cloud file saved again replaces its copy", async ({ page }) => {
  await page.route(/onrender\.com|\/api\//, (route) => route.abort());
  await page.goto("/?editor=1");
  await newNote(page, "first");
  await asCloudTab(page, "d1", "first");
  await saveCopy(page);
  await asCloudTab(page, "d1", "second version now"); // changed and opened again
  await expect(line(page)).toHaveText("second version now");
  await saveCopy(page);
  await saveCopy(page);
  await expect(question(page)).toHaveCount(0);
  await openFiles(page);
  await expect(files(page).locator(".browser-files-row")).toHaveCount(1);
  await expect(files(page)).toContainText("3 words");
});

test("another tab with the name of a file asks: replace or keep both", async ({ page }) => {
  await page.goto("/?editor=1");
  await newNote(page, "old");
  await save(page);
  await page.keyboard.press("Escape");
  await closeTab(page, "Notebook 1");
  await expect(tabs(page)).toHaveCount(1);
  await newNote(page, "a new one");
  await expect(tabs(page).last()).toContainText("Notebook 1");
  await save(page);
  await expect(question(page)).toBeVisible();
  if (process.env.SHOTS) await page.waitForTimeout(400);
  await shot(page, "replace");
  await page.keyboard.press("Escape"); // changed their mind: nothing is stored
  await expect(question(page)).toHaveCount(0);
  await save(page).catch(() => {});
  await question(page).getByRole("button", { name: "Replace the old one" }).click();
  await page.keyboard.press("Escape");
  await openFiles(page);
  await expect(files(page).locator(".browser-files-row")).toHaveCount(1);
  await expect(files(page)).toContainText("3 words");
  await expect(files(page)).toContainText("Open now");
});

test("the tab's menu stays open while a slow board arrives behind it", async ({ page }) => {
  let arrive;
  const late = new Promise((resolve) => { arrive = resolve; });
  await page.route(/\/assets\/ThinkingBoard-[^/]*\.js$/, async (route) => { await late; await route.continue(); });
  await page.goto("/?editor=1");
  await plus(page).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--thinking").click();
  await openTabMenu(page);
  arrive();
  await expect(page.getByRole("heading", { name: "What are we brainstorming?" })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(tabMenu(page)).toBeVisible();
});
