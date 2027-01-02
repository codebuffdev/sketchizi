import { test, expect } from "@playwright/test";

for (const theme of ["dark", "light"]) {
  test(`Canvas Style (${theme}): Blank turns the pattern off, a pattern turns it on, and snap is a visible switch`, async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem("diagram-app-theme", value);
      localStorage.setItem("sketchizi-grid-enabled", "true");
    }, theme);
    await page.goto("/?editor=1");
    await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
    await page.getByRole("button", { name: "View options" }).click();
    const panel = page.getByRole("dialog", { name: "View" });
    const pattern = (name) => panel.getByRole("button", { name });
    const shown = page.locator(".sketchizi-grid-spotlight.is-grid-enabled");
    await expect(shown).toHaveCount(1);

    await pattern(/^Blank/).click();
    await expect(shown).toHaveCount(0);
    await expect(pattern(/^Blank/)).toHaveAttribute("aria-pressed", "true");
    await pattern(/^Dot Grid/).click();
    await expect(shown).toHaveClass(/is-dots-style/);
    await expect(panel.getByRole("group", { name: "Canvas patterns" }).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(pattern(/^Dot Grid/)).toHaveAttribute("aria-pressed", "true");

    // Every picture shows its pattern, in a colour that differs from the page behind it.
    const seen = await panel.locator(".ob-pattern svg").evaluateAll((all) => all.map((svg) => {
      const page = getComputedStyle(svg.querySelector(".csp-thumb-bg")).fill;
      const marks = [...svg.querySelectorAll("g :is(path, circle)")];
      return marks.filter((mark) => { const style = getComputedStyle(mark); return ![page, "none"].includes(mark.tagName === "circle" ? style.fill : style.stroke); }).length;
    }));
    expect(seen[0]).toBe(0);
    expect(seen.slice(1).every((count) => count > 0), String(seen)).toBe(true);

    const snap = panel.getByRole("switch", { name: /Snap to grid/ });
    const track = () => snap.locator("i").evaluate((node) => getComputedStyle(node).backgroundColor);
    const off = await track();
    expect(off).not.toBe("rgba(0, 0, 0, 0)"); // the track can be seen, not only its knob
    await snap.click();
    await expect(snap).toHaveAttribute("aria-checked", "true");
    await expect.poll(track).not.toBe(off);

    const right = (selector) => panel.locator(selector).evaluate((node) => Math.round(node.getBoundingClientRect().right));
    expect(await right(".ska-hex")).toBeLessThanOrEqual(await right(".ob-patterns"));
    // Everything fits: no name is cut off and the panel does not scroll.
    expect(await panel.evaluate((node) => [node, ...node.querySelectorAll(".ob-pattern")]
      .filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => `${part.textContent}: ${part.scrollWidth} in ${part.clientWidth}`))).toEqual([]);
  });
}

const newCanvas = async (page) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(".canvas-tabs-create-option", { hasText: "Infinity" }).click();
  const cards = page.getByRole("region", { name: "What are you drawing?" });
  await expect(cards).toBeVisible();
  return cards;
};

test("a new canvas asks what is drawn, offers the templates, and keeps the background that was chosen", async ({ page }) => {
  const cards = await newCanvas(page);
  await cards.getByRole("button", { name: "Dots", exact: true }).click();
  await cards.getByRole("button", { name: "Browse all templates" }).click();
  await expect(cards).toHaveCount(0);
  const templates = page.getByRole("heading", { name: "Templates", exact: true });
  await expect(templates).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(templates).toHaveCount(0);
  await expect(page.locator(".sketchizi-grid-spotlight.is-grid-enabled.is-dots-style")).toHaveCount(1);
});

test("a card puts its drawing on this canvas, and drawing sends the cards away", async ({ page }) => {
  let cards = await newCanvas(page);
  await cards.getByRole("button", { name: /^Database/ }).click();
  await expect(cards).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2); // no third tab
  await expect(page.getByText("Database / ERD opened")).toBeVisible();
  cards = await newCanvas(page);
  await page.keyboard.press("r"); // no focus to win back first
  await expect(cards).toHaveCount(0);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 420, { steps: 5 }); await page.mouse.up();
  await expect(page.getByRole("toolbar", { name: /options$/ })).toBeVisible();
});

