import { expect, test } from "@playwright/test";

// Every key in "Keyboard shortcuts" is pressed here, and does what the list says.
test.beforeEach(async ({ page }) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible({ timeout: 20_000 });
  // The bar is there before the canvas listens to keys: under load the first key was lost.
  await expect(page.locator("canvas.excalidraw__canvas.interactive")).toBeVisible();
  await page.waitForTimeout(500);
});
const list = (page) => page.getByRole("dialog", { name: "Keyboard shortcuts" });
const add = async (page, kind) => {
  await page.getByRole("button", { name: "Create new tab" }).click();
  await page.locator(`.canvas-tabs-create-option--${kind}`).click();
};
const drag = async (page, from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 6 }); await page.mouse.up(); };
const inUse = (page) => page.locator(".sketchizi-tool-sidebar-button.is-active");

test("the list: a cap per key, a search, Escape and the same rows on a narrow window", async ({ page }) => {
  await page.keyboard.press("?");
  await expect(list(page)).toBeVisible();
  await expect(list(page).getByRole("textbox", { name: "Find a shortcut" })).toBeFocused();
  const save = list(page).locator(".keys-row", { has: page.getByText("Save", { exact: true }) });
  await expect(save.locator("kbd")).toHaveText(["Ctrl", "S"]);
  const clipped = () => list(page).locator(".keys-row dt").evaluateAll((all) => all.filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.textContent));
  const columns = () => list(page).locator(".keys-columns > div").evaluateAll((all) => new Set(all.map((node) => Math.round(node.getBoundingClientRect().left))).size);
  expect(await clipped()).toEqual([]);
  expect(await columns()).toBe(3);
  await page.setViewportSize({ width: 800, height: 700 });
  expect(await columns()).toBe(2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.type("focus");
  await expect(list(page).locator(".keys-row dt")).toHaveText(["Focus mode"]);
  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
});

test("the keys of every tool", async ({ page }) => {
  await page.keyboard.press("?");
  const every = (await list(page).locator(".keys-every .keys-row").evaluateAll((rows) => rows.map((row) => [row.querySelector("dt").textContent, [...row.querySelectorAll("kbd")].map((key) => key.textContent)])));
  const letters = (await list(page).getByRole("region", { name: "Tools" }).locator(".keys-row").evaluateAll((rows) => rows.map((row) => [row.querySelector("dt").textContent, [...row.querySelectorAll("kbd")].map((key) => key.textContent)]))).filter(([, keys]) => keys.length === 1 && /^[A-Z]$/.test(keys[0]));
  expect(every.length).toBeGreaterThan(30);
  expect(letters.length).toBe(15);
  await page.keyboard.press("Escape");
  const SLOT = { Select: /Select/, Lasso: /Lasso/, "Pan Canvas": /Pan Canvas/, Pen: /Pen/, Image: /Image/, Pencil: /Pencil/, Text: /Text/ };
  for (const [name, keys] of [...letters, ...every]) {
    if (["Templates", "Image", "Connector", "Markdown box"].includes(name)) continue; // below
    const last = keys.at(-1);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+Alt+V"); // from Select
    await page.keyboard.press(keys.length === 1 ? last.toLowerCase() : `Alt+Shift+${/\d/.test(last) ? `Digit${last}` : `Key${last}`}`);
    await expect(inUse(page), `${name} ${keys}`).toHaveAttribute("aria-label", SLOT[name] || new RegExp(name.split(" ")[0], "i"));
  }
});

