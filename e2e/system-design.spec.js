import { expect, test } from "@playwright/test";

async function openSystemDesign(page) {
  await page.goto("/?editor=1");
  await page.locator(".sketchizi-tool-sidebar").waitFor();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.getByText("System Design", { exact: true }).first().click();
  const studio = page.getByTestId("system-design-studio");
  await expect(studio.getByRole("heading", { name: "What are you designing?" })).toBeVisible();
  return studio;
}
const parts = (studio) => studio.getByRole("group", { name: "Add a part" });
const card = (studio, name) => studio.locator(".sd-node", { hasText: name });
/** Clicks a card until it is the selected one: the canvas may still be moving to fit a starter. */
async function select(studio, name) {
  await expect(card(studio, name)).toBeInViewport({ ratio: 0.99 });
  await expect(async () => {
    await card(studio, name).locator(".sd-node-label").click({ force: true, timeout: 1000 });
    await expect(studio.getByRole("toolbar", { name: "Node options" }).getByLabel("Label", { exact: true })).toHaveValue(name, { timeout: 500 });
  }).toPass();
}

test("a starter opens, breaks under more traffic, and one click repairs it", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "API gateway")).toContainText("Handles 16k/s");
  await expect(studio.getByRole("heading")).toHaveCount(0);

  await studio.getByRole("button", { name: "Test traffic" }).click();
  await studio.getByLabel("Traffic", { exact: true }).press("ArrowRight");
  const advice = studio.locator(".sd-advice");
  await expect(advice).toContainText("API gateway is full: 25k/s arrive, 16k/s fit.");
  await expect(card(studio, "API gateway")).toContainText("25k of 16k/s · full");
  await expect(card(studio, "API gateway")).toContainText("×2"); // also while traffic runs
  await advice.getByRole("button", { name: "Add 3 copies" }).click();
  await expect(card(studio, "API gateway")).toContainText("×5");
  await expect(card(studio, "API gateway")).toContainText("25k of 40k/s · ");
  await expect(advice).not.toContainText("API gateway");

  // One undo takes the repair back.
  await page.keyboard.press("Control+z");
  await expect(card(studio, "API gateway")).toContainText("25k of 16k/s · full");
  await studio.getByRole("button", { name: "Stop" }).click();
  await expect(card(studio, "API gateway")).toContainText("Handles 16k/s");
});

test("a blank board: a click adds a part, the next one is connected to it, and it survives a reload", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Blank/ }).click();
  await expect(studio.getByRole("heading")).toHaveCount(0);
  await parts(studio).getByRole("button", { name: "Add Client" }).click();
  await parts(studio).getByRole("button", { name: "Add Service" }).click();
  await expect(studio.locator(".sd-node")).toHaveCount(2);
  await expect(studio.locator(".sd-edge")).toHaveCount(1);
  const [a, b] = await Promise.all([card(studio, "Client").boundingBox(), card(studio, "Service").boundingBox()]);
  expect(b.x).toBeGreaterThan(a.x + a.width + 40);

  // Undo works right after the click, and takes the part and its line together.
  await page.keyboard.press("Control+z");
  await expect(studio.locator(".sd-node")).toHaveCount(1);
  await parts(studio).getByRole("button", { name: "Add Service" }).click();
  await expect(studio.locator(".sd-node")).toHaveCount(2);

  await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("sketchizi-local-state");
    open.onsuccess = () => {
      const db = open.result;
      Promise.all([...db.objectStoreNames].map((name) => new Promise((done) => {
        const all = db.transaction(name).objectStore(name).getAll();
        all.onsuccess = () => done(JSON.stringify(all.result));
      }))).then((all) => { db.close(); resolve(all.join("").split('"role":"node"').length > 2); });
    };
  })), { timeout: 15000 }).toBe(true);
  await page.reload();
  await expect(page.getByTestId("system-design-studio").locator(".sd-node")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "What are you designing?" })).toHaveCount(0);
});

