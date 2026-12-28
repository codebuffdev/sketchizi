import { expect, test } from "@playwright/test";

const add = async (page, name) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${name}`).click();
};
const openMenu = (page) => page.getByRole("button", { name: "Open application menu" }).click();
const paper = (page, selector) => page.locator(selector).first().evaluate((node) => getComputedStyle(node).backgroundColor);
const canvasColor = (page) => page.evaluate(() => { const at = document.querySelector(".excalidraw canvas.static"); return [...at.getContext("2d").getImageData(at.width / 2, at.height / 3, 1, 1).data].join(); });
const ROOTS = { markdown: ".mdt-root", thinking: ".tb-root", network: ".nl-root" };

test("a background chosen in a notebook shows there, in the other pages and after a reload, and not on a drawing", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => { if (!localStorage.getItem("diagram-app-theme")) localStorage.setItem("diagram-app-theme", "dark"); });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  const before = await canvasColor(page);
  await add(page, "markdown");
  await expect(page.locator(".mdt-root")).toBeVisible();
  const normal = await paper(page, ".mdt-root");
  await openMenu(page);
  await page.getByRole("button", { name: "Dusk Plum" }).click();
  expect(await paper(page, ".mdt-root")).toBe("rgb(33, 27, 36)");
  await expect(page.getByRole("button", { name: "Dusk Plum" })).toHaveAttribute("aria-pressed", "true");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-color.png` });
  // Light has a colour of its own.
  await page.locator(".ska-modes").getByRole("button", { name: "Light" }).click();
  await expect(page.locator(".mdt-root.is-light")).toBeVisible();
  await page.getByLabel("Page background hex colour").fill("#faf7f2");
  expect(await paper(page, ".mdt-root")).toBe("rgb(250, 247, 242)");
  await page.locator(".ska-modes").getByRole("button", { name: "Dark" }).click();
  await expect.poll(() => paper(page, ".mdt-root")).toBe("rgb(33, 27, 36)");
  await page.keyboard.press("Escape");
  for (const mode of ["thinking", "network"]) {
    await add(page, mode);
    await expect(page.locator(ROOTS[mode])).toBeVisible();
    expect(await paper(page, ROOTS[mode]), mode).toBe("rgb(33, 27, 36)");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-color-${mode}.png` });
  }
  await page.locator(".canvas-tab-item").first().click(); // To-do opens from a drawing
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Todo List" }).click();
  await expect(page.locator(".tm-root main")).toBeVisible();
  expect(await paper(page, ".tm-root")).toBe("rgb(33, 27, 36)");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-color-todo.png` });
  await page.waitForTimeout(700);
  await page.locator(".canvas-tab-item").first().click();
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await expect.poll(() => canvasColor(page)).toBe(before);
  await page.locator(".canvas-tab-item", { hasText: "Notebook" }).click();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator(".mdt-root")).toBeVisible({ timeout: 20_000 });
  expect(await paper(page, ".mdt-root")).toBe("rgb(33, 27, 36)");
  await openMenu(page);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  expect(await paper(page, ".mdt-root")).toBe(normal);
});
