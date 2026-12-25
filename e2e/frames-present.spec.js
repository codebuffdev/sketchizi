import { test, expect } from "@playwright/test";

/** Presenting frames from a normal canvas: the button, the slide itself, the keys, the laser and the slide order. */

async function openCanvas(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
}

async function drawFrame(page, x) {
  await page.keyboard.press("f");
  await page.mouse.move(x, 250);
  await page.mouse.down();
  await page.mouse.move(x + 250, 400, { steps: 6 });
  await page.mouse.up();
}

const present = (page) => page.getByTestId("canvas-present").getByRole("button", { name: "Present", exact: true });
const counter = (page) => page.locator(".sk-frame-presenter-controls .sk-frame-nav-count");

test.beforeEach(async ({ page }) => {
  await openCanvas(page);
  await expect(page.getByTestId("canvas-present")).toHaveCount(0); // nothing to present, nothing in the way
  await page.mouse.click(700, 600);
  await drawFrame(page, 200);
  await drawFrame(page, 600);
  await expect(present(page)).toBeVisible();
});

test("a canvas is presented full size, and no shortcut acts behind the slide", async ({ page }) => {
  await present(page).click();
  await page.keyboard.press("Home");
  await expect(counter(page)).toHaveText("01/02");
  // The drawing covers the whole window: a slide is not pushed down or cut off.
  await expect.poll(() => page.locator(".excalidraw__canvas.static").evaluate((canvas) => { const box = canvas.getBoundingClientRect(); return [box.top, box.bottom - window.innerHeight]; })).toEqual([0, 0]);
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeHidden();
  // The title bar of full screen paints its background on the body: it must not lie over the slide.
  expect(await page.evaluate(() => { const bar = getComputedStyle(document.body, "::before"); return bar.content === "none" || bar.visibility === "hidden"; })).toBe(true);
  await expect(page.locator(".excalidraw__canvas.static")).toBeVisible();

  for (const key of ["r", "k", "?", "Control+k", "Delete"]) await page.keyboard.press(key);
  await expect(page.locator(".sketchizi-command-palette-overlay")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText("02/02");

  await page.keyboard.press("l");
  await expect(page.getByTestId("frame-laser")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("frame-presenter")).toHaveCount(0);
  await expect(present(page)).toBeVisible();
});

test("the slide order is changed by dragging and undone in one step", async ({ page }) => {
  await page.getByRole("button", { name: "Slide order" }).click();
  const grips = page.locator(".sk-frame-jump-grip");
  const current = page.locator(".sk-frame-jump-option.is-current .sk-frame-jump-index");
  const before = await current.innerText();
  const [first, second] = [await grips.nth(0).boundingBox(), await grips.nth(1).boundingBox()];
  await page.mouse.move(second.x + 8, second.y + 14);
  await page.mouse.down();
  await page.mouse.move(first.x + 8, first.y + 4, { steps: 6 });
  await page.mouse.up();
  await expect(current).not.toHaveText(before);
  await page.keyboard.press("Control+z");
  await expect(current).toHaveText(before);
});
