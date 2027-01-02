import { test, expect } from "@playwright/test";

// With the dot pattern on, new text begins on a dot, so texts that are typed one by one stand in line.
async function open(page, style = "dots") {
  await page.addInitScript((value) => { localStorage.setItem("sketchizi-grid-enabled", "true"); localStorage.setItem("sketchizi-grid-style", value); }, style);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) break; fiber = fiber.return; }
    window.__skApp = fiber.stateNode;
    window.__skApp.api.updateScene({ elements: [], appState: { scrollX: 5.5, scrollY: 9.25, zoom: { value: 1 } } });
  });
}
const client = (page, x, y) => page.evaluate(([x, y]) => { const s = window.__skApp.state; return [(x + s.scrollX) * s.zoom.value + s.offsetLeft, (y + s.scrollY) * s.zoom.value + s.offsetTop]; }, [x, y]);
const texts = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().filter((e) => e.type === "text").map((e) => ({ text: e.text, x: e.x, row: e.y + e.height / 2, box: e.containerId || null })));
async function type(page, x, y, words, { double = false, holding = null } = {}) {
  const at = await client(page, x, y);
  if (!double) await page.keyboard.press("t");
  if (holding) await page.keyboard.down(holding);
  await (double ? page.mouse.dblclick(...at) : page.mouse.click(...at));
  if (holding) await page.keyboard.up(holding);
  await expect(page.locator(".excalidraw-textEditorContainer textarea")).toHaveCount(1);
  await page.keyboard.type(words);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator(".excalidraw-textEditorContainer textarea")).toHaveCount(0);
  return (await texts(page)).find((one) => one.text === words);
}
const close = (found, x, row) => { expect(found.x).toBeCloseTo(x, 3); expect(found.row).toBeCloseTo(row, 3); };

test("texts typed near each other stand in one column, on the rows of the dots", async ({ page }) => {
  await open(page);
  close(await type(page, 403, 197, "first"), 400, 192);
  close(await type(page, 394, 229, "second"), 400, 224);
  close(await type(page, 407, 261, "third", { double: true }), 400, 256);
  close(await type(page, 426, 290, "one step in"), 432, 288);
  // A click just under a line gives the next free row, not one that runs into it.
  close(await type(page, 402, 342, "line"), 400, 336);
  close(await type(page, 402, 358, "next line"), 400, 368);
  // Zoomed in it is the same columns and rows.
  await page.evaluate(() => window.__skApp.api.updateScene({ appState: { zoom: { value: 1.5 }, scrollX: -60.3, scrollY: -41.7 } }));
  close(await type(page, 405, 133, "fourth"), 400, 128);
});

test("words in a box stay in its middle, older text between the dots keeps its column, and Ctrl places freely", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const base = { angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false };
    window.__skApp.api.updateScene({ elements: [{ ...base, id: "box", type: "rectangle", x: 707, y: 203, width: 205, height: 101, seed: 1 },
      { ...base, id: "old", type: "text", x: 405, y: 203, width: 80, height: 25, seed: 2, text: "older", originalText: "older", fontSize: 20, fontFamily: 5, textAlign: "left", verticalAlign: "top", containerId: null, lineHeight: 1.25, autoResize: true }] });
  });
  const inBox = await type(page, 800, 250, "in");
  expect(inBox.box).toBe("box");
  expect(Math.abs(inBox.row - 253.5)).toBeLessThan(1);
  close(await type(page, 407, 261, "under it"), 405, 256);
  const free = await type(page, 551, 405, "free", { holding: "Control" });
  expect(Math.abs(free.x - 551)).toBeLessThan(1); expect(Math.abs(free.row - 405)).toBeLessThan(1);
});

test("without the dots, text begins where you click", async ({ page }) => {
  await open(page, "normal");
  const free = await type(page, 551, 405, "here");
  expect(Math.abs(free.x - 551)).toBeLessThan(1); expect(Math.abs(free.row - 405)).toBeLessThan(1);
});
