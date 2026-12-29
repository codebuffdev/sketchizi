import { expect, test } from "@playwright/test";

const welcome = (page) => page.getByRole("heading", { name: "What would you like to create today?" });
const drawing = (text) => JSON.stringify({ type: "excalidraw", version: 2, source: "test", elements: [{ id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 80, version: 1, versionNonce: 1, seed: 1, isDeleted: false, groupIds: [], boundElements: [], angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100 }], appState: {}, files: {}, note: text });

/** The browser's own file window cannot be driven, so `window.answer` stands in for it: null is Cancel. */
async function openWelcome(page) {
  await page.addInitScript(() => {
    window.answer = null;
    window.asked = 0;
    window.showOpenFilePicker = async () => {
      window.asked += 1;
      if (!window.answer) throw new DOMException("The user aborted a request.", "AbortError");
      const { name, text } = window.answer;
      return [{ kind: "file", name, getFile: async () => new File([text], name), queryPermission: async () => "granted", requestPermission: async () => "granted", isSameEntry: async () => false }];
    };
  });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).first().click();
  await expect(welcome(page)).toBeVisible();
}
const open = (page) => page.getByRole("button", { name: "Open Local File" }).click();

test("choosing no file keeps the welcome page, and makes no tab", async ({ page }) => {
  await openWelcome(page);
  await open(page);
  await expect.poll(() => page.evaluate(() => window.asked)).toBe(1);
  await page.waitForTimeout(500);
  await expect(welcome(page)).toBeVisible();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(0);
  await open(page); // and one can ask again
  await expect.poll(() => page.evaluate(() => window.asked)).toBe(2);
});

test("a file that is no drawing says so on the welcome page", async ({ page }) => {
  await openWelcome(page);
  await page.evaluate(() => { window.answer = { name: "shopping.json", text: "milk" }; });
  await open(page);
  await expect(page.locator("[class*=toast]").first()).toBeVisible();
  await expect(welcome(page)).toBeVisible();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(0);
});

test("a drawing that is chosen opens", async ({ page }) => {
  await openWelcome(page);
  await page.evaluate((text) => { window.answer = { name: "plan.excalidraw", text }; }, drawing("x"));
  await open(page);
  await expect(page.getByText("Opened plan.excalidraw")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
});

test("the same without the browser's own file window", async ({ page }) => {
  await openWelcome(page);
  await page.evaluate(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined; });
  const chooser = page.waitForEvent("filechooser");
  await open(page);
  const files = await chooser;
  await expect(welcome(page)).toBeVisible();
  await files.setFiles({ name: "plan.excalidraw", mimeType: "application/json", buffer: Buffer.from(drawing("x")) });
  await expect(page.getByText("Opened plan.excalidraw")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});
