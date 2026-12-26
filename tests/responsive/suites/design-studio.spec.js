import { test, expect } from "../fixtures/responsive.fixture.js";
import { SEL, openCommand, isVisible, settle } from "../helpers/suite-kit.js";

async function openGallery(qa) {
  await openCommand(qa.page, "Browse Templates").catch(() => {});
  const ok = await isVisible(qa.page, SEL.designScreen, 10_000);
  if (!ok) qa.gap("Design Studio", `template gallery did not open from "Browse Templates" at ${qa.viewport.id}`);
  return ok;
}

const GRIDS = [{ name: "template-grid", selector: ".templates-grid" }];

test.describe("L · Design Studio", () => {
  test.beforeEach(async ({ qa }) => { await qa.boot(); });

  test("template gallery renders and the grid reflows", async ({ qa, page }) => {
    if (!(await openGallery(qa))) return;
    await expect(page.locator(SEL.designTemplates).first()).toBeVisible();
    const { stats } = await qa.checkpoint("gallery", { checks: ["overflow", "clipping", "overlap", "touch", "text", "layout"], grids: GRIDS });
    const cols = stats.grids?.find((g) => g.name === "template-grid")?.columns;
    if (cols != null) {
      const w = qa.viewport.width;
      const max = w < 520 ? 2 : w < 900 ? 3 : 8;
      expect.soft(cols, `template grid has ${cols} columns at ${w}px`).toBeLessThanOrEqual(max);
      expect.soft(cols).toBeGreaterThanOrEqual(1);
    }
  });

  test("search and category navigation", async ({ qa, page }) => {
    if (!(await openGallery(qa))) return;
    const search = page.locator(SEL.designSearch).first();
    await expect(search).toBeVisible();
    await search.fill("aws");
    await settle(page);
    await qa.checkpoint("search-aws", { checks: ["overflow", "clipping", "overlap", "text", "layout"], grids: GRIDS });
    await search.fill("zzzz-nothing-matches");
    await settle(page);
    await qa.checkpoint("search-empty", { checks: ["overflow", "clipping", "text"] });
    await search.fill("");
    const cats = page.locator(`${SEL.designCategories} button`);
    const n = await cats.count();
    if (n > 1) {
      // Category strip may scroll horizontally on phones; the last category must be reachable.
      const last = cats.nth(n - 1);
      await last.scrollIntoViewIfNeeded().catch(() => {});
      await last.click().catch(() => {});
      await settle(page);
      await qa.checkpoint("last-category", { checks: ["overflow", "clipping", "overlap", "touch"], grids: GRIDS });
    } else qa.gap("Design Studio categories", "category tabs not found");
  });

  test("choosing a template opens it on the canvas", async ({ qa, page }) => {
    if (!(await openGallery(qa))) return;
    await page.locator(`${SEL.designTemplates} .templates-card`).first().click();
    await expect(page.locator(SEL.designScreen)).toBeHidden({ timeout: 20_000 });
    await settle(page);
    await qa.checkpoint("template-opened", { checks: ["overflow", "clipping", "overlap", "touch", "text", "layout"] });
  });
});
