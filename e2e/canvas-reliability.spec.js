import { test, expect } from "@playwright/test";

// Reads Excalidraw's live state through the React tree (test-only; no app hook needed).
async function state(page) {
  return page.evaluate(() => {
    const el = document.querySelector(".excalidraw");
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
    let fiber = el[key];
    let app = null;
    while (fiber && !app) { const n = fiber.stateNode; if (n && n.scene && n.state?.zoom) app = n; fiber = fiber.return; }
    window.__skTestApp = app;
    const s = app.state;
    return {
      zoom: s.zoom.value, sx: s.scrollX, sy: s.scrollY, w: s.width, h: s.height, tool: s.activeTool.type,
      selected: Object.keys(s.selectedElementIds).filter((id) => s.selectedElementIds[id]),
      editing: Boolean(s.editingTextElement),
      undo: app.history.undoStack.length,
      elements: app.scene.getNonDeletedElements().map((e) => ({ id: e.id, type: e.type, x: e.x, y: e.y, width: e.width, height: e.height, text: e.text, containerId: e.containerId, bound: (e.boundElements || []).map((b) => b.id) })),
    };
  });
}

async function openCanvas(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
}

async function drawRectangle(page, from = [500, 300], to = [700, 450]) {
  await page.keyboard.press("r");
  await page.mouse.move(...from); await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 8 }); await page.mouse.up();
}

async function insertStickyFromDock(page) {
  await page.locator('.sketchizi-tool-sidebar [data-slot="more"]').click();
  await page.locator('.sketchizi-tool-sidebar-child-rail [data-tool="sticky-note"]').click();
  await page.mouse.move(560, 300);
  await page.mouse.down();
  await page.mouse.move(720, 430, { steps: 8 });
  await page.mouse.up();
  await page.mouse.move(1200, 820);
  await page.waitForTimeout(200);
}

test("Escape commits a text node and leaves edit mode; Delete, undo and redo then act on it", async ({ page }) => {
  await openCanvas(page);
  await page.keyboard.press("t");
  await page.mouse.click(400, 650);
  await page.keyboard.type("Hello canvas");
  await page.keyboard.press("Escape");
  let s = await state(page);
  expect(s.editing).toBe(false);
  expect(s.elements.map((e) => e.text)).toEqual(["Hello canvas"]);
  expect(s.selected).toHaveLength(1);
  await page.keyboard.press("Delete");
  expect((await state(page)).elements).toHaveLength(0);
  await page.keyboard.press("Control+z");
  expect((await state(page)).elements.map((e) => e.text)).toEqual(["Hello canvas"]);
  await page.keyboard.press("Control+Shift+z");
  expect((await state(page)).elements).toHaveLength(0);
});

test("Escape with a shape selected still clears the selection and returns to Select", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  expect((await state(page)).selected).toHaveLength(1);
  await page.keyboard.press("Escape");
  const s = await state(page);
  expect(s.selected).toHaveLength(0);
  expect(s.tool).toBe("selection");
});

test("text and shapes survive a reload", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.mouse.click(400, 650);
  await page.keyboard.type("Persist me");
  await page.keyboard.press("Escape");
  const before = (await state(page)).elements.map((e) => e.id).sort();
  await page.waitForTimeout(1500);
  await page.reload();
  await page.locator(".startup-canvas-option").first().click({ timeout: 3000 }).catch(() => {});
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  const after = await state(page);
  expect(after.elements.map((e) => e.id).sort()).toEqual(before);
  expect(after.elements.find((e) => e.type === "text")?.text).toBe("Persist me");
});

test("arrow-key nudges are their own undo steps", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  const x0 = (await state(page)).elements[0].x;
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  expect((await state(page)).elements[0].x).toBe(x0 + 2);
  await page.keyboard.press("Control+z");
  let s = await state(page);
  expect(s.elements).toHaveLength(1);
  expect(s.elements[0].x).toBe(x0 + 1);
  await page.keyboard.press("Control+z");
  expect((await state(page)).elements[0].x).toBe(x0);
  await page.keyboard.press("Control+Shift+z");
  expect((await state(page)).elements[0].x).toBe(x0 + 1);
});