test("a selected part shows its own bar and no stroke colors; a drawing tool takes the place of the parts", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await parts(studio).getByRole("button", { name: "Add Database" }).click();
  await expect(studio.getByRole("toolbar", { name: "Node options" })).toBeVisible();
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toHaveCount(0);
  await expect(parts(studio)).toBeVisible();
  const settings = studio.getByRole("button", { name: "Settings" });
  await settings.click();
  await expect(studio.getByRole("complementary", { name: "Settings" })).toBeVisible();
  await expect(studio.getByRole("tab", { name: "Code" })).toHaveCount(0); // the Code button of the dock shows it
  await settings.click();
  await expect(studio.getByRole("complementary", { name: "Settings" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toBeVisible();
  await expect(parts(studio)).toBeHidden();
});

test("Code gives the files of the whole design at once", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Microservices/ }).click();
  await studio.getByRole("button", { name: "More parts" }).click();
  await studio.getByRole("menuitem", { name: /^Code/ }).click();
  const files = studio.getByRole("dialog", { name: "Code for the whole design" });
  await expect(files).toContainText("kind: Deployment");
  await expect(page.locator(".sk-map-popover, .sk-hud-dock").filter({ visible: true })).toHaveCount(0); // nothing lies on it
  await files.getByRole("tab", { name: "Docker Compose" }).click();
  await expect(files).toContainText("services:");
  const bars = await files.locator("pre").evaluate((el) => { const look = getComputedStyle(el); return [look.scrollbarWidth, look.scrollbarColor]; });
  expect(bars[0]).toBe("thin");
  expect(bars[1]).not.toBe("auto"); // the browser's own bars are white, also in the dark
  await page.keyboard.press("Escape");
  await expect(files).toHaveCount(0);
});

test("the settings panel closes with the selection and stays closed", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toBeInViewport({ ratio: 0.99 });
  const bar = studio.getByRole("toolbar", { name: "Node options" });
  const panel = studio.getByRole("complementary", { name: "Settings" });
  await select(studio, "Order Service");
  await studio.getByRole("button", { name: "Settings" }).click();
  await select(studio, "Order Events"); // straight to another part: still open
  await expect(panel).toContainText("Order Events");
  await panel.getByLabel("Copies").fill("9");
  await panel.getByLabel("Copies").press("Enter");
  await page.keyboard.press("Control+z");
  await expect(panel.getByLabel("Copies")).toHaveValue("3");

  await panel.getByLabel("Copies").fill("5");
  await page.mouse.click(300, 600); // the empty canvas
  await expect(bar).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await expect(card(studio, "Order Events")).toContainText("×5"); // what was typed is kept
  await select(studio, "Order Service");
  await expect(panel).toHaveCount(0);
});

test("on a phone the bars stay inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/?editor=1");
  await page.locator(".sketchizi-tool-sidebar").waitFor();
  await page.keyboard.press("Control+K");
  await page.locator(".sketchizi-command-palette").waitFor();
  await page.keyboard.type("system design");
  await page.getByRole("option", { name: /Open System Design Studio/ }).first().click();
  const studio = page.getByTestId("system-design-studio");
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await studio.getByRole("button", { name: "Test traffic" }).click();
  for (const selector of [".sd-test", ".sd-advice", ".sd-parts"]) {
    const box = await studio.locator(selector).boundingBox();
    expect(box.x, selector).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(390);
  }
  await expect(studio.getByRole("button", { name: "Code", exact: true })).toBeInViewport({ ratio: 0.99 }); // the parts scroll, the rest stays in reach
  const tools = await page.locator(".sketchizi-tool-sidebar").boundingBox();
  const row = await studio.locator(".sd-parts").boundingBox();
  expect(row.y + row.height).toBeLessThanOrEqual(tools.y);
});

