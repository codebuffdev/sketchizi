import { expect } from "@playwright/test";

/** A phone: touch, 390 wide. Below 768px Sketchizi has its own layout (src/components/app/phone/). */
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const KINDS = { infinity: "infinite", thinking: "thinking", network: "network", "system-design": "system-design", markdown: "markdown", todo: "todo" };

/** From the start page or from an open canvas to a new one. */
export async function newOnPhone(page, mode) {
  const home = page.locator(".ph-home"), bar = page.locator(".ph-bar");
  await expect(home.or(bar).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  if (mode === "todo") { // Tasks is a page of Home; the planner opens from there
    if (!await home.count()) await page.getByRole("button", { name: "Home", exact: true }).click();
    await page.getByRole("navigation", { name: "Sketchizi" }).getByRole("button", { name: "Tasks" }).click();
    await page.getByRole("button", { name: "Board, graph and timer" }).click();
  } else if (await home.count()) await home.locator(`.ph-kinds [data-canvas="${KINDS[mode]}"]`).click();
  else {
    await bar.locator(".ph-name").click();
    await page.getByRole("dialog", { name: "Canvas" }).or(page.locator(".ph-sheet")).first().getByRole("button", { name: "New canvas", exact: true }).click();
    await page.locator(`.ph-sheet [data-canvas="${KINDS[mode]}"]`).click();
  }
  await expect(home).toHaveCount(0);
  await expect(bar).toBeVisible();
  await page.waitForTimeout(700);
}
export const openOnPhone = async (page, mode) => { await page.goto("/?editor=1"); await newOnPhone(page, mode); };
