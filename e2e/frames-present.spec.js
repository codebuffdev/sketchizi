import { test, expect } from "@playwright/test";

/** Presenting frames from a normal canvas: the button, the slide itself, the keys, the laser and the slide order. */

async function openCanvas(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
}

async function drawFrame(page, x) {
  await page.keyboard.press("Alt+Shift+KeyF");
  await page.mouse.move(x, 250);
  await page.mouse.down();
  await page.mouse.move(x + 250, 400, { steps: 6 });
  await page.mouse.up();
}

const play = (page) => page.locator(".canvas-tab-item.is-active").getByRole("button", { name: "Present" });
const names = (page) => page.locator(".sk-slides-name");
async function openSlides(page) {
  await page.getByRole("button", { name: "Canvas options" }).click();
  await page.getByRole("button", { name: "Slides" }).click();
}
const counter = (page) => page.locator(".sk-frame-presenter-controls .sk-frame-nav-count");

test.beforeEach(async ({ page }) => {
  await openCanvas(page);
  await expect(play(page)).toHaveCount(0); // nothing to present
  const width = () => page.locator(".canvas-tab-item.is-active").evaluate((tab) => tab.getBoundingClientRect().width);
  const before = await width();
  await page.mouse.click(700, 600);
  await drawFrame(page, 200);
  await expect(page.getByText("Frame 1 added. Press play on the tab")).toBeVisible(); // a word, not a window
  await expect(page.getByTestId("frame-slides")).toHaveCount(0);
  await drawFrame(page, 600);
  await expect(play(page)).toBeVisible();
  expect(await width()).toBe(before); // the tab keeps its size
});

test("a canvas is presented full size, and no shortcut acts behind the slide", async ({ page }) => {
  await play(page).click();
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
  await expect(play(page)).toBeVisible();

  // The canvas has the keyboard again: F draws the next frame.
  await page.waitForTimeout(1000);
  await drawFrame(page, 900);
  await openSlides(page);
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2", "Frame 3"]);
});

test("the slide order is changed by dragging and undone in one step", async ({ page }) => {
  await openSlides(page);
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2"]);
  await expect(page.locator(".sk-slides-picture img")).toHaveCount(2);
  const slides = page.locator(".sk-slides-slide");
  const [first, second] = [await slides.nth(0).boundingBox(), await slides.nth(1).boundingBox()];
  await page.mouse.move(second.x + 60, second.y + 40);
  await page.mouse.down();
  await page.mouse.move(first.x + 60, first.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(names(page)).toHaveText(["Frame 2", "Frame 1"]);
  await page.keyboard.press("Control+z");
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2"]);
  await slides.nth(0).focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(names(page)).toHaveText(["Frame 2", "Frame 1"]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("frame-slides")).toHaveCount(0);
});

test("a copy of a frame gets the next number", async ({ page }) => {
  await page.keyboard.press("Control+d");
  await openSlides(page);
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2", "Frame 3"]);
});

test("New slide adds a frame of the same size, and undo takes it away", async ({ page }) => {
  await openSlides(page);
  await page.getByRole("button", { name: "New slide" }).click();
  await page.getByRole("button", { name: "New slide" }).click();
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2", "Frame 3", "Frame 4"]);
  await expect(page.locator(".sk-slides-list li").last()).toHaveClass(/is-current/);
  await page.keyboard.press("Control+z");
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2", "Frame 3"]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("frame-slides")).toHaveCount(0);
});

test("a slide is shown step by step, without changing the drawing", async ({ page }) => {
  for (const x of [220, 330]) {
    await page.keyboard.press("r");
    await page.mouse.move(x, 280);
    await page.mouse.down();
    await page.mouse.move(x + 60, 340, { steps: 4 });
    await page.mouse.up();
  }
  await openSlides(page);
  await page.getByRole("button", { name: "Show Frame 1 step by step" }).click();
  await expect(page.getByText("Frame 1 is shown in 2 steps")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("button", { name: "Show Frame 1 step by step" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Control+Shift+z");
  await expect(page.getByRole("button", { name: "Show Frame 1 step by step" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  await play(page).click();
  await page.keyboard.press("Home");
  const steps = page.getByTestId("slide-steps");
  const ink = () => steps.locator("canvas").last().evaluate((canvas) => { // dark pixels, as a share of the left and the right half
    const { width, height } = canvas, data = canvas.getContext("2d").getImageData(0, 0, width, height).data, halves = [0, 0];
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100) halves[(i / 4) % width < width * 0.44 ? 0 : 1] += 1;
    return halves.map((count) => count > 50);
  });
  await expect(steps).toHaveAttribute("data-shown", "1");
  await expect(page.locator(".excalidraw__canvas.static")).toBeHidden(); // it would show the rest
  await expect.poll(ink).toEqual([true, false]);
  await page.keyboard.press("ArrowRight");
  await expect.poll(ink).toEqual([true, true]);
  await expect(counter(page)).toHaveText("01/02");
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText("02/02");
  await expect(page.locator(".excalidraw__canvas.static")).toBeVisible();
  await page.keyboard.press("ArrowLeft"); // back: the whole slide, then its parts
  await expect(steps).toHaveAttribute("data-shown", "2");
  await page.keyboard.press("ArrowLeft");
  await expect(steps).toHaveAttribute("data-shown", "1");
  await page.keyboard.press("Escape");
  await expect(page.locator(".excalidraw__canvas.static")).toBeVisible();
});

test("the pen and a closer look stay out of the drawing, and the next key shows the full slide", async ({ page }) => {
  await play(page).click();
  await page.keyboard.press("Home");
  await expect(counter(page)).toHaveText("01/02");
  await page.waitForTimeout(900);
  const mask = () => page.locator(".sk-frame-mask").nth(2).evaluate((side) => side.getBoundingClientRect().width); // beside the slide
  const width = () => page.getByTestId("slide-ink").evaluate((ink) => ink.getBoundingClientRect().width);

  await page.keyboard.press("p");
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.mouse.move(700, 380, { steps: 5 });
  await page.mouse.up();
  await page.mouse.click(300, 300);
  await expect(page.locator("[data-testid=slide-ink] path")).toHaveCount(2);
  await expect(counter(page)).toHaveText("01/02"); // a click draws, it does not go on
  await page.keyboard.press("Control+z");
  await expect(page.locator("[data-testid=slide-ink] path")).toHaveCount(1);
  await page.keyboard.press("p");

  const full = await width();
  await page.mouse.move(600, 340);
  await page.mouse.wheel(0, -400);
  await expect.poll(width).toBeGreaterThan(full * 1.5);
  await page.mouse.down(); // dragging moves it, and is no click
  await page.mouse.move(760, 340, { steps: 5 });
  await page.mouse.up();
  await expect(counter(page)).toHaveText("01/02");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Math.abs((await width()) - full)).toBeLessThan(2);
  await expect(counter(page)).toHaveText("01/02");
  await page.keyboard.press("z");
  await expect.poll(width).toBeGreaterThan(full * 2);
  await page.keyboard.press("z");
  await expect.poll(async () => Math.abs((await width()) - full)).toBeLessThan(2);
  expect(await mask()).toBeGreaterThan(0);

  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText("02/02");
  await expect(page.getByTestId("slide-ink")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await openSlides(page);
  await expect(names(page)).toHaveText(["Frame 1", "Frame 2"]); // Ctrl+Z took a line of the pen, not a frame
});
