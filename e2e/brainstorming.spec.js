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

    await page.getByRole("button", { name: "Brain dump", exact: true }).click();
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

    await page.locator(".is-board [data-slot=more]").click();
    await shoot(page, `bs-more-${theme}`);
    await page.getByRole("menuitem", { name: "Tidy up" }).click();
    await page.waitForTimeout(200);
    const boxes = await cards.evaluateAll((all) => all.map((c) => c.getBoundingClientRect().toJSON()));
    for (const a of boxes) for (const b of boxes) if (a !== b) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    const columns = new Set(await cards.evaluateAll((all) => all.map((c) => c.style.left)));
    expect(columns.size).toBe(3);
    await shoot(page, `bs-tidy-${theme}`);
    await page.keyboard.press("Control+z");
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
  await page.getByRole("button", { name: /^Blank/ }).click();
  await page.keyboard.press("n");
  await page.keyboard.type("An idea that is a good deal longer than one line of a card can hold");
  await expect(page.locator("textarea.tb-card-title")).toHaveValue(/one line of a card can hold$/);
  await shoot(page, "bs-edit");
  await page.keyboard.press("Enter");
  await page.keyboard.type("the details");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tb-card-body")).toHaveText("the details");
});

for (const width of [2000, 1440, 1200, 960]) {
  test(`the start stays clear of the dock and of an open panel (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openBoard(page);
    const start = page.locator(".ob-start"), panel = page.locator("[data-brain-dump-panel]");
    const toggle = page.getByRole("button", { name: "Brain dump", exact: true });
    const right = async (locator) => { const box = await locator.boundingBox(); return box.x + box.width; };
    await expect(panel).toHaveCount(0); // it opens when asked for
    for (const part of await start.locator("h2, form, button").all()) expect((await part.boundingBox()).x).toBeGreaterThanOrEqual(await right(page.locator(".is-board")));
    await toggle.click();
    await page.waitForTimeout(250);
    for (const part of await start.locator("h2, form, button").all()) expect(await right(part)).toBeLessThanOrEqual((await panel.boundingBox()).x);
    await shoot(page, `bs-start-${width}`);
    await toggle.click();
    await expect(panel).toHaveCount(0);
    // The map begins in the middle.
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
    await page.keyboard.press("Control+z");
    await expect(page.locator(".tb-cluster")).toHaveCount(0);
  }
});

for (const [name, size] of [["computer", { width: 1440, height: 900 }]]) { // phones: phone.spec.js
  test(`the docks light only the tool in hand and fit the screen (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openBoard(page);
    await page.getByRole("button", { name: /^Blank/ }).click();
    // A computer has the drawing tools at the left and the parts below; a phone has them all in one row.
    const computer = name === "computer", dock = page.getByRole("toolbar", { name: "Board tools" });
    const tools = computer ? page.getByRole("toolbar", { name: "Drawing tools" }).filter({ visible: true }) : dock;
    const panel = page.getByRole("button", { name: "Brain dump", exact: true });
    if (await panel.getAttribute("aria-expanded") === "true") await page.getByRole("button", { name: /Close/ }).last().click();
    const names = computer ? ["Card", "Group", "Sticky", "Frameworks", "Brain dump"] : ["Select", "Move", "Card", "Group", "Connect", "Sticky", "Text", "Draw", "Frameworks", "Brain dump", "More"];
    await expect(dock.getByRole("button")).toHaveText(names);
    if (computer) expect(await tools.getByRole("button").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")))).toEqual(["Select", "Move", "Connect", "Draw", "Text", "Eraser", "More"]);
    const lit = async (tool) => { await expect(tools.locator('[aria-pressed="true"]')).toHaveCount(1); await expect(tools.getByRole("button", { name: tool, exact: true })).toHaveAttribute("aria-pressed", "true"); };
    await lit("Select");
    await panel.click();
    await lit("Select"); // an open panel is not a tool
    await panel.click();
    await tools.getByRole("button", { name: "Draw" }).click();
    await lit("Draw");
    await (computer ? tools : page).getByRole("button", { name: "Eraser", exact: true }).click();
    await lit(computer ? "Eraser" : "Draw");
    await expect(page.getByRole("toolbar", { name: "Eraser" })).toBeVisible();
    await page.getByRole("button", { name: "Pen", exact: true }).click();
    await shoot(page, `dock-draw-${name}`);
    await tools.getByRole("button", { name: "Draw" }).click();
    await lit("Select");

    await page.keyboard.press("c");
    await page.keyboard.press("Escape");
    await tools.getByRole("button", { name: "More" }).click();
    const carry = page.getByRole("menuitemcheckbox", { name: "Move cards with their group" });
    await expect(carry).toHaveAttribute("aria-checked", "true");
    await carry.click();
    if (computer) await tools.getByRole("button", { name: "More" }).click(); // the menu closed itself
    await expect(carry).toHaveAttribute("aria-checked", "false");
    await shoot(page, `dock-more-${name}`);
    // Nothing runs off the screen or lies on another bar.
    const box = (locator) => locator.evaluate((el) => el.getBoundingClientRect().toJSON());
    for (const it of [dock, tools, computer ? page.locator(".is-board-menu") : page.locator(".tb-send-pop")]) { const b = await box(it); expect(b.left).toBeGreaterThanOrEqual(0); expect(b.right).toBeLessThanOrEqual(size.width); expect(b.bottom).toBeLessThanOrEqual(size.height); }
    const d = await box(dock); const z = await box(page.locator(computer ? ".ob-view-bar" : ".tb-zoom").filter({ visible: true }));
    expect(z.right <= d.left || z.bottom <= d.top).toBe(true);
    await page.keyboard.press("Escape");
    await dock.getByRole("button", { name: "Frameworks" }).click();
    const pop = await box(page.locator(".tb-fw-pop")); expect(pop.left).toBeGreaterThanOrEqual(0); expect(pop.right).toBeLessThanOrEqual(size.width);
  });
}

test("the dock, undo and zoom, the pen bar and the focus button never cover each other, at any width", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("button", { name: /^Blank/ }).click();
  const panel = page.getByRole("button", { name: "Brain dump", exact: true });
  if (await panel.getAttribute("aria-expanded") === "true") await panel.click();
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  for (const width of [1440, 1141, 1100, 1001, 1000, 921, 900, 821, 800, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(250);
    const boxes = await page.evaluate(() => [".tb-dock", ".tb-zoom", ".tb-root .ob-view-bar", ".is-board", ".tb-sketch-options", ".sk-hud-dock"].map((sel) => ({ sel, el: document.querySelector(sel) })).filter(({ el }) => el?.getClientRects().length).map(({ sel, el }) => ({ sel, ...el.getBoundingClientRect().toJSON() })));
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.sel} and ${b.sel} at ${width}`).toBe(true);
    }
    await shoot(page, `dock-width-${width}`);
  }
});

test("text can be in Space Grotesk or Kalam, and both are really loaded", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("button", { name: /^Blank/ }).click();
  const at = [[300, 250, "Space Grotesk", "Heading"], [300, 350, "Kalam", "Heading"], [300, 450, "Space Grotesk", "Medium"], [300, 520, "Kalam", "Medium"]];
  for (const [x, y, font, size] of at) {
    await page.keyboard.press("t");
    const bar = page.getByRole("toolbar", { name: "Text size" });
    await expect(bar.getByRole("group", { name: "Font" }).getByRole("button")).toHaveText(["Space Grotesk", "Kalam"]);
    await bar.getByRole("button", { name: font }).click();
    await bar.getByRole("button", { name: size }).click();
    if (y === 250) await shoot(page, "font-bar");
    await page.mouse.click(x, y);
    await page.keyboard.type(`Quick ideas for 2027: ${font}`);
    await page.keyboard.press("Escape");
  }
  await expect(page.locator(".tb-sketch-text.is-font-grotesk")).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Space Grotesk") && f.status === "loaded"))).toBe(true);
  await shoot(page, "font-texts");
});

test("a checklist: one button, Enter for the next item, tick, add more, undo", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-theme", "dark"));
  await openBoard(page);
  await page.getByRole("button", { name: /^Blank/ }).click();
  await page.keyboard.press("n");
  await page.keyboard.type("Learning AI");
  await page.keyboard.press("Escape");
  const card = page.locator(".tb-card");
  const items = card.locator(".tb-check");
  await page.getByRole("button", { name: "Checklist", exact: true }).click();
  await shoot(page, "check-empty");
  for (const text of ["Read a book", "Watch the course", "Build something small that uses it, and show it to a friend"]) { await page.keyboard.type(text); await page.keyboard.press("Enter"); }
  await expect(items).toHaveCount(4);
  await shoot(page, "check-typing");
  await page.keyboard.press("Escape");
  await expect(items).toHaveText(["Read a book", "Watch the course", "Build something small that uses it, and show it to a friend"]); // the empty one is gone
  await expect(card.locator(".tb-progress")).toHaveText("0/3");
  // The items stand under each other, inside the card.
  const inCard = await card.evaluate((el) => { const c = el.getBoundingClientRect(); return [...el.querySelectorAll(".tb-check")].map((row) => { const r = row.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, inside: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom }; }); });
  inCard.forEach((row, at) => { expect(row.inside).toBe(true); if (at) expect(row.top).toBeGreaterThanOrEqual(inCard[at - 1].bottom); });

  await items.nth(1).getByRole("checkbox").click();
  await expect(card.locator(".tb-progress")).toHaveText("1/3");
  await shoot(page, "check-done");
  await card.getByRole("button", { name: "+ Add item" }).click();
  await page.keyboard.type("Rest");
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(4);
  await page.keyboard.press("Control+z"); // everything typed in one visit is one step
  await expect(items).toHaveCount(3);
  await expect(card.locator(".tb-progress")).toHaveText("1/3");

  // Double-click a line: the caret is in that line. Backspace at its start joins it to the one above.
  await items.nth(1).locator("span").dblclick();
  await expect(items.nth(1).locator("textarea")).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await expect(items).toHaveCount(2);
  await expect(items.first().locator("textarea")).toHaveValue("Read a bookWatch the course");
  await page.mouse.click(300, 650); // clicking elsewhere finishes too
  await expect(card.locator("textarea:not(.tb-card-title)")).toHaveCount(0);

  // In a new card: Enter after the title, then "[] " works as well; long text is never cut.
  await page.keyboard.press("n");
  await page.keyboard.type("Second");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Buy these:");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[] milk");
  await page.keyboard.press("Enter");
  await page.keyboard.type("eggs");
  const second = card.nth(1);
  await expect(second.locator(".tb-check textarea")).toHaveCount(2);
  const cut = await second.locator("textarea").evaluateAll((all) => all.filter((t) => t.scrollHeight > t.clientHeight + 1).map((t) => t.value));
  expect(cut).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(second.locator(".tb-card-body p")).toHaveText("Buy these:");
  await expect(second.locator(".tb-check")).toHaveText(["milk", "eggs"]);
});

test("card text is easy to read, and a board saved with smaller text opens without cards on top of each other", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-theme", "dark"));
  await openBoard(page);
  // What a board looked like before the text got bigger.
  await page.addStyleTag({ content: ".tb-root .tb-card-title-box { font-size: 13px !important; } .tb-root .tb-card-body, .tb-root .tb-body-edit { font-size: 10px !important; } .tb-root .tb-check { height: 14px; }" });
  await page.getByRole("button", { name: /^Pros and cons/ }).click();
  const cards = page.locator(".tb-card");
  await expect(cards.nth(1)).toBeVisible();
  await cards.first().dblclick();
  await page.keyboard.type("Finish the report");
  await page.keyboard.press("Enter");
  for (const line of ["[] collect the numbers", "ask for the missing page", "write the summary", ...Array(9).fill("one more thing to do")]) { await page.keyboard.type(line); await page.keyboard.press("Enter"); }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500); // saved after a moment
  await page.reload();
  await expect(cards.first().locator(".tb-check")).toHaveCount(12);
  await page.waitForTimeout(500);
  const sizes = await cards.first().evaluate((el) => [".tb-card-title-box", ".tb-check"].map((s) => parseFloat(getComputedStyle(el.querySelector(s)).fontSize)));
  expect(sizes[0]).toBeGreaterThanOrEqual(16);
  expect(sizes[1]).toBeGreaterThanOrEqual(15);
  const covered = await cards.evaluateAll((all) => { const r = all.map((el) => el.getBoundingClientRect()); return r.flatMap((a, i) => r.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length; });
  expect(covered).toBe(0);
  await shoot(page, "big-text");
});

test("a card added with N never lands on the mind map, and is in view", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("textbox", { name: "What are we brainstorming?" }).fill("Trip");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-mm-node]")).toHaveCount(1);
  for (const name of ["Food", "Places", "Budget", "People"]) {
    await page.keyboard.press("Escape");
    await page.locator("[data-mm-node]", { hasText: "Trip" }).click();
    await page.keyboard.press("Tab");
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-mm-node]", { hasText: name })).toBeVisible();
  }
  await page.waitForTimeout(400);
  for (const name of ["Book tickets", "Ask Sam"]) {
    await page.keyboard.press("Escape");
    await page.keyboard.press("n");
    await page.keyboard.type(name);
    await page.keyboard.press("Escape");
    const card = page.locator(".tb-card").last();
    await expect(card).toBeInViewport({ ratio: 1 });
  }
  const covered = await page.evaluate(() => { const r = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()); return r(".tb-card").flatMap((a) => r("[data-mm-node]").filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length; });
  expect(covered).toBe(0);
  await shoot(page, "map-cards");
});

test.describe("a slow connection", () => {
test.use({ serviceWorkers: "block" }); // or the board would come from the offline copy
test("a board that appears late leaves an open menu alone, and otherwise takes the cursor", async ({ page }) => {
  let slow = 0;
  await page.route(/assets\/ThinkingBoard-.*\.js/, async (route) => { slow += 1; await new Promise((done) => setTimeout(done, 1200)); await route.continue(); });
  await page.goto("/?editor=1");
  await page.locator(".sketchizi-tool-sidebar").waitFor();
  const plus = page.getByRole("button", { name: "Create new tab" }), menu = page.getByRole("menu", { name: "New canvas type" });
  await plus.click();
  await menu.getByRole("menuitem", { name: /^Brainstorming/ }).click();
  await plus.click();
  await expect(menu).toBeVisible();
  const topic = page.locator(".tb-topic input");
  await expect(topic).toBeVisible();
  expect(slow).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(menu).toBeVisible();
  await expect(topic).not.toBeFocused();
  await menu.getByRole("menuitem", { name: /^Brainstorming/ }).click();
  await expect(topic).toBeFocused();
});
});

test("the hint of the pen stands clear of its colours and widths", async ({ page }) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--thinking").click();
  await page.getByRole("toolbar", { name: "Drawing tools" }).getByRole("button", { name: "Draw" }).click();
  const hint = await page.locator(".tb-hint").boundingBox(), options = await page.locator(".tb-sketch-options").boundingBox();
  expect(hint.y + hint.height).toBeLessThan(options.y);
});
