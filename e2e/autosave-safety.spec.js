import { expect, test } from "@playwright/test";

const MANIFEST = "canvas-tabs-manifest";
const stored = (page) => page.evaluate((key) => new Promise((resolve) => {
  const request = indexedDB.open("sketchizi-local-state");
  request.onsuccess = () => {
    const get = request.result.transaction("documents").objectStore("documents").get(key);
    get.onsuccess = () => { request.result.close(); resolve((get.result?.tabs || []).map((tab) => (tab.markdownDoc?.text || "").trim()).filter(Boolean).sort()); };
  };
}), MANIFEST);
const line = (page) => page.locator(".mdt-paper .mdb-edit").last();
const newNote = async (page, text) => {
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill("");
  await source.click();
  await line(page).click();
  await page.keyboard.type(text);
};
const add = async (page, text) => { await line(page).click(); await page.keyboard.press("End"); await page.keyboard.type(text); };
const start = async (page) => { await page.goto("/?editor=1"); await newNote(page, "first"); await expect.poll(() => stored(page)).toEqual(["first"]); };

test("two windows keep each other's tabs and show each other's changes", async ({ page, context }) => {
  await start(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(line(other)).toHaveText("first", { timeout: 20_000 });
  await add(other, ", from the other window");
  await expect.poll(() => stored(other)).toEqual(["first, from the other window"]);
  await newNote(other, "second");
  await expect.poll(() => stored(other)).toEqual(["first, from the other window", "second"]);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(line(page)).toHaveText("first, from the other window");
  await add(page, ", and back");
  await expect.poll(() => stored(page)).toEqual(["first, from the other window, and back", "second"]);
});

test("the same tab edited in two windows at once keeps both versions", async ({ page, context }) => {
  await start(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(line(other)).toHaveText("first", { timeout: 20_000 });
  // This window does not hear about it, as when both save in the same moment.
  await page.evaluate(() => { document.hasFocus = () => true; window.addEventListener("focus", (event) => event.stopImmediatePropagation(), true); Object.defineProperty(document, "visibilityState", { get: () => "visible" }); });
  await add(other, " other");
  await expect.poll(() => stored(other)).toEqual(["first other"]);
  await add(page, " mine");
  await expect.poll(() => stored(page)).toEqual(["first mine"]);
  await expect(page.locator(".sketchizi-toast", { hasText: "also changed in another window" })).toBeVisible();
  await page.locator(".desktop-app-workspace-trigger").first().click();
  await expect(page.locator(".workspace-popover").getByRole("option", { name: /Other window/ })).toBeVisible();
});

test("a failed read at startup neither shows nor stores an empty workspace over the saved tabs", async ({ page, context }) => {
  test.setTimeout(45_000); // it lives through a real retry of a failed save (10 s)
  await start(page);
  await page.close();
  const next = await context.newPage();
  await next.addInitScript((manifest) => {
    const { get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.get = function (key) { if (key === manifest && !window.readable) throw new DOMException("broken", "UnknownError"); return get.call(this, key); };
  }, MANIFEST);
  await next.goto("/?editor=1");
  await expect(next.locator(".storage-warning")).toContainText("Your saved tabs could not be read", { timeout: 20_000 });
  const hide = next.getByRole("button", { name: "Hide", exact: true });
  await hide.click();
  await next.getByRole("button", { name: "Create new tab" }).click();
  await expect(next.locator(".storage-warning")).toContainText("Local save is unavailable", { timeout: 12_000 }); // nor is new work stored
  await hide.click();
  await newNote(next, "written meanwhile");
  await next.waitForTimeout(1500);
  await next.evaluate(() => { window.readable = true; });
  expect(await stored(next)).toEqual(["first"]);
  await add(next, "!");
  await expect.poll(() => stored(next)).toEqual(["first", "written meanwhile!"]);
});

test("a save that fails is shown, and goes away once saving works", async ({ page }) => {
  await start(page);
  await page.evaluate((manifest) => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (value, key) { if (key === manifest && !window.room) throw new DOMException("full", "QuotaExceededError"); return put.call(this, value, key); };
  }, MANIFEST);
  await add(page, " more");
  await expect(page.locator(".storage-warning")).toContainText("Browser storage is full");
  await page.evaluate(() => { window.room = true; });
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect(page.locator(".storage-warning")).toHaveCount(0);
  expect(await stored(page)).toEqual(["first more"]);
});

for (const wait of [0, 150]) {
  test(`the last words typed ${wait} ms before closing are kept`, async ({ page, context }) => {
    await start(page);
    await add(page, ", last words");
    await page.waitForTimeout(wait);
    await page.close({ runBeforeUnload: true });
    const next = await context.newPage();
    await next.goto("/");
    await expect(line(next)).toHaveText("first, last words", { timeout: 20_000 });
    await expect.poll(() => next.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("pagehide")).length)).toBe(0);
  });
}