test("lasso, templates, picture and the dock", async ({ page }) => {
  let choosers = 0;
  page.on("filechooser", () => { choosers += 1; });
  await page.keyboard.press("h");
  await page.keyboard.press("v");
  await expect(inUse(page)).toHaveAttribute("aria-label", /Select: Select/);
  await page.keyboard.press("v");
  await expect(inUse(page)).toHaveAttribute("aria-label", /Lasso/);
  await page.keyboard.press("v");
  await expect(inUse(page)).toHaveAttribute("aria-label", /Select: Select/);
  await page.keyboard.press("Alt+Shift+Digit9");
  await expect(page.locator(".templates-screen")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".templates-screen")).toHaveCount(0);
  await page.keyboard.press("i"); await expect.poll(() => choosers).toBe(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+Shift+KeyI"); await expect.poll(() => choosers).toBe(2);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+Shift+Digit3");
  await expect(inUse(page)).toHaveAttribute("aria-label", /Connector/);
  await page.keyboard.press("Alt+Shift+Digit2");
  await expect(inUse(page)).toHaveAttribute("aria-label", /Markdown/);
  await page.keyboard.press("Escape");
  await page.keyboard.press("\\");
  await expect(page.locator(".sketchizi-tool-sidebar.is-expanded")).toHaveCount(0);
  await page.keyboard.press("\\");
  await expect(page.locator(".sketchizi-tool-sidebar.is-expanded")).toHaveCount(1);
  await page.locator('[data-slot="more"]').click();
  await page.locator('.sketchizi-tool-sidebar-child[data-tool="table"]').click({ button: "right" });
  await page.keyboard.press("Escape");
  await expect(page.locator('.sketchizi-tool-sidebar-button.is-pinned')).toHaveCount(1);
});

