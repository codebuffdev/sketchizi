import { test, expect } from "../fixtures/responsive.fixture.js";
import { SEL, openOrGap, isVisible, settle, isTouch } from "../helpers/suite-kit.js";
import { touchTap } from "../helpers/canvas.js";

test.describe("C · Primary tool dock", () => {
  test.beforeEach(async ({ qa }) => { await qa.boot(); });

  test("open and folded states", async ({ qa, page }) => {
    const dock = page.locator(SEL.primaryDock).first();
    await expect(dock).toHaveClass(/is-expanded/);
    await qa.checkpoint("open");
    const fold = page.locator(SEL.primaryDockCollapse).first();
    if (!(await fold.isVisible().catch(() => false))) return; // the phone row is never folded
    await fold.click();
    await expect(dock).not.toHaveClass(/is-expanded/);
    await qa.checkpoint("folded");
    await fold.click();
    await expect(dock).toHaveClass(/is-expanded/);
  });

  test("a tap or click on a tool arms it", async ({ qa, page }) => {
    const shapes = page.locator(`${SEL.primaryDockButton}[data-slot="shapes"]`);
    if (isTouch(qa)) {
      const box = await shapes.boundingBox();
      await touchTap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
    } else await shapes.click();
    await settle(page);
    await expect(shapes).toHaveAttribute("aria-pressed", "true");
    await qa.checkpoint("shape-active");
  });

  test("every tool button is reachable inside the viewport", async ({ qa, page }) => {
    const buttons = page.locator(SEL.primaryDockButton);
    expect(await buttons.count()).toBe(8);
    const list = page.locator(".sketchizi-tool-sidebar-list").first();
    expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth + 1), "the dock must never scroll sideways").toBe(false);
    for (const button of [buttons.first(), buttons.last()]) {
      await button.scrollIntoViewIfNeeded().catch(() => {});
      const box = await button.boundingBox();
      expect.soft(box.x, "left of viewport").toBeGreaterThanOrEqual(-1);
      expect.soft(box.y, "above viewport").toBeGreaterThanOrEqual(-1);
      expect.soft(box.x + box.width, "beyond right edge").toBeLessThanOrEqual(qa.viewport.width + 1);
      expect.soft(box.y + box.height, "beyond bottom edge").toBeLessThanOrEqual(qa.viewport.height + 1);
    }
  });

  test("dock behaves while the icon library is open", async ({ qa, page }) => {
    const ok = await openOrGap(qa, "Icon library", { selector: SEL.iconPanel, controls: [SEL.iconToggle], command: "Open Icon Library" });
    if (!ok) return;
    await qa.checkpoint("dock-with-library-open");
    expect.soft(await isVisible(page, SEL.primaryDock) || vpHidden(qa), "dock vanished while library open (acceptable only on small viewports)").toBe(true);
  });
});

function vpHidden(qa) { return qa.viewport.width < 768; }
