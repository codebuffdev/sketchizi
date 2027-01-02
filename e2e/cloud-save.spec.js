import { expect, test } from "@playwright/test";

const LONG = "Design Masterclass: Components, Communication, Architecture";
const panel = (page) => page.getByRole("dialog", { name: "Save to cloud" });
const name = (page) => panel(page).getByRole("textbox", { name: "Name" });
const chip = (page) => panel(page).locator(".cs-chip");
const save = (page) => panel(page).locator(".cs-foot button");

/** A made-up cloud: nothing here reaches a server. */
async function open(page, { count = 4, limits = { admin: true }, theme = "dark", prepare } = {}) {
  const cloud = { projects: ["CG - System Design", "Backend engineering", "LLD notes", "Personal", "Interview prep", "Databases", "Networks", "Kafka", "Redis", "Payments"].slice(0, count).map((label, index) => ({ id: `p${index}`, name: label })), saved: [], refuse: "", down: false };
  await page.addInitScript((value) => localStorage.setItem("diagram-app-theme", value), theme);
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api/workspace", "");
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    const body = () => { try { return request.postDataJSON(); } catch { return {}; } };
    if (path === "/api/auth/me") return json({ authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json({ csrfToken: "t", token: "t" });
    if (path === "/limits") return json(limits);
    if (path === "/projects" && request.method() === "POST") { const made = { id: `n${cloud.projects.length}`, name: body().name }; cloud.projects.push(made); return json({ project: made }); }
    if (path === "/projects") return cloud.down ? json({ error: "The cloud is not answering." }, 400) : json({ projects: cloud.projects });
    if (path === "/diagrams" || /^\/projects\/[^/]+\/diagrams$/.test(path) && request.method() === "POST") {
      if (cloud.refuse) return json({ error: cloud.refuse, code: "refused" }, 400);
      cloud.saved.push(`${path} ${body()?.projectId || ""}`);
      return json({ diagram: { id: `d${cloud.saved.length}`, name: body()?.name || "saved", revision: 1 } });
    }
    return json({});
  });
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await expect(async () => { // a canvas that is still starting does not draw yet
    await page.keyboard.press("r"); await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(760, 460, { steps: 6 }); await page.mouse.up();
    await expect(page.getByRole("toolbar", { name: "rectangle options" })).toBeVisible({ timeout: 1000 });
    await expect(page.getByText(/^\d+\.\d\d cm$/).first()).toBeAttached({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await prepare?.(cloud, page);
  await ask(page);
  return cloud;
}
async function ask(page) {
  await page.keyboard.press("Control+s");
  await page.getByRole("dialog", { name: /^Save / }).getByRole("button", { name: "Cloud" }).click();
  await expect(panel(page)).toBeVisible();
}

test("a long name is shown whole, Enter saves, and the project is remembered", async ({ page }) => {
  const cloud = await open(page);
  await expect(name(page)).toBeFocused();
  await expect(chip(page)).toContainText("CG - System Design");
  const low = (await panel(page).boundingBox()).height;
  await name(page).fill(LONG);
  const field = await name(page).evaluate((node) => ({ clipped: node.scrollHeight - node.clientHeight, outline: getComputedStyle(node).outlineStyle }));
  expect(field.clipped).toBeLessThanOrEqual(1);
  expect(field.outline).toBe("none");
  const high = (await panel(page).boundingBox()).height;
  expect(high).toBeGreaterThan(low);
  expect(high).toBeLessThan(230);
  await expect(panel(page).locator(".cs-foot > span")).toHaveText(/^\d+(\.\d+)? (B|KB)$/);

  await chip(page).click();
  await expect(panel(page).getByRole("menuitemradio", { checked: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(chip(page)).toContainText("Backend engineering");
  await expect(chip(page)).toBeFocused();
  await name(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => cloud.saved.length).toBe(1);
  expect(cloud.saved[0]).toContain("p1");

  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--infinity").click();
  await page.waitForTimeout(600);
  await ask(page);
  await expect(chip(page)).toContainText("Backend engineering");
});

test("Escape closes the list first, then the panel; so does a press outside", async ({ page }) => {
  await open(page);
  const menu = panel(page).getByRole("menu");
  await chip(page).click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  await chip(page).click();
  await page.mouse.click(20, 400);
  await expect(menu).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
});

test("a new project is typed in the list, and chosen", async ({ page }) => {
  const cloud = await open(page);
  await chip(page).click();
  await panel(page).getByRole("menuitem", { name: "New project" }).click();
  await page.keyboard.type("Interview prep");
  await page.keyboard.press("Enter");
  await expect(chip(page)).toContainText("Interview prep");
  expect(cloud.saved).toHaveLength(0); // Enter made the project, it did not save
  await save(page).click();
  await expect.poll(() => cloud.saved.length).toBe(1);
  expect(cloud.saved[0]).toContain("n4");
});

test("ten projects can be searched and the list stays in the window; with none, the first is typed right away", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 560 });
  const cloud = await open(page, { count: 10 });
  await chip(page).click();
  const box = await panel(page).locator(".cs-menu").boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(560);
  await page.keyboard.type("kaf");
  await expect(panel(page).getByRole("menuitemradio")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(chip(page)).toContainText("Kafka");
  await page.keyboard.press("Escape");
  cloud.projects = [];
  await ask(page);
  await expect(chip(page)).toContainText("New project");
  await expect(save(page)).toBeDisabled();
  await chip(page).click();
  await expect(panel(page).getByRole("textbox", { name: "New project name" })).toBeFocused();
});

test("a refused save and a cloud that does not answer keep the name, and can be tried again", async ({ page }) => {
  const cloud = await open(page, { prepare: (made) => { made.down = true; } });
  await name(page).fill(LONG);
  await expect(panel(page).getByRole("alert")).toBeVisible({ timeout: 20_000 });
  cloud.down = false;
  cloud.refuse = "The cloud is full.";
  await save(page).click();
  await expect(chip(page)).toContainText("CG - System Design");
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("full");
  await expect(save(page)).toHaveText("Try again");
  await expect(name(page)).toHaveValue(LONG);
  cloud.refuse = "";
  await save(page).click();
  await expect(panel(page)).toHaveCount(0);
});

test("the limit is only said when the drawing is over it", async ({ page }) => {
  await open(page, { limits: { maxDocumentBytes: 500 } });
  await expect(panel(page).getByRole("status")).toContainText("500 B fit");
});

test("on a phone it is a sheet at the bottom, with its list above", async ({ page }) => {
  await open(page, { prepare: async () => { await page.setViewportSize({ width: 390, height: 780 }); await page.waitForTimeout(800); } });
  const sheet = await panel(page).boundingBox();
  expect(Math.round(sheet.width)).toBe(390);
  expect(Math.round(sheet.y + sheet.height)).toBe(780);
  await chip(page).click();
  const list = await panel(page).locator(".cs-menu").boundingBox();
  expect(list.y).toBeGreaterThan(0);
  expect(list.y + list.height).toBeLessThanOrEqual(780);
});
