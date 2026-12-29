import { test, expect } from "@playwright/test";

const IGNORED_ERRORS = [/Failed to load resource/i, /\/api\//i, /favicon/i, /ResizeObserver loop/i, /unload is not allowed/i];

async function openCanvas(page) {
  await page.goto("/");
  // First visit shows a "Start with" chooser; pick the infinite canvas.
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
}

test("loads without crashing and shows the canvas and header", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !IGNORED_ERRORS.some((re) => re.test(msg.text()))) pageErrors.push(msg.text());
  });

  await openCanvas(page);

  await expect(page.locator(".desktop-app-header, header").first()).toBeVisible();
  await expect(page.locator("main.canvas")).toBeVisible();
  // Canvas is the hero: no studio or formatting surface is open on first load.
  await expect(page.locator(".sketchizi-tool-options-dock.is-open")).toHaveCount(0);
  await expect(page.locator(".sketchizi-more-tools-menu")).toHaveCount(0);
  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
});

test("the studios are in the menu and the icon library is in the tools", async ({ page }) => {
  await openCanvas(page);
  await page.getByRole("button", { name: "Open application menu" }).click();
  for (const studio of ["sql", "docker-compose", "kubernetes", "terraform", "actions"]) await expect(page.locator(`[data-studio="${studio}"]`)).toBeVisible();
  for (const name of ["To-do list", "Developer Mode", "Keyboard shortcuts", "Guides"]) await expect(page.locator(".ska-more").getByRole("button", { name })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open icon library" }).click();
  await expect(page.getByRole("button", { name: "Close icon library" }).first()).toBeVisible();
});

test("Ctrl+K finds Kubernetes Studio, Docker Compose Studio and the icon library", async ({ page }) => {
  await openCanvas(page);
  const combo = process.platform === "darwin" ? "Meta+K" : "Control+K";
  for (const [query, label] of [["kubernetes", /Kubernetes Studio/i], ["docker", /Docker Compose Studio/i], ["cloud icons", /Icon Library/i]]) {
    await page.keyboard.press(combo);
    const palette = page.locator(".sketchizi-command-palette");
    await expect(palette).toBeVisible();
    await page.keyboard.type(query);
    await expect(palette.getByText(label).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
  }
});
test("the search lists what was used and opens a closed file", async ({ page }) => {
  await openCanvas(page);
  await page.keyboard.press("r");
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 5 }); await page.mouse.up();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option", { hasText: "Infinity" }).click();
  await page.locator(".canvas-tab-item", { hasText: "Canvas 1" }).click();
  await page.locator(".canvas-tab-item.is-active .canvas-tab-close").click();
  await page.locator(".canvas-tab-close-choice[title^='Reopen it from Recently closed']").click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
  await page.keyboard.press("Control+K");
  const palette = page.locator(".sketchizi-command-palette");
  await expect(palette.getByRole("group", { name: "Used often" }).getByRole("option")).toHaveCount(6);
  await page.keyboard.type("zzzz");
  await expect(palette.getByRole("status")).toContainText("Nothing matches");
  await page.getByRole("searchbox", { name: "Search commands" }).fill("");
  await palette.getByRole("group", { name: "Recent files" }).getByRole("option", { name: /Canvas 1/ }).click();
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("Canvas 1");
});

test("document dropdown opens Export Studio with a live System Design preview while hamburger stays clean", async ({ page }) => {
  await openCanvas(page);

  const shortcut = process.platform === "darwin" ? "Meta+K" : "Control+K";
  await page.keyboard.press(shortcut);
  const palette = page.locator(".sketchizi-command-palette");
  await expect(palette).toBeVisible();
  await page.keyboard.type("system design");
  await palette.getByRole("option", { name: /Open System Design Studio/ }).click();

  const studio = page.getByTestId("system-design-studio");
  await expect(studio).toBeVisible();
  const toolbar = page.getByRole("toolbar", { name: "System design workspace" });
  await studio.getByRole("button", { name: /^Read-heavy site/ }).click();
  await expect(toolbar.getByRole("button", { name: "Starters" })).toBeVisible();

  await expect(studio.locator("[data-node-id]").first()).toBeVisible();
  await page.getByRole("button", { name: "Canvas options" }).click();
  const canvasOptions = page.getByRole("dialog", { name: "Canvas options" });
  await expect(canvasOptions.getByText("Recovery backup")).toBeVisible();
  await expect(canvasOptions.getByText("Export studio...")).toBeVisible();
  await canvasOptions.getByRole("button", { name: "Export studio" }).click();

  const exportStudio = page.getByRole("dialog", { name: /^Export / });
  await expect(exportStudio).toBeVisible();
  await expect(exportStudio.locator(".sketchizi-system-export-preview canvas")).toBeVisible();
  await expect(exportStudio.getByText(/^The picture will be \d+ × \d+ pixels$/)).toBeVisible();
  await expect(exportStudio.getByRole("button", { name: "Download PNG" })).toBeVisible();
  await exportStudio.getByRole("button", { name: "SVG", exact: true }).click();
  await expect(exportStudio.getByRole("button", { name: "Download SVG" })).toBeVisible();
  await exportStudio.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(exportStudio.locator("pre")).toContainText("mermaid");
  await exportStudio.getByRole("button", { name: "Close export studio" }).click();

  await page.getByRole("button", { name: "Open application menu" }).click();
  const nativeMenu = page.locator(".dropdown-menu-container").first();
  await expect(nativeMenu).toBeVisible();
  await expect(nativeMenu.getByText("Export image...", { exact: true })).toHaveCount(0);
  await expect(nativeMenu.getByText("Find on canvas", { exact: true })).toHaveCount(0);
  await expect(nativeMenu.getByRole("menuitem", { name: "Reset the canvas" })).toBeVisible();
});