test("the machine of a part shows on its card, can be changed, and survives a reload", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toContainText("4 CPU · 16 GB · 200 GB disk");
  await expect(card(studio, "Client")).not.toContainText("CPU");
  await card(studio, "Order Service").locator(".sd-node-label").click({ force: true });
  await studio.getByRole("button", { name: "Settings" }).click();
  const machine = studio.getByRole("group", { name: "Machine of one copy" });
  // No ring around what has the focus in this panel.
  await machine.getByLabel("CPUs").focus();
  const ring = (el) => { const style = getComputedStyle(el); return [style.outlineStyle, style.boxShadow]; };
  expect(await machine.getByLabel("CPUs").evaluate(ring)).toEqual(["none", "none"]);
  expect(await machine.locator(".sd-number").first().evaluate(ring)).toEqual(["none", "none"]);
  await machine.getByLabel("CPUs").fill("8");
  await machine.getByLabel("CPUs").press("Enter");
  await machine.getByLabel("Memory (GB)").fill("32");
  await machine.getByLabel("Memory (GB)").press("Enter");
  await expect(card(studio, "Order Service")).toContainText("8 CPU · 32 GB");
  await expect(card(studio, "Order Service")).toContainText("Handles 288k/s"); // four times the CPUs; the memory changes nothing
  await expect(card(studio, "Order Service")).toContainText("×12");
  await page.keyboard.press("Control+Z");
  await page.keyboard.press("Control+Z");
  await expect(card(studio, "Order Service")).toContainText("2 CPU · 4 GB");
  await expect(card(studio, "Order Service")).toContainText("Handles 72k/s"); // size and traffic go back together
  await page.keyboard.press("Control+Shift+Z");
  await page.keyboard.press("Control+Shift+Z");
  await expect(card(studio, "Order Service")).toContainText("8 CPU · 32 GB");
  await page.waitForTimeout(1500); // saved a moment later
  await page.reload();
  await expect(page.locator(".sd-node", { hasText: "Order Service" })).toContainText("8 CPU · 32 GB");
});

test("one bar at the bottom, nothing at the top, and the slider stays put while the advice changes", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  const bar = studio.getByRole("toolbar", { name: "System design workspace" });
  const dock = await bar.boundingBox(), view = await page.locator(".ob-view-bar").filter({ visible: true }).boundingBox();
  expect(dock.y + dock.height).toBeLessThanOrEqual(view.y); // too narrow to stand beside the view bar: right above it
  expect(dock.y).toBeGreaterThan(page.viewportSize().height - 150);
  await expect(studio.locator(".sd-test")).toHaveCount(0);
  await bar.getByRole("button", { name: "Test traffic" }).click();
  const slider = studio.getByLabel("Traffic", { exact: true });
  const before = await slider.boundingBox();
  await slider.press("ArrowRight");
  await expect(studio.locator(".sd-advice")).toContainText("API gateway is full");
  expect((await slider.boundingBox()).x).toBe(before.x);
  await slider.press("Home");
  await expect(studio.locator(".sd-advice")).toContainText("Everything keeps up");
  expect((await slider.boundingBox()).x).toBe(before.x);
  // Its menus open upwards, inside the window.
  for (const [items, menu] of [[[], ".sd-parts-menu"], [[/^Starters/], ".sd-starter-menu"]]) {
    await bar.getByRole("button", { name: "More parts" }).click();
    for (const name of items) await bar.getByRole("menuitem", { name }).click();
    const box = await studio.locator(menu).boundingBox();
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThan((await bar.boundingBox()).y);
    // and nothing lies on top of them
    expect(await studio.locator(menu).evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.right - 12, r.bottom - 20)); }), menu).toBe(true);
    await page.keyboard.press("Escape");
    await expect(studio.locator(menu)).toHaveCount(0);
  }
});

