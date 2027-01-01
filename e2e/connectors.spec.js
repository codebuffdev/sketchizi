import { expect, test } from "@playwright/test";

/** Arrows as connectors: drawn from inside a box into another, and met on the side that faces the other end. */
const drag = async (page, a, b, c, d) => { await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150); };
const press = async (page, ...keys) => { for (const key of keys) await page.keyboard.press(key); };
const arrow = (page) => page.evaluate(() => {
  if (!window.__skApp) {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber && !window.__skApp) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) window.__skApp = fiber.stateNode; fiber = fiber.return; }
  }
  const all = window.__skApp.scene.getNonDeletedElements(), a = all.find((e) => e.type === "arrow" || e.type === "line");
  return a && { from: a.startBinding?.side, to: a.endBinding?.side, slope: Math.round(a.points.at(-1)[1]), start: [Math.round(a.x), Math.round(a.y)], end: [Math.round(a.x + a.points.at(-1)[0]), Math.round(a.y + a.points.at(-1)[1])] };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await press(page, "Escape", "r"); await drag(page, 500, 330, 640, 430);
  await press(page, "Escape", "r"); await page.keyboard.down("Control"); await drag(page, 900, 340, 1040, 440); await page.keyboard.up("Control");
  await press(page, "Escape");
});

for (const [name, key] of [["arrow", "a"], ["line", "l"]]) {
  test(`an ${name} from the inside of one box to the inside of another joins them, level; it follows round and back`, async ({ page }) => {
    await press(page, key); await drag(page, 575, 385, 965, 395);
    await expect(page.locator(".sk-arrow-badge")).toHaveCount(0);
    await press(page, "Escape");
    await expect.poll(async () => { const a = await arrow(page); return a && [a.from, a.to, a.slope]; }).toEqual(["right", "left", 0]);
    const drawn = await arrow(page);
    await press(page, "Shift+Alt+V"); await page.mouse.click(1200, 760);
    await drag(page, 1040, 420, 640, 720); // the right box, by its edge, to below the left one
    await expect.poll(async () => { const a = await arrow(page); return [a.from, a.to]; }).toEqual(["bottom", "top"]);
    await press(page, "Control+z");
    await expect.poll(() => arrow(page)).toEqual(drawn);
  });
}

test("icons from the library are joined like boxes, and the arrow comes out under the name", async ({ page }) => {
  await press(page, "Control+a", "Delete", "/");
  await expect(page.locator(".icon-lib")).toBeVisible();
  for (const name of ["Database", "Server"]) {
    await page.getByLabel("Search icons").fill(name);
    // The packs arrive a moment after the library first opens; until then only the built-in parts are listed.
    await expect(page.locator(".icon-lib-heading h3").first()).toHaveText("Basic");
    await page.getByRole("button", { name: `Add ${name} to canvas`, exact: true }).first().click();
    await page.waitForTimeout(500);
  }
  await press(page, "Escape", "Escape");
  await arrow(page); // finds the app
  const icons = () => page.evaluate(() => {
    const { state, scene } = window.__skApp;
    return scene.getNonDeletedElements().filter((e) => e.type === "image").map((e) => ({ x: e.x + 32 + state.scrollX, y: e.y + 32 + state.scrollY + state.offsetTop }));
  });
  await expect.poll(async () => (await icons()).length).toBe(2);
  await press(page, "Shift+Alt+V"); await page.mouse.click(1300, 150);
  const [a, b] = await icons();
  await press(page, "a"); await drag(page, a.x, a.y, b.x, b.y);
  await expect.poll(async () => { const c = await arrow(page); return c && [c.from, c.to, c.slope]; }).toEqual(["right", "left", 0]);
  await press(page, "Escape", "Escape", "Shift+Alt+V"); await page.mouse.click(1300, 150);
  await drag(page, b.x, b.y, a.x, a.y - 220);
  await expect.poll(async () => { const c = await arrow(page); return [c.from, c.to]; }).toEqual(["top", "bottom"]);
  const gap = await page.evaluate(() => {
    const all = window.__skApp.scene.getNonDeletedElements(), c = all.find((e) => e.type === "arrow");
    const name = all.filter((e) => e.type === "text").sort((p, q) => p.y - q.y)[0];
    return c.y + c.points.at(-1)[1] - (name.y + name.height);
  });
  expect(gap).toBeGreaterThan(3);
  expect(gap).toBeLessThan(10);
});

