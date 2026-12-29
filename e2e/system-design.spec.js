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
  await expect(card(studio, "API gateway")).toContainText("2 copies × 8k/s"); // also while traffic runs
  await advice.getByRole("button", { name: "Add 3 copies" }).click();
  await expect(card(studio, "API gateway")).toContainText("5 copies × 8k/s");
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
  await expect(studio.getByRole("complementary", { name: "Telemetry and YAML" })).toBeVisible();
  await settings.click();
  await expect(studio.getByRole("complementary", { name: "Telemetry and YAML" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toBeVisible();
  await expect(parts(studio)).toBeHidden();
});

test("the code menu changes what the cards show and gives the files", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Microservices/ }).click();
  await studio.getByRole("button", { name: "Code", exact: true }).click();
  await studio.getByRole("radio", { name: "Kubernetes" }).click();
  await expect(card(studio, "Users Service")).toContainText("Deployment · 4/4 pods");
  await studio.getByRole("button", { name: "Get the files…" }).click();
  await expect(studio.getByRole("dialog", { name: "Export Stack" })).toContainText("kind: Deployment");
});

test("on a phone the bars stay inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/?editor=1");
  await page.locator(".sketchizi-tool-sidebar").waitFor();
  await page.keyboard.press("Control+K");
  await page.locator(".sketchizi-command-palette").waitFor();
  await page.keyboard.type("system design");
  await page.getByText(/Open System Design Studio/i).first().click();
  const studio = page.getByTestId("system-design-studio");
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await studio.getByRole("button", { name: "Test traffic" }).click();
  for (const selector of [".sd-test", ".sd-advice", ".sd-parts"]) {
    const box = await studio.locator(selector).boundingBox();
    expect(box.x, selector).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(390);
  }
  await expect(studio.getByRole("button", { name: "Code", exact: true })).toBeInViewport({ ratio: 1 }); // the parts scroll, the rest stays in reach
  const tools = await page.locator(".sketchizi-tool-sidebar").boundingBox();
  const row = await studio.locator(".sd-parts").boundingBox();
  expect(row.y + row.height).toBeLessThanOrEqual(tools.y);
});

test("the machine of a part shows on its card, can be changed, and survives a reload", async ({ page }) => {
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toContainText("4 CPU, 16 GB, 200 GB disk");
  await expect(card(studio, "Client")).not.toContainText("CPU");
  await card(studio, "Order Service").locator(".sd-node-label").click({ force: true });
  await studio.getByRole("button", { name: "Settings" }).click();
  const machine = studio.getByRole("group", { name: "Machine of one copy" });
  await machine.getByLabel("CPUs").fill("8");
  await machine.getByLabel("CPUs").press("Enter");
  await machine.getByLabel("Memory (GB)").fill("32");
  await machine.getByLabel("Memory (GB)").press("Enter");
  await expect(card(studio, "Order Service")).toContainText("8 CPU, 32 GB");
  await expect(card(studio, "Order Service")).toContainText("Handles 288k/s"); // four times the CPUs; the memory changes nothing
  await expect(card(studio, "Order Service")).toContainText("12 copies × 24k/s");
  await page.keyboard.press("Control+Z");
  await page.keyboard.press("Control+Z");
  await expect(card(studio, "Order Service")).toContainText("2 CPU, 4 GB");
  await expect(card(studio, "Order Service")).toContainText("Handles 72k/s"); // size and traffic go back together
  await page.keyboard.press("Control+Shift+Z");
  await page.keyboard.press("Control+Shift+Z");
  await expect(card(studio, "Order Service")).toContainText("8 CPU, 32 GB");
  await page.waitForTimeout(1500); // saved a moment later
  await page.reload();
  await expect(page.locator(".sd-node", { hasText: "Order Service" })).toContainText("8 CPU, 32 GB");
});

test("one bar at the bottom, nothing at the top, and the slider stays put while the advice changes", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  const bar = studio.getByRole("toolbar", { name: "System design workspace" });
  expect((await bar.boundingBox()).y).toBeGreaterThan(page.viewportSize().height - 80);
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
  for (const [button, menu] of [["Starters", ".sd-starter-menu"], ["Code", ".sd-code-menu"]]) {
    await bar.getByRole("button", { name: button, exact: true }).click();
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
  await card(studio, "Orders DB").locator(".sd-node-label").click({ force: true });
  await studio.getByRole("button", { name: "Settings" }).click();
  const panel = studio.getByRole("complementary", { name: "Telemetry and YAML" });
  await expect.poll(async () => { const a = await card(studio, "Orders DB").boundingBox(); return a.x + a.width < (await panel.boundingBox()).x; }).toBe(true);

  await panel.getByLabel("Copies").fill("7");
  await card(studio, "Order Events").locator(".sd-node-label").click({ force: true }); // no Enter, straight to another part
  await expect(card(studio, "Orders DB")).toContainText("7 copies × 4k/s");
  await expect(card(studio, "Order Events")).toContainText("3 copies × 15k/s");
  await expect(panel.getByLabel("Copies")).toHaveValue("3");
  await panel.getByLabel("One copy handles").press("ArrowUp");
  await expect(panel.getByLabel("One copy handles")).toHaveValue("15100");
  await panel.getByLabel("Copies").fill("90");
  await panel.getByLabel("Copies").press("Escape");
  await expect(panel.getByLabel("Copies")).toHaveValue("3");
  await expect(card(studio, "Order Events")).toContainText("3 copies");
});

test("on a tablet the settings panel also leaves its part in view", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 900, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toBeInViewport({ ratio: 1 });
  await expect(async () => { // the canvas is still moving to fit the starter
    await card(studio, "Orders DB").locator(".sd-node-label").click({ force: true, timeout: 1000 });
    await expect(studio.getByRole("toolbar", { name: "Node options" })).toBeVisible({ timeout: 500 });
  }).toPass();
  await studio.getByRole("button", { name: "Settings" }).click();
  const panel = studio.getByRole("complementary", { name: "Telemetry and YAML" });
  await expect.poll(async () => { const a = await card(studio, "Orders DB").boundingBox(); return a.x + a.width < (await panel.boundingBox()).x; }).toBe(true);
  await panel.getByRole("button", { name: "Close inspector" }).click(); // nothing lies over it
  await expect(panel).toHaveCount(0);
  expect(errors.filter((message) => /offsetParent|getBoundingClientRect/.test(message))).toEqual([]);
});

test("the browser cannot shift the cards away from where they are clicked", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const studio = await openSystemDesign(page);
  await studio.getByRole("button", { name: /^Order pipeline/ }).click();
  await expect(card(studio, "Orders DB")).toBeInViewport({ ratio: 1 });
  const moved = await studio.locator(".sd-overlay").evaluate((layer) => { layer.scrollLeft = 80; return layer.scrollLeft; });
  expect(moved).toBe(0);
});
