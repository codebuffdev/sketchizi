import { test, expect } from "@playwright/test";
import { newOnPhone } from "./phone-steps.js";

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
  if (page.viewportSize().width < 768) await newOnPhone(page, "infinity");
  else await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await launchLibrary(page);
  await expect(page.locator(CARD).first()).toBeVisible();
}

const pack = (page, name) => page.locator(`${PANEL} .icon-lib-packs`).getByRole("button", { name, exact: true }).click();
const search = (page, value) => page.getByLabel("Search icons").fill(value);
const add = (page, name) => page.locator(PANEL).getByRole("button", { name: `Add ${name} to canvas`, exact: true }).first().click();

/** The picture shown is this stored file, wherever it was loaded from. */
const expectDrawing = (img, path) => expect.poll(() => img.evaluate(async (node, file) => (node.src ? (await (await fetch(node.src)).text()) === (await (await fetch(file)).text()) : false), path), { timeout: 8000 }).toBe(true);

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

test("the shapes of the Basic pack are one choice away and can be put on the canvas", async ({ page }) => {
  await openLibrary(page, "dark");
  await pack(page, "Basic");
  await page.getByRole("combobox", { name: "Category" }).selectOption("Shapes");
  await expect(page.locator(`${CARD} .icon-lib-name`).first()).toHaveText("Rectangle");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shapes-panel.png` });
  await search(page, "star filled");
  await expect(page.locator(`${CARD}.is-best .icon-lib-name`)).toHaveText("Star Filled");
  await add(page, "Star Filled");
  await expect.poll(async () => (await savedScene(page)).filter((element) => element.type === "image").length, { timeout: 8000 }).toBe(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shapes-canvas.png` });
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
  await expectDrawing(page.locator(`${CARD}.is-best img`), "/aws-icons/Arch_Storage/32/Arch_Amazon-Simple-Storage-Service_32.svg");
  await search(page, "redis");
  await expect(page.locator(`${CARD}.is-best .icon-lib-name`)).toHaveText("Redis");
  await page.getByLabel("Search icons").press("Enter");
  await expect(page.getByText("Added Redis to canvas")).toBeVisible();
  await search(page, "zzzz");
  await expect(page.locator(PANEL).getByText("No icon matches “zzzz”.")).toBeVisible();
});

test("icons land side by side with their name, as one undo step", async ({ page }) => {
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
});

test("a switch puts icons down without their name, close together, and is remembered; an icon alone still takes a color", async ({ page }) => {
  await openLibrary(page);
  const names = page.getByRole("switch", { name: "Label under the icon" });
  await expect(names).toBeChecked();
  await add(page, "User");
  await names.click();
  await expect(names).not.toBeChecked();
  for (const name of ["Database", "Server"]) await add(page, name);
  const kinds = async () => (await savedScene(page)).map((e) => e.type).sort().join();
  await expect.poll(kinds, { timeout: 10_000 }).toBe("image,image,image,text");
  const [, database, server] = (await savedScene(page)).filter((e) => e.type === "image");
  expect(server.y).toBe(database.y);
  expect(server.x - database.x).toBeLessThan(100);
  await page.reload();
  await openLibrary(page);
  await expect(names).not.toBeChecked();
  await add(page, "Cloud");
  await expect.poll(kinds, { timeout: 10_000 }).toBe("image,image,image,image,text");
  await page.locator(PANEL).getByRole("button", { name: "Close icon library" }).click();
  const bar = page.getByRole("toolbar", { name: "Icon options" });
  await bar.getByRole("button", { name: "Icon color" }).click();
  await bar.getByRole("button", { name: "Red icon" }).click();
  await expect.poll(async () => (await savedScene(page)).filter((e) => e.customData?.iconStyle?.primaryColor === "#e05252").length, { timeout: 10_000 }).toBe(1);
  await page.keyboard.press("/");
  await names.click();
  await add(page, "Lock");
  await expect.poll(async () => (await savedScene(page)).filter((e) => e.type === "text").map((e) => e.text), { timeout: 10_000 }).toEqual(["User", "Lock"]);
});

