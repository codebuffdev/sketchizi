import { expect, test } from "@playwright/test";

// What each card of the welcome page has to open: the tab's name and something only that page has.
const TABS = [
  ["Infinity", "Canvas 1", (page) => page.getByText("What are you drawing?")],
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
    await page.locator(".startup-canvas-files").getByRole("button", { name: card, exact: true }).click();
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

const preview = (page) => page.locator(".startup-canvas-preview");
const drop = (page, name, text) => page.evaluate(([name, text]) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(new File([text], name));
  document.querySelector(".startup-canvas-preview").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
}, [name, text]);

test("welcome page: the example follows the pointer, the arrow keys and the search", async ({ page }) => {
  await openWelcome(page);
  await expect(preview(page)).toContainText("Start a system design");
  await page.locator(".startup-canvas-option-network").hover();
  await expect(preview(page)).toContainText("Start a network");
  const search = page.locator(".startup-canvas-search input");
  await search.focus();
  await search.press("ArrowDown");
  await expect(preview(page)).toContainText("Open your tasks");
  await search.fill("sql");
  await expect(preview(page)).toContainText("Choose a file");
  await expect(page.locator(".startup-canvas-option")).toHaveCount(0);
  await search.fill("zzz");
  await expect(page.getByText(/No canvas matches/)).toBeVisible();
  await search.press("Escape");
  await expect(page.locator(".startup-canvas-option")).toHaveCount(6);
  await page.locator(".startup-canvas-option-markdown").hover();
  await preview(page).getByRole("button", { name: "Start a notebook" }).click();
  await expect(activeTab(page)).toContainText("Notebook 1");
});

test("welcome page: a dropped file opens in its studio, anything else says why not", async ({ page }) => {
  await openWelcome(page);
  await drop(page, "photo.png", "x");
  await expect(page.locator(".startup-canvas-message")).toContainText("photo.png can’t become a diagram");
  for (const [name, text, studio, own] of [
    ["shop.sql", "create table parrots (id int primary key);", "SQL Studio", "parrots"],
    ["stack.yml", "services:\n  parrots:\n    image: nginx\n", "Docker Compose Studio", "parrots"],
    ["svc.yaml", "apiVersion: v1\nkind: Service\nmetadata:\n  name: parrots\nspec:\n  ports:\n    - port: 80\n", "K8s Studio", "parrots"],
    ["ci.yml", "on: push\njobs:\n  parrots:\n    runs-on: ubuntu-latest\n    steps:\n      - run: ls\n", "GitHub Actions Studio", "parrots"],
    ["main.tf", 'resource "aws_vpc" "parrots" {}\n', "Terraform Studio", "parrots"],
  ]) {
    await drop(page, name, text);
    await expect(page.getByRole("heading", { name: studio })).toBeVisible();
    await expect.poll(() => page.locator("textarea").evaluateAll((boxes) => boxes.map((box) => box.value).join("\n"))).toContain(own);
    await page.getByRole("button", { name: /^Close/ }).last().click();
    await expect(page.getByRole("heading", { name: studio })).toHaveCount(0);
  }
});

test("welcome page: picking a file from the example's button opens it", async ({ page }) => {
  await openWelcome(page);
  await page.locator(".startup-canvas-files").getByRole("button", { name: "SQL", exact: true }).hover();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a file" }).click();
  await (await chooser).setFiles({ name: "shop.sql", mimeType: "text/plain", buffer: Buffer.from("create table parrots (id int);") });
  await expect(page.getByText(/Imported shop\.sql/)).toBeVisible();
});

test("welcome page: tabs closed before can be opened again or deleted", async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  for (let i = 0; i < 4; i += 1) {
    await page.getByRole("button", { name: "Create new tab" }).click();
    await page.getByRole("menuitem", { name: /^System Design/ }).click();
    await page.getByRole("button", { name: /^Order pipeline/ }).click();
    await page.waitForTimeout(700);
    await activeTab(page).getByRole("button", { name: /^Close/ }).click();
    await page.getByRole("button", { name: "Keep as draft" }).click();
    await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
  }
  await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).first().click();
  await expect(welcome(page)).toBeVisible();
  const recent = page.locator(".startup-canvas-recents li");
  await expect(recent).toHaveCount(3);
  const example = page.locator(".startup-canvas-preview"), place = await example.boundingBox();
  await page.getByRole("button", { name: "Show all 4" }).click();
  await expect(recent).toHaveCount(4);
  expect(await example.boundingBox()).toEqual(place); // the list opens over it instead of pushing it down
  await page.keyboard.press("Escape");
  await expect(recent).toHaveCount(3);
  await expect(welcome(page)).toBeVisible();
  await page.getByRole("button", { name: "Show all 4" }).click();
  await recent.first().hover();
  await recent.first().getByRole("button", { name: /^Delete draft/ }).click();
  await expect(recent).toHaveCount(3);
  await page.locator(".startup-canvas-recent").first().click();
  await expect(welcome(page)).toHaveCount(0);
  await expect(activeTab(page)).toContainText("System Design");
});