test("everywhere, view and panels", async ({ page }) => {
  const zoom = page.locator(".ob-view-bar .ob-zoom");
  const search = page.getByRole("listbox", { name: "Commands" });
  for (const key of ["Control+k", "Control+Shift+P"]) {
    await page.keyboard.press(key); await expect(search).toBeVisible();
    await page.keyboard.press("Escape"); await expect(search).toHaveCount(0);
  }
  await page.keyboard.press("Control+s");
  await expect(page.getByRole("dialog", { name: /save/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await drag(page, [500, 300], [700, 420]);
  const undo = page.locator(".ob-view-bar").getByRole("button", { name: "Undo", includeHidden: true });
  const redo = page.locator(".ob-view-bar").getByRole("button", { name: "Redo", includeHidden: true });
  const shape = () => page.locator(".sk-options-dock, .sketchizi-tool-options-dock.is-open").count();
  expect(await shape()).toBeGreaterThan(0);
  await page.keyboard.press("Shift+P");
  await expect(page.locator(".properties-panel")).toBeVisible();
  await page.keyboard.press("Shift+P");
  await expect(page.locator(".properties-panel")).toHaveCount(0);
  await page.keyboard.press("Control+=");
  await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("Control+0"); await expect(zoom).toHaveText("100%");
  await page.keyboard.press("Control+-"); await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("Control+0"); await expect(zoom).toHaveText("100%");
  await page.keyboard.press("Control+-"); await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("f"); await expect(zoom).toHaveText("100%"); // one small shape: never closer than that
  await page.waitForTimeout(600); // the view glides there
  await expect(inUse(page)).toHaveAttribute("aria-label", /Rectangle/); // the editor's Frame tool has the same key
  await page.keyboard.press("Control+0"); await expect(zoom).toHaveText("100%");
  await page.keyboard.press("m");
  await expect(page.locator(".ob-view-bar").getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+-"); await expect(zoom).not.toHaveText("100%");
  await page.keyboard.press("1"); await expect(zoom).toHaveText("100%");
  await page.waitForTimeout(600);
  await page.keyboard.press("m");
  await expect(page.locator(".ob-view-bar").getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Control+0"); await expect(zoom).toHaveText("100%");
  const before = await page.screenshot({ clip: { x: 900, y: 500, width: 300, height: 200 } });
  await page.keyboard.press("g");
  await expect.poll(async () => (await page.screenshot({ clip: { x: 900, y: 500, width: 300, height: 200 } })).equals(before)).toBe(false);
  await page.keyboard.press("g");
  const theme = await page.locator(".app").getAttribute("class").then((name) => name.includes("theme-dark"));
  await page.keyboard.press("Shift+D");
  await expect(page.locator(theme ? ".app.theme-light" : ".app.theme-dark")).toBeVisible();
  await page.keyboard.press("Alt+z");
  await expect(page.locator(".canvas-tab-item").first()).toBeHidden();
  await page.keyboard.press("Alt+z");
  await expect(page.locator(".canvas-tab-item").first()).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.locator(".icon-lib")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+a");
  await expect(page.locator(".ai-ask-panel")).toBeVisible();
  await page.keyboard.press("Alt+a");
  await expect(page.locator(".ai-ask-panel")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+E");
  await expect(page.getByRole("dialog", { name: /export/i })).toBeVisible({ timeout: 15_000 }); // its code arrives with the first use
  await page.keyboard.press("Escape");
  await page.locator("canvas.interactive").click({ position: { x: 1000, y: 700 } });
  await page.keyboard.press("Control+z");
  await expect(redo).toBeEnabled();
  await page.keyboard.press("Control+y");
  await expect(redo, "Ctrl+Y").toBeDisabled();
  await expect(undo).toBeEnabled();
});

test("tabs", async ({ page }) => {
  await add(page, "markdown");
  await add(page, "network");
  const active = page.locator(".canvas-tab-item.is-active");
  const at = async () => page.locator(".canvas-tab-item").evaluateAll((all) => all.findIndex((node) => node.classList.contains("is-active")));
  await expect.poll(at).toBe(2);
  await page.locator("body").click({ position: { x: 700, y: 20 } });
  await page.keyboard.press("Control+Shift+Tab"); await expect.poll(at).toBe(1);
  await page.keyboard.press("Control+Tab"); await expect.poll(at).toBe(2);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+["); await expect.poll(at).toBe(1);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+]"); await expect.poll(at).toBe(2);
  await active.click({ button: "right" });
  await expect(page.getByRole("dialog", { name: "Canvas options" })).toBeVisible();
  await page.keyboard.press("Escape");
  // A tab with something in it: an empty one is not kept.
  await page.locator(".canvas-tab-item").first().click();
  await page.keyboard.press("r");
  await drag(page, [500, 300], [700, 420]);
  await page.waitForTimeout(1500); // saved by itself
  const count = await page.locator(".canvas-tab-item").count();
  await page.keyboard.press("Control+w");
  await page.getByRole("button", { name: "Keep as draft", exact: true }).click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(count - 1);
  await page.keyboard.press("Control+Shift+T");
  await expect(page.locator(".canvas-tab-item")).toHaveCount(count);
});

test("while an arrow is drawn, and the last colour of a Notebook", async ({ page }) => {
  const bends = page.locator(".sk-arrow-handle-vertex");
  const points = async () => bends.evaluateAll((all) => all.map((node) => { const box = node.getBoundingClientRect(); return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]; }));
  const draw = async (finish) => {
    await page.keyboard.press("a");
    for (const [x, y] of [[400, 300], [600, 420], [800, 300]]) { await page.mouse.move(x, y, { steps: 4 }); await page.mouse.click(x, y); await page.waitForTimeout(120); }
    await finish();
  };
  await draw(() => page.keyboard.press("Enter"));
  await expect(bends).toHaveCount(3);
  await page.keyboard.down("Alt");
  await page.mouse.click(...(await points())[1]);
  await page.keyboard.up("Alt");
  await expect(bends).toHaveCount(2);
  // An end that is almost level clicks into place; with Alt it goes where the mouse goes.
  const drop = async (alt) => {
    const [[x0, y0], [x, y]] = await points();
    if (alt) await page.keyboard.down("Alt");
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 40, y0 + 30, { steps: 5 }); await page.mouse.move(x - 60, y0 + 5, { steps: 5 }); await page.mouse.up();
    if (alt) await page.keyboard.up("Alt");
    await page.waitForTimeout(200);
    return (await points())[1][1] - y0;
  };
  expect(await drop(true)).not.toBe(0);
  expect(await drop(false)).toBe(0);
  await page.keyboard.press("Delete");
  await draw(async () => { await page.mouse.dblclick(800, 300); });
  await expect(bends).toHaveCount(3);
  await expect(page.locator(".excalidraw-wysiwyg")).toHaveCount(0); // and starts no label

  await add(page, "markdown");
  await page.locator(".mdt-bar").waitFor();
  await page.keyboard.press("Control+/");
  await page.locator("textarea.mdt-source").fill("two words");
  await page.keyboard.press("Control+/");
  await page.locator(".mdt-paper .mdb-edit", { hasText: "two words" }).click();
  await page.keyboard.press("Shift+Control+ArrowLeft");
  await page.keyboard.press("Control+Shift+H");
  await expect(page.getByText("Pick a text or background colour first")).toBeVisible();
});
