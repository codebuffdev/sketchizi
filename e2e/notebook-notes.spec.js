import { expect, test } from "@playwright/test";

// Lists over several lines, pictures in the miniature, the size of a drawing and of the file, and .md files.
test.use({ serviceWorkers: "block", viewport: { width: 1400, height: 800 } });
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/notes-${name}.png` }); };
const dock = (page) => page.locator(".mdt-dock-pill");
const press = (page, name) => dock(page).getByRole("button", { name, exact: true }).click();
const area = (page) => page.locator("textarea.mdt-source");
const text = async (page) => { await page.keyboard.press("Control+/"); const value = await area(page).inputValue(); await press(page, "Done"); return value.trim(); };
const line = (page, words) => page.locator(".mdt-paper .mdb-edit", { hasText: words }).first();
async function start(page) {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
}
async function open(page, value) {
  await start(page);
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option--markdown").click();
  await page.locator(".mdt-bar").waitFor();
  await page.keyboard.press("Control+/");
  await area(page).fill(value);
  await press(page, "Done");
}
/** Selects from the first word of one line to the last of another. */
const select = (page, from, to) => page.evaluate(([a, b]) => {
  const find = (words) => [...document.querySelectorAll(".mdt-paper .mdb-edit")].find((el) => el.textContent.includes(words));
  const range = document.createRange();
  range.setStart(find(a), 0); range.setEnd(find(b), find(b).childNodes.length);
  const chosen = window.getSelection(); chosen.removeAllRanges(); chosen.addRange(range);
}, [from, to]);
/** A noisy red picture: large as a file, and easy to tell from the grey or orange block it used to be. */
const redPicture = (page, width, height) => page.evaluate(([w, h]) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = canvas.getContext("2d"), data = ctx.createImageData(w, h);
  for (let i = 0; i < data.data.length; i += 4) { data.data[i] = 200 + Math.random() * 55; data.data[i + 1] = Math.random() * 40; data.data[i + 2] = Math.random() * 40; data.data[i + 3] = 255; }
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL("image/png");
}, [width, height]);
const redInMiniature = (page) => page.evaluate(() => {
  const canvas = document.querySelector(".mdt-minimap-canvas"), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let red = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 180 && data[i + 1] < 60 && data[i + 2] < 60 && data[i + 3] > 200) red += 1;
  return red;
});

test("several lines turn into a numbered list and back, in one step", async ({ page }) => {
  await open(page, "Before\n\n- one\n- two\n- three\n\nAfter");
  const turn = async (to) => {
    await select(page, "one", "three");
    await press(page, to);
  };
  await turn("Numbered list (1. )");
  expect(await text(page)).toBe("Before\n\n1. one\n2. two\n3. three\n\nAfter");
  await turn("Bulleted list (- )");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+y");
  expect(await text(page)).toBe("Before\n\n- one\n- two\n- three\n\nAfter");
  await turn("Numbered list (1. )");
  await turn("Bulleted list (- )");
  await page.keyboard.press("Control+z");
  expect(await text(page)).toBe("Before\n\n1. one\n2. two\n3. three\n\nAfter");
});

test("the miniature shows an image as itself", async ({ page }) => {
  await open(page, "Words");
  const src = await redPicture(page, 200, 120);
  await page.keyboard.press("Control+/");
  await area(page).fill(`Words\n\n![Red](${src})\n\nMore`);
  await press(page, "Done");
  await expect(page.locator(".mdb-image img")).toBeVisible();
  await expect.poll(() => redInMiniature(page)).toBeGreaterThan(100);
  await shot(page, "image");
});

test("a drawing with an image: seen in the miniature, shown smaller, and made smaller in the file", async ({ page }) => {
  await open(page, "First\n\nLast");
  const src = await redPicture(page, 700, 420);
  await line(page, "Last").click();
  await press(page, "Draw");
  const bar = page.getByRole("toolbar", { name: "Drawing in this page" });
  await expect(bar).toBeVisible();
  await page.waitForTimeout(300);
  await page.mouse.move(700, 400);
  await page.evaluate(async (url) => {
    const file = new File([await (await fetch(url)).blob()], "red.png", { type: "image/png" }), data = new DataTransfer();
    data.items.add(file);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, src);
  await page.waitForTimeout(1200);
  await bar.getByRole("button", { name: "Done" }).click();
  const picture = page.locator(".mdb-drawing-picture svg");
  await expect(picture.locator("use, image").first()).toBeAttached();
  await expect.poll(() => redInMiniature(page)).toBeGreaterThan(100);
  const before = (await picture.boundingBox()).width;
  await page.locator(".mdb-drawing").hover();
  await page.getByRole("button", { name: "Drawing settings" }).click();
  const panel = page.getByRole("dialog", { name: "Drawing settings" });
  await expect(panel).toContainText(/Size in the file\d/);
  await shot(page, "drawing");
  await panel.getByRole("button", { name: "50%" }).click();
  await expect.poll(async () => Math.round((await picture.boundingBox()).width)).toBe(Math.round(before / 2));
  await panel.getByRole("button", { name: "Make images smaller" }).click();
  await expect(panel.getByRole("status")).toHaveText(/smaller\.$/, { timeout: 15_000 });
  await expect(picture.locator("use, image").first()).toBeAttached();
  await shot(page, "drawing-half");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  expect(await text(page)).toContain("width: 50");
  await page.waitForTimeout(900);
  await page.reload();
  await expect.poll(async () => Math.round((await picture.boundingBox())?.width || 0), { timeout: 20_000 }).toBe(Math.round(before / 2));
  await expect.poll(() => redInMiniature(page)).toBeGreaterThan(20);
});

test("the tab's menu says how large the file is", async ({ page }) => {
  await open(page, "Some words");
  await page.getByRole("button", { name: /Canvas options/ }).click();
  const menu = page.getByRole("dialog", { name: "Canvas options" });
  await expect(menu).toContainText(/Size\d+ B/);
  await shot(page, "menu");
  await menu.getByRole("button", { name: "Rename canvas" }).click();
  await expect(menu.getByRole("textbox", { name: "Canvas name" })).toBeFocused();
});

const md = { name: "Meeting notes.md", mimeType: "text/markdown", buffer: Buffer.from("\uFEFF# Meeting\r\n\r\n1. First\r\n2. Second\r\n") };
const isOpen = async (page) => {
  await expect(page.locator(".mdt-paper h1, .mdt-paper .mdb-edit", { hasText: "Meeting" }).first()).toBeVisible();
  await expect(page.locator(".canvas-tab-item", { hasText: "Meeting notes" })).toHaveCount(1);
  expect(await text(page)).toBe("# Meeting\n\n1. First\n2. Second");
};
const drop = (page, target) => page.evaluate(([selector, words]) => {
  const data = new DataTransfer(); data.items.add(new File([words], "Meeting notes.md", { type: "text/markdown" }));
  for (const type of ["dragover", "drop"]) document.querySelector(selector).dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
}, [target, md.buffer.toString()]);

test("a .md file opens in a Notebook tab: with Ctrl+O, and dropped on another page", async ({ page }) => {
  await page.addInitScript(() => { delete window.showOpenFilePicker; });
  page.on("filechooser", () => {}); // listened for from the start: the browser takes a moment to begin reporting it
  await start(page); // at once: the canvas behind the tools may still be on its way
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+o");
  await (await chooser).setFiles(md);
  await isOpen(page);
  await drop(page, ".mdt-paper");
  await expect(page.locator(".canvas-tab-item", { hasText: "Meeting notes" })).toHaveCount(2);
});

test("a .md file dropped on a canvas opens beside it", async ({ page }) => {
  await start(page);
  await drop(page, ".excalidraw canvas.interactive");
  await isOpen(page);
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
});

test("a .md file opens from the welcome page, picked or dropped", async ({ page }) => {
  await page.addInitScript(() => { delete window.showOpenFilePicker; });
  await start(page);
  const toWelcome = async () => { await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).first().click(); await page.getByRole("button", { name: "Keep as draft" }).click({ timeout: 1500 }).catch(() => {}); await expect(page.getByRole("heading", { name: "What would you like to create today?" })).toBeVisible(); };
  await toWelcome();
  await shot(page, "welcome");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open Local File" }).click();
  await (await chooser).setFiles(md);
  await isOpen(page);
  await toWelcome();
  await page.getByRole("button", { name: "Recent", exact: true }).click();
  await shot(page, "recent");
  await page.keyboard.press("Escape");
  await drop(page, ".startup-canvas-chooser");
  await isOpen(page);
});

// Pressed inside the page as soon as the tools appear: from outside, a press comes too late to be early. The file is chosen at once.
const pressEarly = (page) => page.addInitScript((drawing) => {
  delete window.showOpenFilePicker;
  HTMLInputElement.prototype.click = function () {
    const data = new DataTransfer(); data.items.add(new File([drawing], "Early.excalidraw", { type: "application/json" }));
    this.files = data.files; this.dispatchEvent(new Event("change"));
  };
  const watch = new MutationObserver(() => {
    if (!document.querySelector(".sketchizi-tool-sidebar")) return;
    watch.disconnect();
    setTimeout(() => {
      window.canvasWasThere = Boolean(document.querySelector(".excalidraw canvas.interactive"));
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "o", ctrlKey: true, bubbles: true, cancelable: true }));
    });
  });
  watch.observe(document, { childList: true, subtree: true });
}, JSON.stringify({ type: "excalidraw", version: 2, elements: [{ id: "box", type: "rectangle", x: 0, y: 0, width: 90, height: 60 }], appState: {}, files: {} }));

test("Ctrl+O pressed before the canvas is there still opens the file", async ({ page }) => {
  await pressEarly(page);
  await start(page);
  await expect(page.getByText("Opened Early.excalidraw")).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => window.canvasWasThere)).toBe(false);
  await shot(page, "early");
});

test("Ctrl+O pressed that early still asks before it replaces a drawing", async ({ page }) => {
  await start(page);
  await page.locator(".excalidraw canvas.interactive").waitFor();
  await page.keyboard.press("r");
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(1500); // kept in the browser
  await pressEarly(page);
  await page.reload();
  await expect(page.getByText("Replace the current canvas?")).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => window.canvasWasThere)).toBe(false);
  await expect(page.getByText("Opened Early.excalidraw")).toHaveCount(0);
});
