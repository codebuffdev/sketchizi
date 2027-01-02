import { test, expect } from "@playwright/test";

/**
 * Primary Dock: menus, tooltips, folding, scrollbars and the real
 * Excalidraw element each tool produces (read back from IndexedDB:
 * db "sketchizi-local-state", store "documents", record "canvas-tabs-manifest").
 *
 * Runs twice: with a mouse and with hasTouch (tap-driven dock interaction).
 */

const DOCK = ".sketchizi-tool-sidebar";
const PILL = `${DOCK} .sketchizi-tool-sidebar-active`;
const RAIL = `${DOCK} .sketchizi-tool-sidebar-child-rail`;

async function openCanvas(page) {
  await page.goto("/");
  const chooser = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await chooser.isVisible({ timeout: 4000 }).catch(() => false)) await chooser.click();
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(DOCK)).toBeVisible();
}

const slot = (page, id) => page.locator(`${DOCK} .sketchizi-tool-sidebar-button[data-slot="${id}"]`);

/** Click (or tap) a button and make sure its menu is open. */
async function openRail(page, touch, slotId) {
  if (touch) await slot(page, slotId).tap(); else await slot(page, slotId).click();
  await expect(page.locator(RAIL)).toBeVisible();
}

async function pickChild(page, touch, slotId, childId) {
  await openRail(page, touch, slotId);
  const child = page.locator(`${RAIL} [data-tool="${childId}"]`);
  if (touch) await child.tap(); else await child.click();
}

async function dragOnCanvas(page, from = [520, 300], to = [680, 420]) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 });
  await page.mouse.move(to[0], to[1], { steps: 6 });
  await page.mouse.up();
}

/** Every element-like object found anywhere in the persisted manifest. */
async function persistedElements(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("sketchizi-local-state");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction("documents", "readonly").objectStore("documents").get("canvas-tabs-manifest");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const found = [];
        const seen = new Set();
        const walk = (value) => {
          if (!value || typeof value !== "object" || seen.has(value)) return;
          seen.add(value);
          if (!Array.isArray(value) && typeof value.type === "string" && typeof value.id === "string" && "x" in value && !value.isDeleted) found.push(value);
          for (const child of Array.isArray(value) ? value : Object.values(value)) walk(child);
        };
        walk(req.result);
        db.close();
        resolve(found);
      };
    };
  }));
}

async function waitForElements(page, predicate, message) {
  await expect.poll(async () => (await persistedElements(page)).filter(predicate).length, { message, timeout: 15_000 }).toBeGreaterThan(0);
  return (await persistedElements(page)).filter(predicate);
}

