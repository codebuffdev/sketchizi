import { test, expect } from "@playwright/test";

for (const theme of ["dark", "light"]) {
  test(`Canvas Style (${theme}): Blank turns the pattern off, a pattern turns it on, and snap is a visible switch`, async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem("diagram-app-theme", value);
      localStorage.setItem("sketchizi-grid-enabled", "true");
    }, theme);
    await page.goto("/?editor=1");
    await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
    await page.getByRole("button", { name: "View options" }).click();
    const panel = page.getByRole("dialog", { name: "View" });
    const pattern = (name) => panel.getByRole("button", { name });
    const shown = page.locator(".sketchizi-grid-spotlight.is-grid-enabled");
    await expect(shown).toHaveCount(1);

    await pattern(/^Blank/).click();
    await expect(shown).toHaveCount(0);
    await expect(pattern(/^Blank/)).toHaveAttribute("aria-pressed", "true");
    await pattern(/^Dot Grid/).click();
    await expect(shown).toHaveClass(/is-dots-style/);
    await expect(panel.getByRole("group", { name: "Canvas patterns" }).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(pattern(/^Dot Grid/)).toHaveAttribute("aria-pressed", "true");

    const snap = panel.getByRole("switch", { name: /Snap to grid/ });
    const track = () => snap.locator("i").evaluate((node) => getComputedStyle(node).backgroundColor);
    const off = await track();
    expect(off).not.toBe("rgba(0, 0, 0, 0)"); // the track can be seen, not only its knob
    await snap.click();
    await expect(snap).toHaveAttribute("aria-checked", "true");
    await expect.poll(track).not.toBe(off);

    // Everything fits: no name is cut off and the panel does not scroll.
    expect(await panel.evaluate((node) => [node, ...node.querySelectorAll(".ob-pattern")]
      .filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => `${part.textContent}: ${part.scrollWidth} in ${part.clientWidth}`))).toEqual([]);
  });
}

const newCanvas = async (page) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option", { hasText: "Infinity" }).click();
  const cards = page.getByRole("region", { name: "What are you drawing?" });
  await expect(cards).toBeVisible();
  return cards;
};

test("a new canvas asks what is drawn, offers the templates, and keeps the background that was chosen", async ({ page }) => {
  const cards = await newCanvas(page);
  await cards.getByRole("button", { name: "Dots", exact: true }).click();
  await cards.getByRole("button", { name: "Browse all templates" }).click();
  await expect(cards).toHaveCount(0);
  const templates = page.getByRole("heading", { name: "Templates", exact: true });
  await expect(templates).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(templates).toHaveCount(0);
  await expect(page.locator(".sketchizi-grid-spotlight.is-grid-enabled.is-dots-style")).toHaveCount(1);
});

test("a card puts its drawing on this canvas, and drawing sends the cards away", async ({ page }) => {
  let cards = await newCanvas(page);
  await cards.getByRole("button", { name: /^Database/ }).click();
  await expect(cards).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2); // no third tab
  await expect(page.getByText("Database / ERD opened")).toBeVisible();
  cards = await newCanvas(page);
  await page.keyboard.press("r"); // no focus to win back first
  await expect(cards).toHaveCount(0);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 5 }); await page.mouse.up();
  await expect(page.getByRole("toolbar", { name: /options$/ })).toBeVisible();
});