test("a first visit has dots that stay with the drawing, on a neutral dark", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-theme", "dark"));
  await page.goto("/?editor=1");
  const canvas = page.locator(".excalidraw canvas.interactive");
  await expect(canvas).toBeVisible();
  const layer = page.locator(".sketchizi-grid-spotlight.is-dots-style");
  await expect(layer).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => {
    const board = document.querySelector(".excalidraw canvas.static");
    return [...board.getContext("2d").getImageData(board.width / 2, board.height / 2, 1, 1).data.slice(0, 3)].join(" ");
  })).toBe("18 18 18");

  await page.keyboard.press("r");
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(700, 360, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await page.keyboard.press("h");
  // The same piece of canvas, shape and dots, looks the same after it was dragged somewhere else.
  const piece = (x, y) => page.screenshot({ clip: { x, y, width: 260, height: 160 } });
  await page.mouse.move(560, 280);
  await page.waitForTimeout(400);
  const before = await piece(540, 250);
  await page.mouse.down();
  await page.mouse.move(597, 303, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await piece(577, 273)).equals(before)).toBe(true);
});

test("every dot is the same at any zoom, and none lies on a filled shape, also while it is dragged", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diagram-app-theme", "light"));
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-grid-spotlight.is-dots-style .sketchizi-dots")).toBeVisible();
  await page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) break; fiber = fiber.return; }
    window.__skApp = fiber.stateNode;
    window.__skApp.api.updateScene({ appState: { zoom: { value: 0.83 }, scrollX: 7.3, scrollY: 11.9 }, elements: [{ id: "box", type: "rectangle", x: 600, y: 300, width: 300, height: 200, angle: 0, strokeColor: "#1e1e1e",
      backgroundColor: "#a5d8ff", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false }] });
  });
  // Dots in a piece of the pattern: their sizes, and how many there are.
  const dots = (sx, sy, width, height) => page.evaluate(([sx, sy, width, height]) => {
    const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = window.__skApp.state;
    const board = document.querySelector(".sketchizi-dots"), at = board.getBoundingClientRect();
    const data = board.getContext("2d").getImageData((sx + scrollX) * zoom.value + offsetLeft - at.left, (sy + scrollY) * zoom.value + offsetTop - at.top, width, height).data;
    const inked = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 0;
    const sizes = new Set(); let count = 0;
    for (let y = 2; y < height - 4; y += 1) for (let x = 2; x < width - 4; x += 1) if (inked(x, y) && !inked(x - 1, y) && !inked(x, y - 1)) {
      let [w, h] = [1, 1]; while (inked(x + w, y)) w += 1; while (inked(x, y + h)) h += 1;
      sizes.add(`${w}x${h}`); count += 1;
    }
    return { sizes: [...sizes], count };
  }, [sx, sy, width, height]);
  await page.waitForTimeout(300);
  const open = await dots(200, 600, 200, 150);
  expect(open.sizes).toEqual(["2x2"]);
  expect(open.count).toBeGreaterThan(120);
  expect((await dots(610, 310, 220, 140)).count).toBe(0);

  const at = await page.evaluate(() => { const s = window.__skApp.state; return [(750 + s.scrollX) * s.zoom.value + s.offsetLeft, (400 + s.scrollY) * s.zoom.value + s.offsetTop]; });
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] + 200, at[1] + 130, { steps: 6 });
  await page.waitForTimeout(200);
  const box = await page.evaluate(() => { const { x, y } = window.__skApp.scene.getNonDeletedElements()[0]; return [x, y]; });
  expect(box[0]).toBeGreaterThan(750);
  expect((await dots(box[0] + 10, box[1] + 10, 220, 140)).count).toBe(0);
  expect((await dots(610, 310, 110, 80)).count).toBeGreaterThan(20); // back where the shape was
  await page.mouse.up();
});

const element = (id, x, y, width, height, more = {}) => ({ id, type: "rectangle", x, y, width, height, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0,
  opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: id.length * 7 + x, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more });
