import { expect, test } from "@playwright/test";

// What each card of the welcome page has to open: the tab's name and something only that page has.
const TABS = [
  ["Infinity", "Canvas 1", (page) => page.getByText("Choose a grid style")],
  ["Brainstorming", "Brainstorm 1", (page) => page.getByRole("heading", { name: "What are we brainstorming?" })],
  ["System Design", "System Design 1", (page) => page.locator(".sd-parts")],
  ["Network", "Network 1", (page) => page.locator(".nl-startscreen")],
  ["Todo", "Todo", (page) => page.locator(".tm-root main")],
  ["Notebook", "Notebook 1", (page) => page.locator(".mdt-root")],
];
const STUDIOS = [["Docker Compose", "docker", "Docker Compose Studio"], ["Kubernetes", "kubernetes", "K8s Studio"], ["SQL", "sql", "SQL Studio"], ["Terraform", "terraform", "Terraform Studio"], ["GitHub Actions", "actions", "GitHub Actions Studio"]];

const welcome = (page) => page.getByRole("heading", { name: "What would you like to create today?" });
const activeTab = (page) => page.locator(".canvas-tab-item.is-active");
/** The welcome page appears when the last tab is closed. */
async function openWelcome(page) {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).first().click();
  await expect(welcome(page)).toBeVisible();
}

for (const [card, tab, own] of TABS) {
  test(`welcome page: ${card} opens ${tab}`, async ({ page }) => {
    await openWelcome(page);
    await page.locator(".startup-canvas-option", { has: page.getByText(card, { exact: true }) }).click();
    await expect(welcome(page)).toHaveCount(0);
    await expect(own(page).first()).toBeVisible();
    await expect(activeTab(page)).toContainText(tab);
  });
}

test("welcome page: every studio card opens its studio", async ({ page }) => {
  await openWelcome(page);
  for (const [card, , studio] of STUDIOS) {
    await page.locator(".startup-canvas-file", { has: page.getByText(card, { exact: true }) }).click();
    await expect(page.getByRole("heading", { name: studio })).toBeVisible();
    await page.getByRole("button", { name: /^Close/ }).last().click();
    await expect(page.getByRole("heading", { name: studio })).toHaveCount(0);
  }
});

test("welcome page: searching and pressing Enter opens the card found, also after a reload", async ({ page }) => {
  await openWelcome(page);
  await page.waitForTimeout(800);
  await page.reload();
  await expect(welcome(page)).toBeVisible();
  const search = page.locator(".startup-canvas-chooser input").first();
  await search.fill("system design");
  await search.press("Enter");
  await expect(page.locator(".sd-parts")).toBeVisible();
  await expect(activeTab(page)).toContainText("System Design 1");
});

test("System Design tabs count for themselves, beside canvases", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  for (const name of ["System Design 1", "System Design 2"]) {
    await page.getByRole("button", { name: "Create new tab" }).click();
    await page.getByRole("menuitem", { name: /^System Design/ }).click();
    await expect(activeTab(page)).toContainText(name);
  }
});

test("links on the guide pages open the studio they name", async ({ page }) => {
  for (const [, id, studio] of STUDIOS) {
    await page.goto(`/?editor=1&studio=${id}`);
    await expect(page.getByRole("heading", { name: studio })).toBeVisible();
  }
});
