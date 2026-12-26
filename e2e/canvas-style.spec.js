import { test, expect } from "@playwright/test";

for (const theme of ["dark", "light"]) {
  test(`Canvas Style (${theme}): Blank turns the pattern off, a pattern turns it on, and snap is a visible switch`, async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem("diagram-app-theme", value);
      localStorage.setItem("sketchizi-grid-enabled", "true");
    }, theme);
    await page.goto("/?editor=1");
    await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
    await page.getByRole("button", { name: "Expand utility rail" }).click();
    await page.getByRole("button", { name: "Canvas style" }).click();
    const panel = page.getByRole("dialog", { name: "Canvas style" });
    const pattern = (name) => panel.getByRole("button", { name });
    const shown = page.locator(".sketchizi-grid-spotlight.is-grid-enabled");
    await expect(shown).toHaveCount(1);

    await pattern(/^Blank/).click();
    await expect(shown).toHaveCount(0);
    await expect(pattern(/^Blank/)).toHaveAttribute("aria-pressed", "true");
    await pattern(/^Dot Grid/).click();
    await expect(shown).toHaveClass(/is-dots-style/);
    await expect(panel.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(pattern(/^Dot Grid/)).toHaveAttribute("aria-pressed", "true");

    const snap = panel.getByRole("switch", { name: /Snap to grid/ });
    const track = () => snap.locator(".csp-switch").evaluate((node) => getComputedStyle(node).backgroundColor);
    const off = await track();
    expect(off).not.toBe("rgba(0, 0, 0, 0)"); // the track can be seen, not only its knob
    await snap.click();
    await expect(snap).toHaveAttribute("aria-checked", "true");
    await expect.poll(track).not.toBe(off);

    // Everything fits: no name is cut off and the panel does not scroll.
    expect(await panel.evaluate((node) => [node, ...node.querySelectorAll(".csp-pattern-card")]
      .filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => `${part.textContent}: ${part.scrollWidth} in ${part.clientWidth}`))).toEqual([]);
  });
}

test("a new canvas offers templates below its backgrounds, and keeps the background that was chosen", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option", { hasText: "Infinity" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a grid style" });
  await dialog.getByRole("radio", { name: "Dot Grid" }).click();
  await dialog.getByRole("button", { name: "Browse templates" }).click();
  await expect(dialog).toHaveCount(0);
  const templates = page.getByRole("heading", { name: "What are you designing?" });
  await expect(templates).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(templates).toHaveCount(0);
  await expect(page.locator(".sketchizi-grid-spotlight.is-grid-enabled.is-dots-style")).toHaveCount(1);
});
