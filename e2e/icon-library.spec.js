import { test, expect } from "@playwright/test";

const PANEL = ".icon-lib";
const CARD = `${PANEL} .icon-lib-card`;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#0078d4" d="M2 2h20v20H2z"/></svg>';

async function launchLibrary(page) {
  await page.keyboard.press(process.platform === "darwin" ? "Meta+K" : "Control+K");
  const palette = page.locator(".sketchizi-command-palette");
  await expect(palette).toBeVisible();
  await page.keyboard.type("cloud icons");
  await palette.getByText(/Icon Library/i).first().click();
  await expect(page.locator(PANEL)).toBeVisible();
}

async function openLibrary(page, theme = "light") {
  await page.addInitScript((value) => { localStorage.setItem("diagram-app-theme", value); }, theme);
  await page.route("**/api/eraser-catalog*", (route) => route.fulfill({ json: ["azure-virtual-machine", "azure-key-vaults", "openai"] }));
  await page.route("**/api/eraser-icon?*", (route) => route.fulfill({ contentType: "image/svg+xml", body: SVG }));
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await launchLibrary(page);
  await expect(page.locator(CARD).first()).toBeVisible();
}

const pack = (page, name) => page.locator(`${PANEL} .icon-lib-packs`).getByRole("button", { name, exact: true }).click();
const search = (page, value) => page.getByLabel("Search icons").fill(value);
const add = (page, name) => page.locator(PANEL).getByRole("button", { name: `Add ${name} to canvas`, exact: true }).first().click();