for (const mode of ["mouse", "touch"]) {
  const touch = mode === "touch";
  test.describe(`primary dock (${mode})`, () => {
    test.use({ hasTouch: touch });
    test.beforeEach(async ({ page }) => { await openCanvas(page); });

    test("the dock starts open; a tool's menu names its kinds and the button follows the choice", async ({ page }) => {
      await expect(page.locator(DOCK)).toHaveClass(/is-expanded/);
      await openRail(page, touch, "shapes");
      await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Rectangle/); // the click armed the tool too
      await expect(page.locator(`${RAIL} [data-tool="ellipse"]`)).toHaveAttribute("aria-label", /Ellipse/);
      const rail = await page.locator(RAIL).boundingBox();
      const dock = await page.locator(DOCK).boundingBox();
      expect(rail.x).toBeGreaterThanOrEqual(dock.x + dock.width - 1);
      const child = page.locator(`${RAIL} [data-tool="ellipse"]`);
      if (touch) await child.tap(); else await child.click();
      await expect(page.locator(RAIL)).toHaveCount(0);
      await expect(slot(page, "shapes")).toHaveAttribute("aria-label", /Shapes: Ellipse/);
      await expect(page.locator(DOCK)).toHaveClass(/is-expanded/);
    });

    test("the menu works from the keyboard and Escape returns focus to its button", async ({ page }) => {
      await slot(page, "connectors").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(`${RAIL} button`).first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator(`${RAIL} button`).nth(1)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.locator(RAIL)).toHaveCount(0);
      await expect(slot(page, "connectors")).toBeFocused();
    });

    test("the menu closes on a press outside it", async ({ page }) => {
      await openRail(page, touch, "shapes");
      if (touch) await page.touchscreen.tap(800, 200); else await page.mouse.click(800, 200);
      await expect(page.locator(RAIL)).toHaveCount(0);
    });

    test("a tool from More stays one click away", async ({ page }) => {
      await pickChild(page, touch, "more", "code-block");
      await expect(slot(page, "recent")).toHaveAttribute("aria-label", "Code Block");
      await expect(slot(page, "recent")).toHaveAttribute("aria-pressed", "true");
      await page.reload();
      await expect(slot(page, "recent")).toHaveAttribute("aria-label", "Code Block");
    });

    test("dock and menus never scroll sideways or cover the options bar", async ({ page }) => {
      for (const slotId of ["shapes", "connectors", "line", "more"]) {
        await openRail(page, touch, slotId);
        const result = await page.evaluate(() => {
          const overflowing = (selector) => { const el = document.querySelector(selector); return el.scrollWidth > el.clientWidth + 1; };
          const bar = document.querySelector(".sketchizi-tool-options-dock.is-open")?.getBoundingClientRect();
          return {
            list: overflowing(".sketchizi-tool-sidebar-list"),
            rail: overflowing(".sketchizi-tool-sidebar-child-rail"),
            covers: Boolean(bar) && document.querySelector(".sketchizi-tool-sidebar-child-rail").getBoundingClientRect().bottom > bar.top,
          };
        });
        expect(result).toEqual({ list: false, rail: false, covers: false });
        await page.keyboard.press("Escape");
      }
    });

    test("a tooltip names the button after a moment (mouse only)", async ({ page }) => {
      test.skip(touch, "hover tooltips are mouse-only");
      await slot(page, "hand").hover();
      await expect(page.locator(`${DOCK} .sketchizi-tool-sidebar-tooltip`)).toHaveText(/Pan Canvas \(H\)/);
      await openRail(page, touch, "shapes");
      await expect(page.locator(`${DOCK} .sketchizi-tool-sidebar-tooltip`)).toHaveCount(0);
    });

    test("only backslash hides the tools, and that is remembered", async ({ page }) => {
      await page.keyboard.press("\\");
      await expect(page.locator(DOCK)).not.toHaveClass(/is-expanded/);
      await expect(page.locator(PILL)).toBeVisible();
      await page.reload();
      await expect(page.locator(DOCK)).not.toHaveClass(/is-expanded/);
      await page.keyboard.press("\\");
      await expect(page.locator(DOCK)).toHaveClass(/is-expanded/);
    });

    // [slot, child, predicate over persisted elements, description]
    const DRAWN = [
      ["shapes", "rectangle", (e) => e.type === "rectangle" && !e.roundness, "sharp rectangle"],
      ["shapes", "rounded-rectangle", (e) => e.type === "rectangle" && e.roundness?.type === 3, "rounded rectangle"],
      ["shapes", "ellipse", (e) => e.type === "ellipse", "ellipse"],
      ["shapes", "diamond", (e) => e.type === "diamond", "diamond"],
      ["connectors", "arrow", (e) => e.type === "arrow" && !e.startArrowhead && e.endArrowhead === "arrow" && !e.elbowed, "arrow"],
      ["connectors", "double-arrow", (e) => e.type === "arrow" && e.startArrowhead === "arrow" && e.endArrowhead === "arrow", "double arrow"],
      ["connectors", "curved-arrow", (e) => e.type === "arrow" && !e.elbowed && Boolean(e.roundness), "curved arrow"],
      ["connectors", "elbow-arrow", (e) => e.type === "arrow" && e.elbowed === true, "elbow arrow"],
      ["connectors", "dashed-arrow", (e) => e.type === "arrow" && e.strokeStyle === "dashed", "dashed arrow"],
      ["line", "line", (e) => e.type === "line", "line"],
      ["freehand", "pen", (e) => e.type === "freedraw" && e.opacity === 100, "pen stroke"],
      ["freehand", "mouse-pen", (e) => e.type === "freedraw" && e.opacity === 100 && e.strokeOptions?.streamline === 0.45, "mouse pen stroke"],
      ["freehand", "highlighter", (e) => e.type === "freedraw" && e.opacity === 38, "highlighter stroke (opacity 38)"],
    ];
    for (const [slotId, childId, predicate, label] of DRAWN) {
      test(`draws a real ${label}`, async ({ page }) => {
        await pickChild(page, touch, slotId, childId);
        await dragOnCanvas(page);
        await waitForElements(page, predicate, `persisted ${label}`);
      });
    }

    for (const [childId, label] of [["triangle", "triangle"], ["hexagon", "hexagon"], ["funnel", "funnel"]]) {
      test(`draws a persisted closed line for ${label}`, async ({ page }) => {
        await pickChild(page, touch, "shapes", childId);
        await dragOnCanvas(page);
        const [line] = await waitForElements(page, (e) => e.type === "line", `persisted ${label}`);
        const first = line.points[0]; const last = line.points.at(-1);
        expect(last).toEqual(first);
      });
    }

    test("draws a cylinder as a grouped ellipse + line", async ({ page }) => {
      await pickChild(page, touch, "shapes", "cylinder");
      await dragOnCanvas(page);
      await waitForElements(page, (e) => e.type === "ellipse", "persisted cylinder cap");
      const els = await persistedElements(page);
      const cap = els.find((e) => e.type === "ellipse");
      const body = els.find((e) => e.type === "line");
      expect(cap.groupIds.length).toBeGreaterThan(0);
      expect(body.groupIds).toEqual(cap.groupIds);
    });

    test("draws a sticky note flagged as a note", async ({ page }) => {
      await pickChild(page, touch, "more", "sticky-note");
      await dragOnCanvas(page);
      await waitForElements(page, (e) => e.type === "image" && e.customData?.isNote === true, "persisted sticky note");
    });

    test("lasso and laser activate their real Excalidraw tools", async ({ page }) => {
      for (const [slotId, childId, label] of [["selection", "lasso", /Lasso/], ["hand", "laser", /Laser/]]) {
        await pickChild(page, touch, slotId, childId);
        await expect(page.locator(PILL)).toHaveAttribute("aria-label", label);
      }
    });
  });
}