for (const kind of ["triangle", "hexagon"]) {
  test(`a ${kind} is joined on its outline, and the arrow follows it, also after a reload`, async ({ page }) => {
    await arrow(page); // finds the app
    await page.evaluate((shape) => window.__skApp.setActiveTool({ type: "custom", customType: `sketchizi-shape-${shape}` }), kind);
    await page.waitForTimeout(400);
    await page.keyboard.down("Control"); await drag(page, 500, 560, 640, 680); await page.keyboard.up("Control");
    await press(page, "Escape", "Escape", "a"); await drag(page, 570, 630, 960, 390);
    const state = () => page.evaluate((shape) => {
      const all = window.__skApp.scene.getNonDeletedElements(), c = all.find((e) => e.type === "arrow"), s = all.find((e) => e.customData?.presetShape === shape);
      const own = c?.customData?.connectorBinding?.start;
      if (!own) return null;
      const xs = s.points.map((p) => s.x + p[0]), ys = s.points.map((p) => s.y + p[1]);
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      return { joined: own.elementId === s.id, side: own.side, other: Boolean(c.endBinding), at: [(c.x - left) / s.width, (c.y - top) / s.height].map((v) => Math.round(v * 100) / 100) };
    }, kind);
    const right = { joined: true, side: "right", other: true, at: [kind === "triangle" ? 0.75 : 1, 0.5] };
    const above = { joined: true, side: "top", other: true, at: [0.5, 0] };
    await expect.poll(async () => { const s = await state(); return s && [s.joined, s.other]; }).toEqual([true, true]);
    await press(page, "Escape", "Escape", "Shift+Alt+V"); await page.mouse.click(1300, 780);
    await drag(page, 570, 680, 970, 720); // by its lower edge, to below the right box
    await expect.poll(state).toEqual(above);
    await page.waitForTimeout(2000);
    await page.reload();
    await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await arrow(page);
    await expect.poll(state).toEqual(above);
    await page.mouse.click(1300, 780);
    await drag(page, 970, 720, 570, 450);
    await expect.poll(state).toEqual(right);
  });
}