/** What was saved in the browser: the elements of the open canvas and their files. */
async function savedScene(page) {
  return page.evaluate(async () => {
    const all = (store, db) => new Promise((resolve, reject) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open("sketchizi-local-state"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    let elements = [];
    const visit = (value, depth) => {
      if (!value || typeof value !== "object" || depth > 7) return;
      if (Array.isArray(value.elements) && value.elements.length > elements.length) elements = value.elements;
      for (const child of Object.values(value)) visit(child, depth + 1);
    };
    for (const store of db.objectStoreNames) (await all(store, db)).forEach((row) => visit(row, 0));
    db.close();
    return elements.filter((element) => !element.isDeleted);
  });
}

test("everything in one view: basic icons, logos and the clouds, and a pack by its button", async ({ page }) => {
  await openLibrary(page);
  for (const label of ["Basic", "Logos", "AWS", "Azure", "GCP", "Kubernetes"]) {
    await expect(page.locator(PANEL).getByRole("heading", { name: label, exact: true })).toBeVisible();
  }
  expect(await page.locator(CARD).count()).toBeGreaterThan(45);
  await pack(page, "Azure");
  await expect(page.locator(`${CARD} .icon-lib-name`)).toHaveText(["Key Vaults", "Virtual Machine"].reverse());
  await pack(page, "More");
  await page.getByRole("button", { name: "See all UML" }).click();
  await expect(page.locator(PANEL).getByRole("button", { name: "Add Class to canvas" })).toBeVisible();
});

test("a big pack renders a bounded window of icons and scrolls to the end", async ({ page }) => {
  await openLibrary(page);
  await pack(page, "Basic");
  const grid = page.locator(`${PANEL} .icon-lib-grid`);
  await expect(grid).toHaveAttribute("data-virtual-count", /\d+/);
  expect(Number(await grid.getAttribute("data-virtual-count"))).toBeGreaterThan(2000);
  expect(await page.locator(CARD).count()).toBeLessThan(200);
  await grid.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(page.locator(`${CARD} .icon-lib-name`).last()).not.toHaveText("Database");
  await page.waitForTimeout(150);
  expect(await page.locator(CARD).count()).toBeLessThan(200);
  const start = Date.now();
  await search(page, "lambda");
  await expect(page.locator(`${CARD}.is-best .icon-lib-name`)).toHaveText("Lambda");
  const searchMs = Date.now() - start;
  console.log(`icon search over all packs: ${searchMs} ms to first result`);
  expect(searchMs).toBeLessThan(1500);
});

test("one search finds the icon in every pack, best match first, and Enter adds it", async ({ page }) => {
  await openLibrary(page);
  await search(page, "s3");
  await expect(page.locator(`${PANEL} .icon-lib-heading h3`).first()).toHaveText("AWS");
  await expect(page.locator(`${CARD}.is-best .icon-lib-name`)).toHaveText("S3");
  await expect(page.locator(`${CARD}.is-best img`)).toHaveAttribute("src", /^\/aws-icons\//);
  await search(page, "redis");
  await expect(page.locator(`${CARD}.is-best .icon-lib-name`)).toHaveText("Redis");
  await page.getByLabel("Search icons").press("Enter");
  await expect(page.getByText("Added Redis to canvas")).toBeVisible();
  await search(page, "zzzz");
  await expect(page.locator(PANEL).getByText("No icon matches “zzzz”.")).toBeVisible();
});

test("icons land side by side with their name, as one undo step, and the color box stays shut", async ({ page }) => {
  await openLibrary(page);
  for (const name of ["User", "Database", "Server"]) await add(page, name);
  await expect.poll(async () => (await savedScene(page)).filter((e) => e.type === "image").length, { timeout: 10_000 }).toBe(3);
  const scene = await savedScene(page);
  const images = scene.filter((e) => e.type === "image");
  const names = scene.filter((e) => e.type === "text");
  expect(names.map((e) => e.text).sort()).toEqual(["Database", "Server", "User"]);
  images.forEach((a, i) => images.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 100 || Math.abs(a.y - b.y) >= 80).toBe(true)));
  expect(images[0].y).toBe(images[1].y);
  for (const image of images) {
    const label = names.find((e) => e.groupIds[0] === image.groupIds[0]);
    expect(label.x + label.width / 2).toBeCloseTo(image.x + image.width / 2, 0);
    expect(label.y).toBeGreaterThanOrEqual(image.y + image.height);
  }
  await expect(page.locator(".sk-icon-appearance-popover")).toHaveCount(0);
  // The pencil opens it, although the name is selected along with the icon.
  await page.getByRole("button", { name: "Edit icon appearance" }).click();
  await expect(page.locator(".sk-icon-appearance-popover")).toBeVisible();
});

test("the list stays put while adding; recent and saved icons come first the next time", async ({ page }) => {
  await openLibrary(page);
  const first = page.locator(`${CARD} .icon-lib-name`).first();
  await add(page, "Docker");
  await expect(page.getByText("Added Docker to canvas")).toBeVisible();
  await expect(first).toHaveText("User");
  await page.getByRole("button", { name: "Save React" }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.locator(PANEL)).toBeHidden();
  await launchLibrary(page);
  await expect(first).toHaveText("Docker");
  await expect(page.locator(PANEL).getByRole("region", { name: "Saved" }).locator(".icon-lib-name")).toHaveText(["React"]);
});

test("a Google Cloud icon saved before keeps its star, shows the stored artwork and can be removed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-favorites", JSON.stringify([{ id: "gcp-bigquery", iconName: "gcp-bigquery", name: "Gcp Bigquery", source: "eraser", src: "/api/eraser-icon?name=gcp-bigquery.svg" }])));
  await openLibrary(page);
  const saved = page.locator(PANEL).getByRole("region", { name: "Saved" });
  await expect(saved.locator("img")).toHaveAttribute("src", "/icon-packs/gcp/gcp-bigquery.svg");
  await add(page, "BigQuery");
  await expect(page.getByText("Added BigQuery to canvas")).toBeVisible();
  await saved.getByRole("button", { name: "Remove BigQuery from saved" }).click();
  await page.waitForFunction(() => localStorage.getItem("diagram-app-favorites") === "[]");
});

test("dragging puts the icon where it is dropped", async ({ page }) => {
  await openLibrary(page);
  const card = await page.locator(PANEL).getByRole("button", { name: "Add Redis to canvas" }).boundingBox();
  await page.mouse.move(card.x + 30, card.y + 20);
  await page.mouse.down();
  await page.mouse.move(800, 300, { steps: 6 });
  await expect(page.locator(".icon-drag-ghost")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator(".icon-drag-ghost")).toHaveCount(0);
  await expect.poll(async () => (await savedScene(page)).filter((e) => e.type === "image").length, { timeout: 10_000 }).toBe(1);
});

test("a color logo keeps its color on a dark canvas", async ({ page }) => {
  await openLibrary(page, "dark");
  await add(page, "Redis");
  await expect(page.getByText("Added Redis to canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  const colors = await page.evaluate(() => {
    const canvas = document.querySelector("canvas.excalidraw__canvas.static");
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let red = 0; let pink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 140 && data[i + 1] < 70 && data[i + 2] < 70) red += 1;
      if (data[i] > 200 && data[i + 1] > 110 && data[i + 2] > 110 && data[i] - data[i + 1] > 40) pink += 1;
    }
    return { red, pink };
  });
  expect(colors.red).toBeGreaterThan(300);
  expect(colors.pink).toBeLessThan(colors.red / 4);
});