test("Line has its own button with its kinds, More keeps the things to insert, and the dock is slim", async ({ page }) => {
  await openCanvas(page);
  expect((await page.locator(DOCK).boundingBox()).width).toBeLessThanOrEqual(52); // 40px buttons
  await slot(page, "line").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(`${RAIL} button`)).toHaveCount(4);
  await page.locator(`${RAIL} [data-tool="dotted-line"]`).click();
  await expect(slot(page, "line")).toHaveAttribute("aria-pressed", "true");
  await dragOnCanvas(page, [520, 460], [680, 520]);
  await waitForElements(page, (e) => e.type === "line" && e.strokeStyle === "dotted", "a dotted line");
  await slot(page, "more").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(`${RAIL} [data-tool="markdown-box"]`)).toBeFocused();
  await expect(page.locator(`${RAIL} [data-tool="line"]`)).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(slot(page, "more")).toBeFocused();
  await slot(page, "frame").click();
  await dragOnCanvas(page);
  await expect.poll(async () => (await persistedElements(page)).some((element) => element.type === "frame")).toBe(true);
});

test("on a short window the tools shrink instead of being cut off", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 530 });
  await openCanvas(page);
  const list = page.locator(`${DOCK} .sketchizi-tool-sidebar-list`);
  expect(await list.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  expect((await slot(page, "more").boundingBox()).height).toBeGreaterThanOrEqual(30);
});

