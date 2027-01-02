import { expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// The button beside the menu: where the open tab is kept, and a page going in when it was saved.
const DAY = "2026-12-20T10:00:00Z";
const icon = (page) => page.locator(".desktop-app-workspace-trigger .storage-icon");
const sheet = (page) => page.locator(".desktop-app-workspace-trigger .storage-icon-page");
const drawBox = async (page, x) => {
  await page.keyboard.press("r");
  await page.mouse.move(x, 300); await page.mouse.down(); await page.mouse.move(x + 120, 380, { steps: 4 }); await page.mouse.up();
  await page.keyboard.press("Escape");
};
/** Counts how often a page went in, also when it is gone before the test looks. */
const watch = (page) => page.evaluate(() => {
  window.pagesIn = 0;
  new MutationObserver((list) => { for (const { addedNodes } of list) for (const node of addedNodes) if (node.querySelector?.(".storage-icon-page") || node.matches?.(".storage-icon-page")) window.pagesIn += 1; })
    .observe(document.querySelector(".desktop-app-workspace-trigger"), { childList: true, subtree: true });
});
const pagesIn = (page) => page.evaluate(() => window.pagesIn);

test("a canvas in this browser: a window, one page for a burst of edits, no colour offline", async ({ page, context }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await expect(icon(page)).toHaveAttribute("data-place", "browser");
  await expect(page.locator(".canvas-tab-item.is-active .ob-save-sign")).toBeHidden();
  await page.waitForTimeout(2500);
  await watch(page);
  await drawBox(page, 400);
  await expect.poll(() => pagesIn(page)).toBe(1);
  await drawBox(page, 600);
  await page.waitForTimeout(2500);
  expect(await pagesIn(page)).toBe(1);
  await expect(sheet(page)).toHaveCount(0); // over
  await context.setOffline(true);
  await expect(page.locator(".ob-offline")).toBeVisible();
  await expect(icon(page)).toHaveAttribute("class", "storage-icon is-browser");
});

test("a cloud file: a cloud, gold and struck offline, red when the save is refused; another tab has its own place", async ({ page, context }) => {
  let refuse = false, rev = 3, saves = 0;
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
  const row = { id: "d1", projectId: "p1", name: "My plan", format: "excalidraw", createdAt: DAY, updatedAt: DAY, serializedBytes: 900, outline: { extensions: {}, elements: [] } };
  let doc = { elements: [], appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" };
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api/workspace", "");
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/projects") return json(route, { projects: [{ id: "p1", name: "Work", updatedAt: DAY }] });
    if (path === "/projects/p1/diagrams") return json(route, [{ ...row, revision: rev }]);
    if (path === "/diagrams/d1" && request.method() === "PUT") {
      if (refuse) return json(route, { error: "Too large.", code: "refused" }, 413);
      doc = bodyOf(request); saves += 1;
      return json(route, { id: "d1", revision: rev += 1 });
    }
    return json(route, path === "/diagrams/d1" ? { ...row, revision: rev, document: doc } : {});
  });
  await page.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("My plan", { timeout: 20_000 });
  await expect(icon(page)).toHaveAttribute("data-place", "cloud");
  await page.waitForTimeout(2000);
  await watch(page);
  await drawBox(page, 400);
  await expect.poll(() => saves).toBe(1);
  await expect.poll(() => pagesIn(page)).toBe(1);

  await context.setOffline(true);
  await expect(icon(page)).toHaveClass(/is-off/);
  await context.setOffline(false);
  await expect(icon(page)).not.toHaveClass(/is-off/);

  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--infinity").click();
  await expect(icon(page)).toHaveAttribute("data-place", "browser");
  await expect(page.locator(".canvas-tab-item:not(.is-active) .canvas-tab-sync")).toHaveCount(0);
  await page.locator(".canvas-tab-item:not(.is-active) .canvas-tab").filter({ hasText: "My plan" }).click();
  await expect(icon(page)).toHaveAttribute("data-place", "cloud");

  refuse = true;
  await page.waitForTimeout(1000);
  await drawBox(page, 700);
  await expect(icon(page)).toHaveClass(/is-bad/, { timeout: 15_000 });
  await expect(page.locator(".desktop-app-workspace-trigger")).toHaveAttribute("title", "Files. This tab: Cloud save failed");
});

test("with reduced motion nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await drawBox(page, 400);
  await expect(sheet(page)).toBeAttached();
  await expect(sheet(page)).toBeHidden();
});
