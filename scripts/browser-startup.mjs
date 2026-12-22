/**
 * Get a freshly opened editor to an editable canvas. A first visit opens "Canvas 1" directly; the welcome screen only
 * shows when the last session ended with no open tab. Older builds always show it, so whichever appears is handled.
 */
export async function openStartupCanvas(page, { timeout = 20000 } = {}) {
  const chooser = page.locator(".startup-canvas-chooser");
  const activeTab = page.locator(".canvas-tab.is-active");
  await chooser.or(activeTab).first().waitFor({ state: "attached", timeout });
  if (await chooser.count()) await chooseWelcomeOption(page, "Infinity");
  await page.locator(".excalidraw").first().waitFor({ timeout });
}

export async function chooseWelcomeOption(page, name, { timeout = 15000 } = {}) {
  const chooser = page.locator(".startup-canvas-chooser");
  await chooser.waitFor({ state: "visible", timeout });
  await chooser.getByRole("button", { name }).first().click();
  await chooser.waitFor({ state: "detached", timeout });
}

/** "+" opens a menu of tab types; a new Infinity tab then asks for its grid style before drawing starts. */
export async function createInfinityTab(page, { timeout = 15000 } = {}) {
  const tabs = page.locator(".canvas-tab");
  const before = await tabs.count();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.getByRole("menuitem", { name: /^Infinity/ }).click();
  await page.waitForFunction((count) => document.querySelectorAll(".canvas-tab").length === count, before + 1, { timeout });
  const start = page.getByRole("button", { name: "Start Drawing" });
  await start.click({ timeout });
  await start.waitFor({ state: "detached", timeout });
  await page.locator(".excalidraw").first().waitFor({ timeout });
}

/**
 * V arms Select, but pressed while Select is already active it switches to Lasso (documented shortcut). With a shape
 * selected the dock names that shape's tool instead, and V then simply arms Select.
 */
export async function armSelectTool(page) {
  const active = page.locator(".sketchizi-tool-sidebar-active");
  if (!/^Active tool: Select\./.test(await active.getAttribute("aria-label"))) await page.keyboard.press("v");
  if (/^Active tool: Lasso/.test(await active.getAttribute("aria-label"))) throw new Error("V armed Lasso instead of Select.");
}