test("the settings panel leaves its part in view, and a number typed in it goes to that part", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await select(studio, "Orders DB");
  await studio.getByRole("button", { name: "Settings" }).click();
  const panel = studio.getByRole("complementary", { name: "Settings" });
  await expect.poll(async () => { const a = await card(studio, "Orders DB").boundingBox(); return a.x + a.width < (await panel.boundingBox()).x; }).toBe(true);

  await panel.getByLabel("Copies").fill("7");
  await card(studio, "Order Events").locator(".sd-node-label").click({ force: true }); // no Enter, straight to another part
  await expect(card(studio, "Orders DB")).toContainText("×7");
  await expect(card(studio, "Order Events")).toContainText("×3");
  await expect(panel.getByLabel("Copies")).toHaveValue("3");
  await panel.getByLabel("One copy handles").press("ArrowUp");
  await expect(panel.getByLabel("One copy handles")).toHaveValue("15100");
  await panel.getByLabel("Copies").fill("90");
  await panel.getByLabel("Copies").press("Escape");
  await expect(panel.getByLabel("Copies")).toHaveValue("3");
  await expect(card(studio, "Order Events")).toContainText("×3");
});

test("on a tablet the settings panel also leaves its part in view", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 900, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await select(studio, "Orders DB");
  await studio.getByRole("button", { name: "Settings" }).click();
  const panel = studio.getByRole("complementary", { name: "Settings" });
  await expect.poll(async () => { const a = await card(studio, "Orders DB").boundingBox(); return a.x + a.width < (await panel.boundingBox()).x; }).toBe(true);
  await panel.getByRole("button", { name: "Close inspector" }).click(); // nothing lies over it
  await expect(panel).toHaveCount(0);
  expect(errors.filter((message) => /offsetParent|getBoundingClientRect/.test(message))).toEqual([]);
});

test("the browser cannot shift the cards away from where they are clicked", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toBeInViewport({ ratio: 0.99 });
  const moved = await studio.locator(".sd-overlay").evaluate((layer) => { layer.scrollLeft = 80; return layer.scrollLeft; });
  expect(moved).toBe(0);
});

test("nothing on a card is cut off, idle or with traffic running", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Read-heavy/ }).click();
  const cut = () => studio.locator(".sd-node").evaluateAll((cards) => cards.flatMap((el) => [...el.querySelectorAll(".sd-node-label, .sd-node-sub, .sd-node-sub > *, .sd-node-facts")]
    .filter((line) => line.scrollWidth > line.clientWidth).map((line) => line.textContent)));
  await expect(card(studio, "Cache")).toContainText("80% hit");
  expect(await cut()).toEqual([]);
  await studio.getByRole("button", { name: "Test traffic" }).click();
  await expect(card(studio, "Load balancer")).toContainText(" of 40k/s · ");
  expect(await cut()).toEqual([]);
  // Where the traffic goes: the CDN keeps most of it, and the lines say how much is left.
  await studio.getByRole("slider", { name: "Traffic" }).fill("6");
  await expect(card(studio, "CDN")).toContainText("Answers 85k · misses 15k");
  await expect(card(studio, "Load balancer")).toContainText("15k of 40k/s");
  await expect(studio.locator(".sd-edge-name")).toHaveText(["100k/s", "15k/s", "15k/s", "15k/s", "3k/s"]);
  expect(await cut()).toEqual([]);
});

test("cards with many copies are not cut off at full traffic", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await studio.getByRole("button", { name: "Test traffic" }).click();
  await studio.getByRole("slider", { name: "Traffic" }).fill("6");
  await expect(card(studio, "API gateway")).toContainText("100k of 16k/s · full");
  // The time is left out as a whole where it has no room, whatever the font: here a much wider one.
  await page.addStyleTag({ content: ".sd-node-sub.has-time { letter-spacing: 1.2px; }" });
  expect(await studio.locator(".sd-node-sub, .sd-node-sub > *").evaluateAll((lines) => lines.filter((line) => line.scrollWidth > line.clientWidth).map((line) => line.textContent))).toEqual([]);
});
