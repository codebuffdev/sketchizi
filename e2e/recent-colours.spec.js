import { expect, test } from "@playwright/test";

/** "Your colours": the last three a person picked, shared by Line, Fill and text, in the colours of the bar. */
const BAR = ".sketchizi-tool-options-dock";
const recent = (page) => page.locator(`${BAR} .sk-opt-recent button`);
const names = (page) => recent(page).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label").split(" ").pop()));

async function openCanvas(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const card = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await card.isVisible({ timeout: 4000 }).catch(() => false)) await card.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
}

async function drawBox(page) {
  await page.keyboard.press("r");
  await page.mouse.move(420, 240);
  await page.mouse.down();
  await page.mouse.move(640, 380, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Line and fill color" }).click();
  await expect(page.getByRole("dialog", { name: "Color", exact: true })).toBeVisible();
}

/** What the system's picker does: an `input` event for each shade, one `change` when it closes. */
const pick = (page, ...shades) => page.locator(`${BAR} input[type="color"]`).evaluate((input, list) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  for (const shade of list) { set.call(input, shade); input.dispatchEvent(new Event("input", { bubbles: true })); }
  input.dispatchEvent(new Event("change", { bubbles: true }));
}, shades);

test("a drag saves one colour; the newest is first; kept after a reload", async ({ page }) => {
  await openCanvas(page);
  await drawBox(page);
  await expect(recent(page)).toHaveCount(0);
  await pick(page, "#c02000", "#c02040", "#c02060");
  await expect.poll(() => names(page)).toEqual(["#c02060"]);

  await page.getByRole("button", { name: "Fill", exact: true }).click();
  await expect.poll(() => names(page)).toEqual(["#c02060"]); // the same list for Fill
  for (const color of ["#20c060", "#2060c0", "#c0a020"]) await pick(page, color);
  await expect.poll(() => names(page)).toEqual(["#c0a020", "#2060c0", "#20c060"]);
  await pick(page, "#20c060");
  await expect.poll(() => names(page)).toEqual(["#20c060", "#c0a020", "#2060c0"]);

  await page.reload();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("r");
  await page.getByRole("button", { name: "Line and fill color" }).click();
  await expect.poll(() => names(page)).toEqual(["#20c060", "#c0a020", "#2060c0"]);
});

test("text has the same colours, and its picker saves one when it closes", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem("sketchizi.recentCustomColors")) localStorage.setItem("sketchizi.recentCustomColors", '["#20c060"]'); });
  await openCanvas(page);
  await page.keyboard.press("t");
  await page.mouse.click(520, 380);
  await page.keyboard.type("Hello");
  await page.getByRole("button", { name: "Text color", exact: true }).click();
  await expect.poll(() => names(page)).toEqual(["#20c060"]);
  await recent(page).first().click();
  await expect(recent(page).first()).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Custom color", exact: true }).click();
  const area = await page.locator(".sk-td-sv").boundingBox();
  for (const [x, y] of [[0.3, 0.3], [0.6, 0.2], [0.8, 0.4]]) await page.mouse.click(area.x + area.width * x, area.y + area.height * y);
  await expect.poll(() => names(page)).toEqual(["#20c060"]); // still open: nothing saved yet
  await page.getByRole("button", { name: "Custom color", exact: true }).click();
  await expect(recent(page)).toHaveCount(2);
  expect((await names(page))[1]).toBe("#20c060");
});