test("a sticky note is open for typing at once; Tab and Enter add separate, undoable notes; long text wraps", async ({ page }) => {
  await openCanvas(page);
  await insertStickyFromDock(page);
  const notesOf = (s) => s.elements.filter((e) => e.type === "stickynote");
  const textOf = (s, note) => s.elements.find((e) => e.containerId === note.id)?.text;
  await expect.poll(async () => (await state(page)).editing).toBe(true);
  await page.keyboard.type("First");
  await page.keyboard.press("Tab"); // while typing: keep the text and go on in the next note
  await expect.poll(async () => notesOf(await state(page)).length).toBe(2);
  await expect.poll(async () => (await state(page)).editing).toBe(true);
  await page.keyboard.type("A long thought that has to wrap over several lines and must not stretch the note");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await state(page)).editing).toBe(false);
  await page.keyboard.press("Enter"); // with the note selected: one below
  await expect.poll(async () => notesOf(await state(page)).length).toBe(3);
  await page.keyboard.press("Escape");

  let s = await state(page);
  const [note, right, below] = notesOf(s);
  expect(textOf(s, note)).toBe("First");
  expect(textOf(s, right).split("\n").length).toBeGreaterThan(2);
  expect(right.width).toBe(note.width);
  expect([right.x > note.x, right.y === note.y, below.x === right.x, below.y > right.y]).toEqual([true, true, true, true]);
  const claims = notesOf(s).flatMap((n) => n.bound);
  expect(new Set(claims).size).toBe(claims.length);

  await page.keyboard.press("Control+z");
  s = await state(page);
  expect(notesOf(s).map((n) => n.id).sort()).toEqual([note.id, right.id].sort());
  expect(textOf(s, right)).toContain("A long thought".slice(0, 6));
  await page.keyboard.press("Control+d");
  await expect.poll(async () => notesOf(await state(page)).length).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => window.__skTestApp.scene.getNonDeletedElements().filter((e) => e.type === "stickynote").every((e) => e.created === null))).toBe(true);
});

test("a note added past the edge of the screen comes into view, open for typing", async ({ page }) => {
  await openCanvas(page);
  await insertStickyFromDock(page);
  for (let count = 2; count <= 7; count += 1) {
    await expect.poll(async () => (await state(page)).editing).toBe(true);
    await page.keyboard.type(`n${count}`);
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await state(page)).elements.filter((e) => e.type === "stickynote").length).toBe(count);
  }
  await expect.poll(async () => (await state(page)).editing).toBe(true);
  const s = await state(page), last = s.elements.filter((e) => e.type === "stickynote").at(-1);
  expect((last.x + last.width + s.sx) * s.zoom).toBeLessThanOrEqual(s.w);
  expect(s.elements.filter((e) => e.containerId && /^n\d$/.test(e.text))).toHaveLength(6);
  // Shift+Tab goes the other way: past the first one.
  await page.keyboard.press("Shift+Tab");
  await expect.poll(async () => (await state(page)).elements.filter((e) => e.type === "stickynote").length).toBe(8);
  await expect.poll(async () => (await state(page)).editing).toBe(true);
});

test("Tab while typing in a note also works when Excalidraw is not listening for a lost focus", async ({ page }) => {
  await openCanvas(page);
  await insertStickyFromDock(page);
  await expect.poll(async () => (await state(page)).editing).toBe(true);
  await page.keyboard.type("Kept");
  await page.evaluate(() => { document.querySelector("textarea.excalidraw-wysiwyg").onblur = null; });
  await page.keyboard.press("Tab");
  await expect.poll(async () => (await state(page)).elements.filter((e) => e.type === "stickynote").length).toBe(2);
  await expect.poll(async () => (await state(page)).editing).toBe(true);
  expect((await state(page)).elements.some((e) => e.text === "Kept")).toBe(true);
});

