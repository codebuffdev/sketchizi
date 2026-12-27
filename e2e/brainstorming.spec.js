import { test, expect } from "@playwright/test";

const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const openBoard = async (page) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.getByRole("menuitem", { name: /Brainstorming/ }).click();
  await expect(page.getByText("What are we brainstorming?")).toBeVisible();
};

for (const theme of ["light", "dark"]) {
  test(`a topic starts the map, ideas are collected, placed and tidied (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("diagram-app-theme", t), theme);
    await openBoard(page);
    await expect(page.getByRole("tab", { name: /Brainstorm 1/ })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "What are we brainstorming?" })).toBeFocused();
    await shoot(page, `bs-empty-${theme}`);

    const box = page.getByRole("textbox", { name: "Capture a thought" });
    const ideas = ["People forget to save their work", "What happens when the internet drops while someone is in the middle of a drawing?", "Autosave every change", "Show a small saved sign near the tab name", "/i Most people never open settings", "Keep the last ten versions"];
    for (const idea of ideas) { await box.fill(idea); await box.press("Enter"); }
    await shoot(page, `bs-queue-${theme}`);
    await page.getByRole("button", { name: "Place all" }).click();
    const cards = page.locator(".tb-card");
    await expect(cards).toHaveCount(ideas.length);
    // A long idea is shown in full: the box is as tall as its text.
    const cut = await page.locator("textarea.tb-card-title").evaluateAll((all) => all.filter((t) => t.scrollHeight > t.clientHeight + 1).map((t) => t.value));
    expect(cut).toEqual([]);
    // Plain notes carry no badge; other types do.
    await expect(page.locator(".tb-pill")).toHaveText(["Question", "Insight"]);

    await page.getByRole("button", { name: "Tidy up" }).click();
    await page.waitForTimeout(200);
    const boxes = await cards.evaluateAll((all) => all.map((c) => c.getBoundingClientRect().toJSON()));
    for (const a of boxes) for (const b of boxes) if (a !== b) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    const columns = new Set(await cards.evaluateAll((all) => all.map((c) => c.style.left)));
    expect(columns.size).toBe(3);
    await shoot(page, `bs-tidy-${theme}`);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  });
}

test("Enter on a topic makes a map; Tab adds the first branch", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("textbox", { name: "What are we brainstorming?" }).fill("Better onboarding");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-mm-node]")).toHaveCount(1);
  await expect(page.locator("[data-mm-node]")).toContainText("Better onboarding");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Shorter form");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-mm-node]").filter({ hasText: "Shorter form" })).toHaveCount(1);
  await shoot(page, "bs-map");
});

test("a new card: type its idea, Enter goes to the details", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("button", { name: "Blank board" }).click();
  await page.keyboard.press("n");
  await page.keyboard.type("An idea that is a good deal longer than one line of a card can hold");
  await expect(page.locator("textarea.tb-card-title")).toHaveValue(/one line of a card can hold$/);
  await shoot(page, "bs-edit");
  await page.keyboard.press("Enter");
  await page.keyboard.type("the details");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tb-card-body")).toHaveText("the details");
});

test("on a phone the start fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBoard(page);
  const at = await page.locator(".tb-empty").boundingBox();
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(at.x + at.width).toBeLessThanOrEqual(390);
  await shoot(page, "bs-phone");
});