const openLines = async (page, style, view, elements) => {
  await page.addInitScript((style) => { localStorage.setItem("diagram-app-theme", "light"); localStorage.setItem("sketchizi-grid-enabled", "true"); localStorage.setItem("sketchizi-grid-style", style); }, style);
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "View options" }).click();
  await page.getByRole("dialog", { name: "View" }).getByRole("button", { name: style === "local" ? /^Local Focus/ : /^Focus Grid/ }).click();
  await page.keyboard.press("Escape");
  await page.evaluate(([view, elements]) => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) break; fiber = fiber.return; }
    window.__skApp = fiber.stateNode;
    window.__skApp.api.updateScene({ appState: { scrollX: view.x, scrollY: view.y, zoom: { value: view.zoom } }, elements });
  }, [view, elements]);
  await page.waitForTimeout(400);
  // Upright lines of a board across one row of the canvas, in canvas units, with how strong and how wide each is.
  return (board, x1, x2, y) => page.evaluate(([board, x1, x2, y]) => {
    const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = window.__skApp.state;
    const node = document.querySelector(board), at = node.getBoundingClientRect();
    const px = (x) => (x + scrollX) * zoom.value + offsetLeft - at.left, row = Math.round((y + scrollY) * zoom.value + offsetTop - at.top);
    const from = Math.round(px(x1)), width = Math.round(px(x2)) - from, data = node.getContext("2d").getImageData(from, row, width, 1).data;
    const lines = [];
    for (let i = 0; i < width; i += 1) if (data[i * 4 + 3] > 8) {
      let wide = 1; while (data[(i + wide) * 4 + 3] > 8) wide += 1;
      lines.push({ at: (from + i - px(0)) / zoom.value, alpha: data[i * 4 + 3], wide }); i += wide;
    }
    return lines;
  }, [board, x1, x2, y]);
};

for (const zoom of [0.83, 1, 1.7]) test(`Focus (${zoom}): sharp lines on the canvas's own steps, none on a filled shape`, async ({ page }) => {
  const read = await openLines(page, "focus", { x: 7.3, y: 11.9, zoom }, [element("box", 300, 200, 160, 96, { backgroundColor: "#a5d8ff" })]);
  for (const [board, step] of [[".sketchizi-lines", 64], [".sketchizi-lines-fine", 16]]) {
    const lines = await read(board, 105, 290, 232 + 4);
    expect(lines.length).toBeGreaterThanOrEqual(Math.floor(185 / step));
    for (const line of lines) {
      expect(line.wide).toBe(1);
      expect(Math.abs(line.at - Math.round(line.at / step) * step) * zoom).toBeLessThanOrEqual(1.01);
    }
  }
  expect(await read(".sketchizi-lines-fine", 306, 454, 236)).toEqual([]);
  const mask = await page.locator(".sketchizi-lines-detail").evaluate((node) => getComputedStyle(node).maskImage);
  expect(mask).toContain("radial-gradient");
});

test("Local: small squares hug what is drawn, go along when it is dragged, do not change when it is selected, and leave with it", async ({ page }) => {
  const read = await openLines(page, "local", { x: 0, y: 0, zoom: 1 }, [element("one", 320, 240, 160, 96)]);
  const fine = (x1, x2, y = 284) => read(".sketchizi-lines-fine", x1, x2, y);
  const near = await fine(325, 475);
  expect(near.length).toBeGreaterThanOrEqual(8);
  expect(near.every((line) => line.alpha > 240)).toBe(true);
  expect(await fine(700, 900)).toEqual([]);
  expect((await read(".sketchizi-lines", 700, 900, 284)).length).toBe(4); // the wide ones are everywhere
  const edge = (await fine(485, 680)).map((line) => line.alpha);
  expect(edge).toEqual([...edge].sort((a, b) => b - a)); // it only ever gets weaker on the way out
  expect(edge.some((alpha) => alpha > 60 && alpha < 190)).toBe(true);

  const before = await fine(325, 680);
  const spot = await page.evaluate(() => { const s = window.__skApp.state; return [320 + s.offsetLeft, 290 + s.offsetTop]; });
  await page.mouse.click(...spot);
  await expect.poll(() => page.evaluate(() => Object.keys(window.__skApp.state.selectedElementIds).length)).toBe(1);
  await page.waitForTimeout(200);
  expect(await fine(325, 680)).toEqual(before);
  await page.mouse.move(...spot);
  await page.mouse.down();
  await page.mouse.move(spot[0] + 420, spot[1], { steps: 8 });
  await page.waitForTimeout(200);
  expect((await fine(760, 880)).length).toBeGreaterThan(5); // before letting go
  expect(await fine(320, 460)).toEqual([]);
  await page.mouse.up();
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await fine(700, 950)).length).toBe(0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await fine(760, 880)).length).toBeGreaterThan(5);
});
