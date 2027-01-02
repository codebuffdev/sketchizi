import { expect, test } from "@playwright/test";

const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/save-where-${name}.png` }); } };
const ask = (page) => page.getByRole("dialog", { name: /^Save / });
const place = (page, label) => ask(page).getByRole("button", { name: label });
const start = async (page, { picker = false } = {}) => {
  await page.addInitScript((has) => { if (!has) { delete window.showSaveFilePicker; delete Window.prototype.showSaveFilePicker; } }, picker);
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
};
const newNote = async (page) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--markdown").click();
  await page.locator(".mdt-paper .mdb-edit").last().click();
};

test("Ctrl+S asks where, saves in the browser, and a second Ctrl+S repeats it", async ({ page }) => {
  await start(page);
  await newNote(page);
  await page.keyboard.type("words"); // it works while typing
  await page.keyboard.press("Control+s");
  for (const label of ["This browser", "Cloud", "This computer"]) await expect(place(page, label)).toBeVisible();
  await expect(place(page, "This computer")).toContainText("Downloads a file");
  await shot(page, "light");
  await page.keyboard.press("Escape");
  await expect(ask(page)).toHaveCount(0);
  await page.keyboard.press("Control+s");
  await place(page, "This browser").click();
  await expect(page.getByRole("status").getByText(/^Saved in this browser/)).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(place(page, "This browser")).toContainText("Saved");
  await expect(place(page, "This browser")).toBeFocused();
  await page.keyboard.press("Control+s");
  await expect(ask(page)).toHaveCount(0);
});

test("the cloud asks for a project, and this computer for a name; a download does not replace the browser file", async ({ page }) => {
  await start(page);
  await page.keyboard.press("Control+s");
  await expect(place(page, "This browser")).toBeFocused();
  await page.waitForTimeout(300); // nothing behind it takes the focus back
  await expect(place(page, "This browser")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(place(page, "Cloud")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cloud-save-dialog")).toBeVisible();
  await page.locator(".cloud-save-dialog").getByRole("button", { name: "Close" }).click();
  await newNote(page);
  await page.keyboard.type("words");
  await page.keyboard.press("Control+s");
  await place(page, "This computer").click();
  const download = page.waitForEvent("download");
  await page.locator(".file-name-dialog").getByRole("button", { name: "Save" }).click();
  await download;
  // The download is only a copy: this browser still gets the document itself.
  await page.keyboard.press("Control+s");
  await place(page, "This browser").click();
  await expect(page.getByRole("status").getByText(/^Saved in this browser/)).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(place(page, "This browser")).toContainText("Saved");
});

test("in Source view, and not on top of another dialog", async ({ page }) => {
  await start(page, { picker: true });
  await newNote(page);
  await page.keyboard.press("Control+/");
  await page.locator("textarea.mdt-source").click();
  await page.keyboard.press("Control+s");
  await expect(place(page, "This computer")).toContainText("As a file, where you choose");
  await place(page, "Cloud").click();
  await expect(page.locator(".cloud-save-dialog")).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(ask(page).filter({ hasText: "This browser" })).toHaveCount(0);
});

test("Ctrl+S and Ctrl+F work with a shape selected", async ({ page }) => {
  await start(page);
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await expect(async () => { // a canvas that is still starting does not draw yet
    await page.keyboard.press("r"); await page.mouse.move(600, 350); await page.mouse.down(); await page.mouse.move(760, 460, { steps: 6 }); await page.mouse.up();
    await expect(page.getByRole("toolbar", { name: "rectangle options" })).toBeVisible({ timeout: 1000 });
    await expect(page.getByText(/^\d+\.\d\d cm$/).first()).toBeAttached({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.press("Control+s");
  await expect(place(page, "This browser")).toBeFocused();
  await page.keyboard.press("Control+f"); // not on top of an open dialog
  await expect(page.locator(".sketchizi-command-palette")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator(".excalidraw.excalidraw-container").focus();
  await page.keyboard.press("Control+f");
  await expect(page.locator(".sketchizi-command-palette")).toBeVisible();
});

test("dark theme", async ({ page }) => {
  await start(page);
  await page.mouse.click(700, 400);
  await page.keyboard.press("Shift+D");
  await page.keyboard.press("Control+s");
  await expect(ask(page)).toBeVisible();
  await shot(page, "dark");
});
