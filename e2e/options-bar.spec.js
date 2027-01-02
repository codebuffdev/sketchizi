import { expect, test } from "@playwright/test";

/** The bar of what is selected: one colour circle, the few things that are changed often, and the rest behind three dots. */
const BAR = ".sketchizi-tool-options-dock.is-open";
const bar = (page) => page.locator(BAR);
const button = (page, name) => bar(page).getByRole("button", { name, exact: true });
const canvas = (page) => page.evaluate(() => window.__skApp.scene.getNonDeletedElements().map((e) => ({ ...e })));
const of = async (page, type) => (await canvas(page)).filter((e) => e.type === type);

async function open(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const node = document.querySelector(".excalidraw");
    let fiber = node[Object.keys(node).find((key) => key.startsWith("__reactFiber$"))];
    while (fiber) { if (fiber.stateNode?.scene && fiber.stateNode.state?.zoom) break; fiber = fiber.return; }
    window.__skApp = fiber.stateNode;
  });
}
async function drag(page, key, from, to) {
  await page.keyboard.press(key);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
}

test("a box becomes a circle with its words and its arrow; one undo brings the box back", async ({ page }) => {
  await open(page);
  await drag(page, "r", [820, 250], [1000, 350]);
  await page.keyboard.press("Escape");
  await drag(page, "r", [420, 250], [560, 320]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Load balancer");
  await page.keyboard.press("Escape");
  await drag(page, "a", [562, 285], [818, 300]);
  await expect.poll(async () => (await of(page, "arrow"))[0]?.startBinding?.elementId).toBeTruthy();
  await page.keyboard.press("Escape");
  await page.mouse.click(428, 258);
  const before = (await of(page, "rectangle")).find((e) => e.x < 600);
  await button(page, "Ellipse").click();
  await expect.poll(async () => (await of(page, "ellipse")).length).toBe(1);
  await expect(button(page, "Ellipse")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(300);
  const [circle] = await of(page, "ellipse"), [words] = await of(page, "text"), [arrow] = await of(page, "arrow");
  expect(circle.id).toBe(before.id);
  expect(words.containerId).toBe(circle.id);
  // The words fit inside the curve.
  const reach = ((words.width / 2) / (circle.width / 2)) ** 2 + ((words.height / 2) / (circle.height / 2)) ** 2;
  expect(reach).toBeLessThan(1);
  expect(Math.abs(words.x + words.width / 2 - circle.x - circle.width / 2)).toBeLessThan(2);
  // The arrow begins at the curve, not at the corner box that is gone.
  expect(arrow.startBinding.elementId).toBe(circle.id);
  const cx = circle.x + circle.width / 2, cy = circle.y + circle.height / 2;
  const away = Math.hypot((arrow.x + arrow.points[0][0] - cx) / (circle.width / 2), (arrow.y + arrow.points[0][1] - cy) / (circle.height / 2));
  expect(away).toBeGreaterThan(0.95); expect(away).toBeLessThan(1.2);

  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await of(page, "ellipse")).length).toBe(0);
  const back = (await of(page, "rectangle")).find((e) => e.id === before.id);
  expect(Math.abs(back.width - before.width)).toBeLessThan(1);
  await button(page, "Diamond").click();
  await expect.poll(async () => (await of(page, "diamond")).length).toBe(1);
  await button(page, "Rounded box").click();
  await expect.poll(async () => Boolean((await of(page, "rectangle")).find((e) => e.id === before.id)?.roundness)).toBe(true);
});

test("the colours stay open while you try them; line, fill and opacity are in one place", async ({ page }) => {
  await open(page);
  await drag(page, "r", [420, 250], [560, 320]);
  expect(await bar(page).locator(".sk-opt-swatch").count()).toBe(0);
  await button(page, "Line and fill color").click();
  await button(page, "Red stroke").click();
  await button(page, "Green stroke").click();
  await button(page, "Fill").click();
  await button(page, "Orange fill").click();
  const slider = bar(page).getByRole("slider", { name: "Opacity" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect.poll(async () => { const [e] = await of(page, "rectangle"); return [e.strokeColor, e.backgroundColor, e.opacity]; }).toEqual(["#3a9663", "#d9820b", 0]);
  await page.keyboard.press("Escape");
  await expect(bar(page).locator(".sk-opt-panel")).toHaveCount(0);
  await expect(bar(page)).toBeVisible(); // Escape closed the colours only
});

test("an arrow: its way and its heads; a text: what was in the long bar is behind the dots; Delete takes either away", async ({ page }) => {
  await open(page);
  await drag(page, "a", [420, 250], [700, 420]);
  await button(page, "Elbow").click();
  await expect.poll(async () => (await of(page, "arrow"))[0].elbowed).toBe(true);
  await button(page, "More style options").click();
  await bar(page).getByRole("group", { name: "Elbow corners" }).getByRole("button", { name: "Round" }).click();
  await expect(button(page, "Elbow")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Straight").click();
  await button(page, "Arrowheads: none to arrow").click();
  await button(page, "Start arrowhead: Arrow").click();
  await expect.poll(async () => (await of(page, "arrow"))[0].startArrowhead).toBe("arrow");
  await button(page, "Delete").click();
  await expect.poll(async () => (await canvas(page)).length).toBe(0);

  await page.keyboard.press("t");
  await page.mouse.click(520, 380);
  await page.keyboard.type("hello there");
  await button(page, "More style options").click();
  await button(page, "UPPERCASE").click();
  await button(page, "Strikethrough").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await of(page, "text"))[0]?.text).toBe("HELLO THERE");
  await page.mouse.click(540, 380);
  await button(page, "Delete").click();
  await expect.poll(async () => (await canvas(page)).length).toBe(0);
  await page.keyboard.press("t");
  await page.mouse.click(520, 480);
  await page.keyboard.type("still being written");
  await button(page, "Delete").click();
  await expect.poll(async () => (await canvas(page)).length).toBe(0);
});