test("Tab on an ordinary filled shape does not duplicate it", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  await page.getByRole("button", { name: "Fill" }).click().catch(() => {});
  await page.mouse.click(500, 375);
  const count = (await state(page)).elements.length;
  await page.keyboard.press("Tab");
  expect((await state(page)).elements).toHaveLength(count);
});

test("the folded dock list is inert, and React no longer warns about the attribute", async ({ page }) => {
  const warnings = [];
  page.on("console", (m) => { if (/non-boolean attribute/.test(m.text())) warnings.push(m.text()); });
  await openCanvas(page);
  await expect(page.locator(".sketchizi-tool-sidebar-list")).not.toHaveAttribute("inert", /.*/);
  await page.locator(".sketchizi-tool-sidebar-expand").click();
  await expect(page.locator(".sketchizi-tool-sidebar-list")).toHaveAttribute("inert", "");
  expect(warnings).toEqual([]);
});

test("zoom, pan, move and resize stay consistent at 1x and 2x", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  const toClient = (s, x, y) => ({ x: (x + s.sx) * s.zoom, y: (y + s.sy) * s.zoom });
  for (const steps of [0, 4]) {
    for (let i = 0; i < steps; i++) await page.keyboard.press("Control+Equal");
    let s = await state(page);
    const r = s.elements[0];
    const edge = toClient(s, r.x, r.y + r.height / 2);
    await page.mouse.click(edge.x, edge.y);
    await page.mouse.move(edge.x, edge.y); await page.mouse.down();
    await page.mouse.move(edge.x + 60, edge.y + 40, { steps: 8 }); await page.mouse.up();
    s = await state(page);
    const moved = s.elements[0];
    expect(Math.abs(moved.x - r.x - 60 / s.zoom)).toBeLessThan(2);
    expect(Math.abs(moved.y - r.y - 40 / s.zoom)).toBeLessThan(2);
    const corner = toClient(s, moved.x + moved.width, moved.y + moved.height);
    await page.mouse.move(corner.x + 4, corner.y + 4); await page.mouse.down();
    await page.mouse.move(corner.x + 84, corner.y + 44, { steps: 8 }); await page.mouse.up();
    const resized = (await state(page)).elements[0];
    expect(Math.abs(resized.width - moved.width - 80 / s.zoom)).toBeLessThan(3);
    expect(Math.abs(resized.height - moved.height - 40 / s.zoom)).toBeLessThan(3);
  }
  // Ctrl+wheel keeps the point under the cursor fixed.
  await page.waitForTimeout(600);
  const before = await state(page);
  const at = (s) => ({ x: 700 / s.zoom - s.sx, y: 400 / s.zoom - s.sy });
  await page.mouse.move(700, 400);
  await page.keyboard.down("Control"); await page.mouse.wheel(0, -200); await page.keyboard.up("Control");
  await page.waitForTimeout(200);
  const after = await state(page);
  expect(after.zoom).not.toBe(before.zoom);
  expect(Math.abs(at(after).x - at(before).x)).toBeLessThan(1);
  expect(Math.abs(at(after).y - at(before).y)).toBeLessThan(1);
});

test("browser resize updates the viewport; tab round trip keeps each canvas", async ({ page }) => {
  await openCanvas(page);
  await drawRectangle(page);
  const ids = (await state(page)).elements.map((e) => e.id);
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.waitForTimeout(400);
  let s = await state(page);
  expect([s.w, s.h]).toEqual([1000, 700]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator("[role=menuitem]").first().click();
  await page.waitForTimeout(1000);
  expect((await state(page)).elements).toHaveLength(0);
  await page.locator("[role=tab]").first().click();
  await page.waitForTimeout(1000);
  s = await state(page);
  expect(s.elements.map((e) => e.id)).toEqual(ids);
});