const closeLibrary = async (page) => { await page.locator(PANEL).getByRole("button", { name: "Close icon library" }).click(); await expect(page.locator(PANEL)).toBeHidden(); };
/** By name: the color an icon was given ("" for its own), its line width, and the color of its name. */
const looks = async (page) => {
  const scene = await savedScene(page);
  return Object.fromEntries(scene.filter((e) => e.type === "image").map((e) => {
    const name = scene.find((n) => n.type === "text" && n.groupIds[0] === e.groupIds[0]);
    return [name.text, `${e.customData.iconStyle.primaryColor || ""} ${e.customData.iconStyle.strokeWidth || ""} ${name.strokeColor}`];
  }));
};

test("an icon is colored from the same bar as shapes, with one click, and its name keeps its color", async ({ page }) => {
  await openLibrary(page);
  await add(page, "User");
  await closeLibrary(page);
  const bar = page.getByRole("toolbar", { name: "Icon options" });
  // Selected, it shows only its color: the full bar waits for a click on that.
  await expect(bar.getByRole("button")).toHaveCount(1);
  const dot = await bar.boundingBox();
  expect(dot.width).toBeLessThanOrEqual(36);
  expect(dot.height).toBe(dot.width);
  await bar.getByRole("button", { name: "Icon color" }).click();
  await expect(bar.getByRole("button", { name: "Black icon" })).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Red icon" }).click();
  await expect(bar.getByRole("button", { name: "Red icon" })).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Width: 1.5" }).click();
  await bar.getByRole("button", { name: "Width 3", exact: true }).click();
  await bar.getByRole("button", { name: "Icon color", exact: true }).click();
  await expect.poll(async () => (await looks(page)).User, { timeout: 10_000 }).toBe("#e05252 3 #1e1e1e");
  // Dragging in the color picker asks faster than an icon can be drawn: the last color must win.
  await bar.getByLabel("Custom icon color").evaluate((input) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (let i = 10; i < 40; i += 1) { set.call(input, `#1234${i}`); input.dispatchEvent(new Event("input", { bubbles: true })); }
  });
  await expect.poll(async () => (await looks(page)).User, { timeout: 10_000 }).toBe("#123439 3 #1e1e1e");
  // The next time it is selected there is only the dot again.
  await page.mouse.click(300, 600);
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toHaveCount(0);
  await page.keyboard.press("Control+a");
  await expect(bar.getByRole("button")).toHaveCount(1);
});

test("several color logos show no colors, only Align and a way to the other options", async ({ page }) => {
  await openLibrary(page);
  for (const name of ["Docker", "Python"]) await add(page, name);
  await closeLibrary(page);
  await page.mouse.click(300, 600);
  await page.keyboard.press("Control+a");
  const bar = page.getByRole("toolbar", { name: "2 selected options" });
  await expect(bar.getByRole("button")).toHaveCount(2);
  await expect(bar.getByRole("button", { name: "Align & Arrange" })).toBeVisible();
  await bar.getByRole("button", { name: "More options" }).click();
  await expect(bar.getByRole("button", { name: "Layer order" })).toBeVisible();
  await expect(bar.locator(".sk-opt-swatch")).toHaveCount(0);
});