test("a triangle and a box with an arrow between them are aligned by their edges, and the arrow follows", async ({ page }) => {
  await press(page, "Control+a", "Delete");
  await press(page, "Escape", "r"); await drag(page, 500, 330, 640, 430);
  await press(page, "Escape");
  await arrow(page); // finds the app
  await page.evaluate(() => window.__skApp.setActiveTool({ type: "custom", customType: "sketchizi-shape-triangle" }));
  await page.waitForTimeout(400);
  await page.keyboard.down("Control"); await drag(page, 900, 480, 1040, 620); await page.keyboard.up("Control");
  await press(page, "Escape", "a"); await drag(page, 575, 385, 970, 585);
  await press(page, "Escape", "Shift+Alt+V", "Control+a");
  await page.getByRole("button", { name: "Align & Arrange" }).click();
  await page.getByRole("button", { name: "Align top" }).or(page.getByRole("radio", { name: "Align top" })).click();
  const seen = () => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => {
    const ys = e.points?.map((point) => point[1]) || [0];
    return { type: e.type, top: Math.round(e.y + Math.min(...ys)), end: e.points && [e.x + e.points.at(-1)[0], e.y + e.points.at(-1)[1]], x: e.x, y: e.y, height: e.height };
  }));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tri.png` });
  await expect.poll(async () => { const all = await seen(), at = (type) => all.find((e) => e.type === type); return at("line").top - at("rectangle").top; }).toBe(0);
  const all = await seen(), triangle = all.find((e) => e.type === "line"), tip = all.find((e) => e.type === "arrow").end;
  expect(tip[1]).toBeGreaterThan(triangle.top - 8);
  expect(tip[1]).toBeLessThan(triangle.top + triangle.height + 8);
});

test("an arrow ends at the very spot of a pasted screenshot it was put on, and stays there when the picture moves", async ({ page }) => {
  await press(page, "Control+a", "Delete");
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 900, height: 60 }), pen = canvas.getContext("2d");
    pen.fillStyle = "#223"; pen.fillRect(0, 0, 900, 60); pen.fillStyle = "#fff"; pen.fillRect(660, 15, 30, 30);
    const data = new DataTransfer();
    data.items.add(new File([await new Promise((done) => canvas.toBlob(done, "image/png"))], "strip.png", { type: "image/png" }));
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await arrow(page); // finds the app
  const picture = () => page.evaluate(() => {
    const { state, scene } = window.__skApp, e = scene.getNonDeletedElements().find((one) => one.type === "image");
    return e && { x: e.x + state.scrollX + state.offsetLeft, y: e.y + state.scrollY + state.offsetTop, width: e.width, height: e.height };
  });
  await expect.poll(async () => Boolean(await picture())).toBe(true);
  await page.waitForTimeout(300);
  const at = await picture(), spot = { x: at.x + at.width * 0.75, y: at.y + at.height / 2 };
  // Where the tip stands in the picture, in shares of it, and on the screen.
  const tip = () => page.evaluate(() => {
    const { state, scene } = window.__skApp, all = scene.getNonDeletedElements(), a = all.find((one) => one.type === "arrow"), e = all.find((one) => one.type === "image");
    const x = a.x + a.points.at(-1)[0], y = a.y + a.points.at(-1)[1];
    return { share: [(x - e.x) / e.width, (y - e.y) / e.height].map((v) => Math.round(v * 50) / 50), x: x + state.scrollX + state.offsetLeft, y: y + state.scrollY + state.offsetTop, bound: a.endBinding?.elementId === e.id };
  });
  await press(page, "Escape", "a"); await drag(page, spot.x - 260, spot.y - 220, spot.x, spot.y);
  await expect.poll(async () => (await tip()).bound).toBe(true);

  expect(Math.hypot((await tip()).x - spot.x, (await tip()).y - spot.y)).toBeLessThan(3);
  const share = (await tip()).share;
  await press(page, "Escape", "Shift+Alt+V"); await page.mouse.click(1300, 820);
  await page.mouse.move(at.x + 60, at.y + 30); await page.mouse.down(); await page.mouse.move(at.x + 120, at.y + 150, { steps: 6 });
  expect((await tip()).share, "also while it is dragged").toEqual(share);
  await page.mouse.up();
  await page.waitForTimeout(1200);
  expect((await tip()).share).toEqual(share);
  expect((await picture()).y).toBeGreaterThan(at.y + 80);
  await page.reload();
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await arrow(page);
  expect(await tip()).toMatchObject({ share, bound: true });
});

const items = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => {
  const mirror = e.customData?.connectorBinding || {}, hold = (which) => (e[`${which}Binding`] || mirror[which])?.elementId || null, last = e.points?.at(-1) || [0, 0];
  return { id: e.id, type: e.type, kind: e.customData?.presetShape, start: [Math.round(e.x), Math.round(e.y)], end: [Math.round(e.x + last[0]), Math.round(e.y + last[1])], from: hold("start"), to: hold("end"),
    square: !e.points || e.points.every(([x, y], i) => !i || Math.abs(x - e.points[i - 1][0]) < 0.1 || Math.abs(y - e.points[i - 1][1]) < 0.1), elbowed: Boolean(e.elbowed) };
}));
const select = async (page, ids) => {
  await page.evaluate((ids) => window.__skApp.api.updateScene({ appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])) } }), ids);
  await expect.poll(() => page.evaluate(() => Object.keys(window.__skApp.state.selectedElementIds).length)).toBe(ids.length);
  await page.waitForTimeout(150);
};
const empty = async (page) => { await arrow(page); await press(page, "Control+a", "Delete"); await expect.poll(async () => (await items(page)).length).toBe(0); };

for (const elbow of [false, true]) {
  test(`${elbow ? "an elbow arrow" : "an arrow"} holds on to a line and to another arrow, and follows them`, async ({ page }) => {
    await empty(page);
    await press(page, "l"); await drag(page, 700, 250, 700, 550); await press(page, "Escape");
    await press(page, "a");
    if (elbow) { await page.evaluate(() => window.__skApp.api.updateScene({ appState: { currentItemArrowType: "elbow", currentItemLineGeometry: "elbow" } })); await page.waitForTimeout(150); }
    await drag(page, 400, 300, 696, 360); await press(page, "Escape");
    await expect.poll(async () => (await items(page))[1]?.to).toBe((await items(page))[0].id);
    const [line, first] = await items(page);
    expect([first.elbowed, first.end[0]]).toEqual([elbow, line.start[0]]);
    await select(page, [line.id]);
    for (let n = 0; n < 6; n += 1) await press(page, "Shift+ArrowRight");
    const moved = (await items(page))[0].start[0] - line.start[0];
    expect(moved).toBeGreaterThan(5);
    await expect.poll(async () => { const now = (await items(page))[1]; return [now.end[0] - first.end[0], now.start, elbow ? now.square : true]; }).toEqual([moved, first.start, true]);
    // Quick steps can be one in the history: back until the line is where it was, no further.
    await expect.poll(async () => { if ((await items(page))[0].start[0] !== line.start[0]) await press(page, "Control+z"); return (await items(page))[0].start; }).toEqual(line.start);
    await expect.poll(async () => (await items(page))[1].end).toEqual(first.end);
    if (elbow) return;
    await press(page, "Escape", "Escape", "a"); await drag(page, 480, 560, 540, 330); await press(page, "Escape");
    await expect.poll(async () => (await items(page))[2]?.to).toBe(first.id);
  });
}

test("the other shapes of the dock hold arrows too: cloud, drum, person, funnel", async ({ page }) => {
  for (const [kind, x, lead] of [["cloud", 880, "line"], ["cylinder", 880, "line"], ["person", 930, "line"], ["funnel", 940, "line"]]) {
    await empty(page);
    await press(page, "r"); await drag(page, 400, 330, 540, 430); await press(page, "Escape");
    await page.evaluate((kind) => window.__skApp.setActiveTool({ type: "custom", customType: `sketchizi-shape-${kind}` }), kind);
    await page.waitForTimeout(80); // the app takes up the tool in its next frames; no hand is faster than that
    await drag(page, 860, 300, 1020, 460); await press(page, "Escape", "Escape");
    await press(page, "a"); await drag(page, 470, 380, x, 380); await press(page, "Escape");
    await expect.poll(async () => { const all = await items(page), one = all.find((e) => e.type === "arrow"); return [all.find((e) => e.id === one?.from)?.type, all.find((e) => e.id === one?.to)?.type]; }, kind).toEqual(["rectangle", lead]);
    const before = await items(page), one = before.find((e) => e.type === "arrow");
    await select(page, before.filter((e) => !["arrow", "rectangle"].includes(e.type)).map((e) => e.id));
    for (let n = 0; n < 8; n += 1) await press(page, "Shift+ArrowUp");
    await expect.poll(async () => (await items(page)).find((e) => e.id === one.id).end[1], kind).toBeLessThan(one.end[1]);
  }
});