test("a stamp takes the color chosen before or after it is placed, and that color stays for the next one", async ({ page }) => {
  await openCanvas(page);
  await pickChild(page, false, "review", "stamp-number");
  const bar = page.locator(".sketchizi-tool-options-dock.is-open");
  await bar.getByRole("button", { name: "Stamp color" }).click();
  await bar.getByRole("button", { name: "Green stamp" }).click();
  await page.mouse.click(620, 320);
  await page.mouse.click(720, 320);
  const badges = async () => (await persistedElements(page)).filter((element) => element.type === "rectangle").map((element) => element.backgroundColor);
  await expect.poll(badges).toEqual(["#2f9e44", "#2f9e44"]);

  await page.keyboard.press("v");
  await page.mouse.click(610, 310);
  await bar.getByRole("button", { name: "Stamp color" }).click();
  await expect(bar.getByRole("button", { name: "Green stamp" })).toHaveAttribute("aria-pressed", "true");
  await expect(bar.getByRole("button", { name: "Align & Arrange" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Red stamp" }).click();
  await expect.poll(badges).toEqual(["#e03131", "#2f9e44"]);
  const digits = (await persistedElements(page)).filter((element) => element.type === "text");
  expect(digits.map((element) => [element.text, element.strokeColor])).toEqual([["1", "#ffffff"], ["2", "#ffffff"]]);
  await page.keyboard.press("Control+z");
  await expect.poll(badges).toEqual(["#2f9e44", "#2f9e44"]);

  await page.reload();
  await expect(page.locator(DOCK)).toBeVisible();
  await openRail(page, false, "review");
  await expect(page.locator(`${RAIL} [data-tool="stamp-number"] path`)).toHaveAttribute("stroke", "#e03131");
});

test("P takes the pen used last, also after a reload; Alt+Shift+P is the Pencil", async ({ page }) => {
  await openCanvas(page);
  await page.keyboard.press("p"); // nothing chosen yet: the Mouse Pen
  await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Mouse Pen/);
  await openRail(page, false, "freehand");
  await expect(page.locator(`${RAIL} [data-tool="mouse-pen"] .sketchizi-tool-sidebar-key`)).toHaveText("P");
  await expect(page.locator(`${RAIL} [data-tool="pen"] .sketchizi-tool-sidebar-key`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.keyboard.press("p");
  await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Mouse Pen/);
  await page.reload();
  await expect(async () => { // a key pressed before the canvas is ready does nothing
    await page.keyboard.press("p");
    await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Mouse Pen/, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.press("Alt+Shift+P");
  await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Pencil/);
  await page.reload();
  await expect(async () => { // a key pressed before the canvas is ready does nothing
    await page.keyboard.press("p");
    await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Pencil/, { timeout: 500 });
  }).toPass({ timeout: 20_000 });
});

test("a pinned Pencil stays the Pencil while the Mouse Pen is the pen used last, and the other way round", async ({ page }) => {
  await openCanvas(page);
  await openRail(page, false, "freehand");
  for (const id of ["pen", "mouse-pen"]) await page.locator(`${RAIL} [data-tool="${id}"]`).click({ button: "right" });
  await page.keyboard.press("Escape");
  const inMenu = async (id) => {
    await openRail(page, false, "freehand");
    await expect(page.locator(`${RAIL} [aria-pressed="true"]`)).toHaveAttribute("data-tool", id);
    await page.keyboard.press("Escape");
  };
  const pencil = slot(page, "pin:pen"), mousePen = slot(page, "pin:mouse-pen");
  for (let round = 0; round < 2; round += 1) {
    await expect(pencil).toHaveAttribute("aria-label", /^Fine Pencil \(pinned/);
    await expect(mousePen).toHaveAttribute("aria-label", /^Mouse Pen \(pinned/);
    await pencil.click();
    await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Pencil/);
    await inMenu("pen");
    await mousePen.click();
    await expect(page.locator(PILL)).toHaveAttribute("aria-label", /Mouse Pen/);
    await inMenu("mouse-pen");
  }
});

for (const [when, selector] of [["the dock appears", ".sketchizi-tool-sidebar"], ["the canvas is drawn", ".excalidraw canvas.interactive"]]) test(`a tool key pressed the moment ${when} is not lost while the page finishes loading`, async ({ page }) => {
  await page.addInitScript((shown) => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector(shown) || !document.querySelector(".sketchizi-tool-sidebar")) return;
      watch.disconnect();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", bubbles: true, cancelable: true }));
    });
    watch.observe(document, { subtree: true, childList: true });
  }, selector);
  await openCanvas(page);
  await page.waitForTimeout(1200); // the canvas took the tool back within a quarter of a second
  await expect(page.getByRole("toolbar", { name: "Pen options" })).toBeVisible();
});

test("the steadiness of the Mouse Pen is the user's to set, changes the line, and is remembered", async ({ page }) => {
  await openCanvas(page);
  await pickChild(page, false, "freehand", "pen");
  const button = page.getByRole("button", { name: /^Steadiness/ });
  await expect(page.getByRole("toolbar", { name: "Pen options" })).toBeVisible();
  await expect(button).toHaveCount(0); // it means nothing for the Pencil
  await pickChild(page, false, "freehand", "mouse-pen");
  await expect(button).toHaveAccessibleName("Steadiness: 50%");
  const setTo = async (key, value) => {
    await button.click();
    await page.getByRole("slider", { name: "Steadiness" }).press(key);
    await expect(button).toHaveAccessibleName(`Steadiness: ${value}%`);
    await page.keyboard.press("Escape");
  };
  const zigzag = async (y) => {
    await page.mouse.move(400, y);
    await page.mouse.down();
    for (let i = 1; i <= 60; i += 1) await page.mouse.move(400 + i * 6, y + (i % 4 < 2 ? 5 : -5));
    await page.mouse.up();
  };
  await setTo("Home", 0); await zigzag(250);
  await setTo("End", 100); await zigzag(450);
  const lines = await expect.poll(async () => (await persistedElements(page)).filter((e) => e.type === "freedraw").length, { timeout: 15_000 }).toBeGreaterThan(1)
    .then(async () => (await persistedElements(page)).filter((e) => e.type === "freedraw").sort((a, b) => a.y - b.y));
  const shake = (line) => { const ys = line.points.slice(26, -26).map((point) => point[1]); return Math.max(...ys) - Math.min(...ys); };
  expect(shake(lines[0])).toBeGreaterThan(shake(lines.at(-1)) * 2);
  await page.reload();
  await expect(page.locator(DOCK)).toBeVisible();
  await page.keyboard.press("p");
  await expect(button).toHaveAccessibleName("Steadiness: 100%");
});