test("one click colors several icons and the shape beside them; color logos keep theirs; one undo takes it back", async ({ page }) => {
  await openLibrary(page);
  for (const name of ["User", "Database", "Docker"]) await add(page, name);
  await closeLibrary(page);
  await expect.poll(async () => Object.keys(await looks(page)).length, { timeout: 10_000 }).toBe(3);
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toHaveCount(0); // a color logo alone has nothing to color
  await page.mouse.click(300, 600); // the keyboard back to the canvas
  await page.keyboard.press("Control+a");
  const three = page.getByRole("toolbar", { name: "3 selected options" });
  await expect(three.getByRole("button", { name: "Align & Arrange" })).toBeVisible();
  await three.getByRole("button", { name: "Icon color" }).click();
  await three.getByRole("button", { name: "Green icon" }).click();
  await expect.poll(() => looks(page), { timeout: 10_000 }).toEqual({ User: "#3a9663  #1e1e1e", Database: "#3a9663  #1e1e1e", Docker: "  #1e1e1e" });

  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await page.mouse.move(260, 560); await page.mouse.down(); await page.mouse.move(380, 640, { steps: 4 }); await page.mouse.up();
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: "Line and fill color" }).click();
  await page.getByRole("button", { name: "Blue stroke" }).click();
  const all = async () => [...Object.values(await looks(page)), (await savedScene(page)).find((e) => e.type === "rectangle")?.strokeColor];
  await expect.poll(all, { timeout: 10_000 }).toEqual(["#2b79c2  #1e1e1e", "#2b79c2  #1e1e1e", "  #1e1e1e", "#2b79c2"]);
  await page.keyboard.press("Control+z");
  await expect.poll(all, { timeout: 10_000 }).toEqual(["#3a9663  #1e1e1e", "#3a9663  #1e1e1e", "  #1e1e1e", "#1e1e1e"]);
});

test("on a phone the icon's color panel is not covered by other buttons", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await openLibrary(page);
  await add(page, "User");
  await closeLibrary(page);
  const bar = page.getByRole("toolbar", { name: "Icon options" });
  const message = await page.getByText("Added User to canvas").boundingBox();
  expect(message.y + message.height).toBeLessThan((await bar.boundingBox()).y);
  await bar.getByRole("button", { name: "Black icon" }).click(); // the leftmost: undo used to lie on top of it
  await bar.getByRole("button", { name: "Orange icon" }).click();
  await expect.poll(async () => (await looks(page)).User, { timeout: 10_000 }).toBe("#d9820b  #1e1e1e");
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
  await expectDrawing(saved.locator("img"), "/icon-packs/gcp/gcp-bigquery.svg");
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

const allDrawn = (page) => page.waitForFunction((panel) => {
  const box = document.querySelector(`${panel} .icon-lib-scroll`)?.getBoundingClientRect();
  const seen = [...document.querySelectorAll(`${panel} .icon-lib-card img`)].filter((img) => { if (img.getAttribute("src")?.startsWith("/api/")) return false; const r = img.getBoundingClientRect(); return box && r.bottom > box.top && r.top < box.bottom; });
  return seen.length > 14 && seen.every((img) => img.complete && img.naturalWidth > 0);
}, PANEL);

test("stored icons come in a few packed files, not one request each", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => { const path = new URL(request.url()).pathname; if (/icon-art-.*\.json$|^\/(icon-packs|aws-icons|kubernetes-icons)\//.test(path)) asked.push(path); });
  await openLibrary(page);
  await allDrawn(page);
  for (const name of ["Logos", "AWS", "GCP", "K8s"]) { await pack(page, name); await page.waitForTimeout(50); await allDrawn(page); }
  await add(page, "Pod");
  await expect(page.getByText("Added Pod to canvas")).toBeVisible();
  expect(asked.filter((path) => !path.endsWith(".json"))).toEqual([]);
  expect(asked.length).toBeGreaterThan(0);
});

test("when the packed files cannot be loaded, every icon still shows from its own file", async ({ page, context }) => {
  await context.route(/icon-art-.*\.json$/, (route) => route.abort());
  await openLibrary(page);
  await allDrawn(page);
  await pack(page, "AWS");
  await page.waitForTimeout(50);
  await allDrawn(page);
  await add(page, "Lambda");
  await expect(page.getByText("Added Lambda to canvas")).toBeVisible();
});
