// Functional checks for the canvas performance work: optimized paths still produce the same results.
import { test, expect } from "@playwright/test";

async function state(page) {
  return page.evaluate(() => {
    if (!window.__skApp) {
      const el = document.querySelector(".excalidraw");
      const key = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
      let fiber = el[key];
      while (fiber && !window.__skApp) { const n = fiber.stateNode; if (n && n.scene && n.state?.zoom) window.__skApp = n; fiber = fiber.return; }
    }
    const a = window.__skApp;
    return {
      zoom: a.state.zoom.value, sx: a.state.scrollX, sy: a.state.scrollY,
      elements: a.scene.getNonDeletedElements().map((e) => ({
        id: e.id, type: e.type, x: e.x, y: e.y, width: e.width, height: e.height, points: e.points?.length,
        pressures: e.pressures?.length, simulatePressure: e.simulatePressure,
        end: e.points ? [e.x + e.points[e.points.length - 1][0], e.y + e.points[e.points.length - 1][1]] : null,
        endBinding: e.endBinding?.elementId || null,
      })),
    };
  });
}

async function openCanvas(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await state(page);
}

async function stroke(page, { pointerType = "mouse", n = 120, x0 = 400, y0 = 400 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => window.__skApp.setActiveTool({ type: "freedraw" }));
  await page.waitForTimeout(100); // the call takes a frame to arm the tool
  const base = { button: "left", pointerType, clickCount: 1 };
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, force: pointerType === "pen" ? 0.4 : undefined, ...base });
  for (let i = 1; i <= n; i++) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + i * 3, y: y0 + Math.sin(i / 8) * 40, force: pointerType === "pen" ? 0.2 + (i % 10) / 20 : undefined, buttons: 1, ...base });
  }
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x0 + n * 3, y: y0 + Math.sin(n / 8) * 40, ...base });
  await page.waitForTimeout(150);
}

test("a mouse stroke commits one freehand element; the preview layer hides; undo / redo work", async ({ page }) => {
  await openCanvas(page);
  await stroke(page);
  const s = await state(page);
  const strokes = s.elements.filter((e) => e.type === "freedraw");
  expect(strokes).toHaveLength(1);
  expect(strokes[0].points).toBeGreaterThan(100);
  expect(Math.abs(strokes[0].x - 400)).toBeLessThan(3);
  await expect(page.locator(".sketchizi-free-draw-preview")).toHaveCSS("display", "none");
  await page.keyboard.press("Control+z");
  expect((await state(page)).elements.filter((e) => e.type === "freedraw")).toHaveLength(0);
  await page.keyboard.press("Control+Shift+z");
  expect((await state(page)).elements.filter((e) => e.type === "freedraw")).toHaveLength(1);
});

test("a pen stroke keeps its pressure samples", async ({ page }) => {
  await openCanvas(page);
  await stroke(page, { pointerType: "pen" });
  const [element] = (await state(page)).elements.filter((e) => e.type === "freedraw");
  expect(element.simulatePressure).toBe(false);
  expect(element.pressures).toBe(element.points);
});

test("strokes drawn at 2x zoom land under the cursor", async ({ page }) => {
  await openCanvas(page);
  await page.evaluate(() => window.__skApp.updateScene({ appState: { zoom: { value: 2 }, scrollX: 0, scrollY: 0 } }));
  await page.waitForTimeout(200);
  await stroke(page, { n: 60 });
  const s = await state(page);
  const [element] = s.elements.filter((e) => e.type === "freedraw");
  const offset = await page.evaluate(() => ({ left: window.__skApp.state.offsetLeft, top: window.__skApp.state.offsetTop }));
  // Scene x of the first sample: (client - offset) / zoom - scroll.
  expect(Math.abs(element.x - ((400 - offset.left) / 2 - s.sx))).toBeLessThan(2);
  expect(Math.abs(element.width - 60 * 3 / 2)).toBeLessThan(4);
});

test("the eraser still removes a stroke", async ({ page }) => {
  await openCanvas(page);
  await stroke(page, { n: 80 });
  await page.evaluate(() => window.__skApp.setActiveTool({ type: "eraser" }));
  await page.waitForTimeout(100); // as in stroke(): the call takes a frame to arm the tool
  await page.mouse.move(500, 360);
  await page.mouse.down();
  await page.mouse.move(500, 460, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await state(page)).elements.filter((e) => e.type === "freedraw")).toHaveLength(0);
});

test("Smart Connect keeps an arrow glued while its shape is dragged, also after a pan", async ({ page }) => {
  await openCanvas(page);
  // Two rectangles and an arrow bound to them with Smart Connect bindings.
  await page.evaluate(() => {
    const a = window.__skApp;
    const rect = (id, x) => ({ id, type: "rectangle", x, y: 200, width: 120, height: 80, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent",
      fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null,
      seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: [{ id: "arr", type: "arrow" }], updated: 1, link: null, locked: false, index: null });
    const bind = (elementId, side, x) => ({ elementId, focus: 0, gap: 0, fixedPoint: [x, 0.5], side, normalizedOffset: { x, y: 0.5 } });
    const arrow = { id: "arr", type: "arrow", x: 320, y: 240, width: 280, height: 0, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent",
      fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null,
      seed: 2, version: 1, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: null,
      points: [[0, 0], [280, 0]], lastCommittedPoint: null, startBinding: bind("r1", "right", 1), endBinding: bind("r2", "left", 0),
      startArrowhead: null, endArrowhead: "arrow", elbowed: false };
    a.updateScene({ elements: [rect("r1", 200), rect("r2", 600), arrow], appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 } } });
  });
  await page.waitForTimeout(300);
  // Pan (reconcile is skipped while nothing but the camera changes), then drag the right shape down.
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 20);
  await page.waitForTimeout(300);
  let s = await state(page);
  const target = s.elements.find((e) => e.id === "r2");
  const top = await page.locator("canvas.interactive").evaluate((canvas) => canvas.getBoundingClientRect().top);
  const cx = (target.x + 60 + s.sx) * s.zoom;
  const cy = top + (target.y + 2 + s.sy) * s.zoom;
  await page.evaluate(() => window.__skApp.setActiveTool({ type: "selection" }));
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy + 120, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  s = await state(page);
  const moved = s.elements.find((e) => e.id === "r2");
  const arrow = s.elements.find((e) => e.id === "arr");
  expect(moved.y).toBeGreaterThan(target.y + 100);
  expect(arrow.endBinding).toBe("r2");
  // The arrow's end sits on the moved shape's left edge, at mid-height.
  expect(Math.abs(arrow.end[0] - moved.x)).toBeLessThan(1.5);
  expect(Math.abs(arrow.end[1] - (moved.y + moved.height / 2))).toBeLessThan(1.5);
});
