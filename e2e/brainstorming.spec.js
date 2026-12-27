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
  await page.getByRole("button", { name: "Blank", exact: true }).click();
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

for (const width of [2000, 1440, 1200, 960]) {
  test(`the start is in the middle with the panel open or closed, and never under it (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openBoard(page);
    const start = page.locator(".tb-empty");
    const panel = page.locator("[data-brain-dump-panel]");
    const middle = async () => { const at = await start.boundingBox(); return at.x + at.width / 2; };
    const toggle = page.getByRole("button", { name: "Brain-dump scratchpad" });
    if (!await panel.count()) await toggle.click();
    await page.waitForTimeout(250);
    const at = await start.boundingBox();
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + at.width).toBeLessThanOrEqual((await panel.boundingBox()).x);
    if (width >= 1440) expect(Math.abs(await middle() - width / 2)).toBeLessThan(1);
    await shoot(page, `bs-centre-${width}`);
    await toggle.click();
    await expect(panel).toHaveCount(0);
    expect(Math.abs(await middle() - width / 2)).toBeLessThan(1);
    // The map begins where the topic was typed.
    await page.getByRole("textbox", { name: "What are we brainstorming?" }).fill("Better onboarding");
    await page.keyboard.press("Enter");
    const root = await page.locator("[data-mm-node]").boundingBox();
    expect(Math.abs(root.x + root.width / 2 - width / 2)).toBeLessThan(12); // the box gets its real width once drawn
  });
}

test("a framework: a typed topic is its heading, hints give way to typing, + and Ctrl+Enter add more", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("textbox", { name: "What are we brainstorming?" }).fill("Move to a new host");
  await page.getByRole("button", { name: "Pros and cons" }).click();
  await expect(page.locator("[data-tbtext]")).toContainText("Move to a new host");
  const cards = page.locator(".tb-card");
  await expect(cards).toHaveCount(6);
  await page.waitForTimeout(300);
  await shoot(page, "fw-pros");
  await expect(page.getByText(/open question/)).toHaveCount(0); // nothing is filled in yet

  const first = cards.first();
  await first.dblclick();
  await page.keyboard.type("Half the price");
  await page.keyboard.press("Control+Enter");
  await expect(cards).toHaveCount(7);
  await page.waitForTimeout(300); // the new card has been measured: that is not a step to undo
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  await page.keyboard.press("Control+z"); // only the new card goes, not what was typed before it
  await expect(cards).toHaveCount(6);
  await expect(first.locator("textarea")).toHaveValue("Half the price");
  await first.dblclick();
  await page.keyboard.press("Control+Enter");
  await expect(cards).toHaveCount(7);
  await expect(page.locator(".tb-card.is-editing")).toHaveCount(1);
  await page.keyboard.type("Faster in Asia");
  await page.keyboard.press("Escape");
  await first.dblclick();
  await page.keyboard.type("Half the price, and that is for a machine that is twice as big as the one we rent today, so we could drop the second one");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add a card to Cons" }).click();
  await page.keyboard.type("A weekend of work");
  await page.keyboard.press("Escape");
  await expect(cards).toHaveCount(8);
  const written = await page.locator("textarea.tb-card-title").evaluateAll((all) => all.map((t) => t.value).filter(Boolean));
  expect(written.sort()).toEqual(["A weekend of work", "Faster in Asia", expect.stringMatching(/^Half the price, and/)]);
  await page.waitForTimeout(200);
  const boxes = await cards.evaluateAll((all) => all.map((c) => c.getBoundingClientRect().toJSON()));
  for (const a of boxes) for (const b of boxes) if (a !== b) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  await shoot(page, "fw-pros-filled");
});

test("every framework opens whole on the screen, and the lists show them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-theme", "dark"));
  await openBoard(page);
  await page.getByRole("button", { name: "Frameworks", exact: true }).click();
  await shoot(page, "fw-list");
  await page.getByRole("button", { name: "All frameworks" }).click();
  const gallery = page.getByRole("dialog", { name: "Frameworks" });
  await shoot(page, "fw-gallery");
  const adds = await gallery.getByRole("button", { name: /^Add .* to board$/ }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
  expect(adds.length).toBe(17);
  await page.keyboard.press("Escape");
  for (const name of ["How Might We", "SCAMPER", "Crazy 8s", "Worst Idea First", "5 Whys", "Pre-Mortem", "Now, Next, Later"]) {
    await page.getByRole("button", { name: "Frameworks", exact: true }).click();
    await page.getByRole("textbox", { name: "Search frameworks" }).fill(name);
    await page.locator(".tb-fw-row").first().click();
    await page.waitForTimeout(250);
    const size = page.viewportSize();
    for (const zone of await page.locator(".tb-cluster").evaluateAll((all) => all.map((c) => c.getBoundingClientRect().toJSON()))) {
      expect(zone.left).toBeGreaterThanOrEqual(0); expect(zone.top).toBeGreaterThanOrEqual(0);
      expect(zone.right).toBeLessThanOrEqual(size.width); expect(zone.bottom).toBeLessThanOrEqual(size.height);
    }
    await shoot(page, `fw-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(page.locator(".tb-cluster")).toHaveCount(0);
  }
});
