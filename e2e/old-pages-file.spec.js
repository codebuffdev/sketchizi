import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

/** A tab saved while the app still had Pages opens as a normal canvas: each page a frame, every drawing on it, ready to present. */

const FIXTURE = process.env.OLD_PAGES_TABS || new URL("../tests/fixtures/old-pages-tabs.json", import.meta.url);
const tabs = () => JSON.parse(readFileSync(FIXTURE, "utf8"));

const manifest = (page, value) => page.evaluate((next) => new Promise((resolve, reject) => {
  const open = indexedDB.open("sketchizi-local-state");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const store = open.result.transaction("documents", next ? "readwrite" : "readonly").objectStore("documents");
    const request = next ? store.put(next, "canvas-tabs-manifest") : store.get("canvas-tabs-manifest");
    request.onsuccess = () => { open.result.close(); resolve(next ? null : request.result); };
    request.onerror = () => reject(request.error);
  };
}), value);

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => { throw error; });
  await page.route("**/api/**", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
});

async function openOldTab(page) {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500); // the store exists and the first save is done
  await page.goto("/robots.txt"); // same site, app closed
  await manifest(page, { tabs: tabs(), savedAt: new Date(Date.now() + 60_000).toISOString() });
  await page.goto("/?editor=1");
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("Canvas 1", { timeout: 20_000 });
}

/** For every page whether its name is on screen: all of them must be, not only the first. */
const shownPages = (page) => page.evaluate(() => [...document.querySelectorAll(".frame-name")]
  .map((label) => label.getBoundingClientRect()).map(({ left, right }) => left > 0 && right < innerWidth));

const slideNames = async (page) => {
  await page.getByRole("button", { name: "Canvas options" }).click();
  await page.getByRole("button", { name: "Slides" }).click();
  const names = await page.locator(".sk-slides-name").allInnerTexts();
  await page.keyboard.press("Escape");
  return names;
};

test("the old pages are slides, in their order, and present", async ({ page }) => {
  await openOldTab(page);
  const play = page.locator(".canvas-tab-item.is-active").getByRole("button", { name: "Present" });
  await expect(play).toBeVisible();
  await expect.poll(() => shownPages(page)).toEqual([true, true, true]);
  expect(await slideNames(page)).toEqual(["Intro", "Middle", "Page 3"]);
  await play.click();
  await expect(page.locator(".sk-frame-presenter-controls .sk-frame-nav-count")).toHaveText("01/03");
});

test("an edit is saved with every drawing, and a reload keeps it", async ({ page }) => {
  await openOldTab(page);
  await page.waitForTimeout(800);
  await page.keyboard.press("r");
  await page.mouse.move(900, 780);
  await page.mouse.down();
  await page.mouse.move(980, 830, { steps: 5 });
  await page.mouse.up();
  const live = async () => {
    const tab = (await manifest(page)).tabs[0];
    return { type: tab.type, count: tab.snapshot.elements.filter((element) => !element.isDeleted).length, pages: tab.snapshot.elements.some((element) => element.customData?.sketchiziPage) };
  };
  const drawn = tabs()[0].snapshot.elements.filter((element) => !element.isDeleted && !element.customData?.sketchiziPagePaper).length;
  await expect.poll(live, { timeout: 10_000 }).toEqual({ type: "canvas", count: drawn + 1, pages: false });
  await page.reload();
  await expect(page.locator(".canvas-tab-item.is-active").getByRole("button", { name: "Present" })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  expect(await live()).toEqual({ type: "canvas", count: drawn + 1, pages: false });
});

test("an old file from disk shows all its pages too", async ({ page }) => {
  await page.addInitScript(() => { delete window.showOpenFilePicker; });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.locator(".desktop-app-workspace-trigger").first().click();
  const { elements, appState } = tabs()[0].snapshot;
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open from this computer" }).click();
  await (await chooser).setFiles({ name: "old.sketchizi", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ type: "excalidraw", version: 2, elements, appState, files: {} })) });
  await expect.poll(() => shownPages(page), { timeout: 10_000 }).toEqual([true, true, true]);
});

test("nothing offers Pages any more", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.locator(".canvas-tab-item.is-active").getByRole("button", { name: /close/i }).click(); // the last tab: the welcome page
  await expect(page.locator(".startup-canvas-option", { hasText: "Infinity" })).toBeVisible();
  await expect(page.locator(".startup-canvas-option", { hasText: "Pages" })).toHaveCount(0);
  await page.locator(".startup-canvas-option", { hasText: "Infinity" }).click();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await expect(page.locator(".canvas-tabs-create-option").first()).toBeVisible();
  await expect(page.locator(".canvas-tabs-create-option strong", { hasText: /^Pages/ })).toHaveCount(0);
});
