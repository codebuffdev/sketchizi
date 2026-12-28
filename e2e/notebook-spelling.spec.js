import { expect, test } from "@playwright/test";

const marks = (page, name) => page.evaluate((key) => [...(CSS.highlights.get(key) || [])].map((range) => range.toString()), name);
const open = async (page) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill("Start");
  await source.click();
  await page.locator(".mdt-paper .mdb-edit").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
};

test("spelling in a notebook: not in code, and a camelCase name part by part", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await expect(page.locator(".mdt-root")).toHaveAttribute("spellcheck", "false"); // the browser's own check is off
  await page.keyboard.type("`React.createElment(\"h1\")` -> js object -> on render HtmlElement");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The htmlElment is wrong, so Rahul transpiled jsx (parcel/vite) and I recieve it today");
  await page.keyboard.press("Enter");
  await page.keyboard.type("```const recieve = 1;");
  await expect.poll(() => marks(page, "sk-spelling"), { timeout: 40_000 }).toEqual(["Elment", "recieve"]);
  expect(await marks(page, "sk-grammar")).toEqual([]);

  // Point at a word: the fix replaces only that part of the name; Ignore is remembered.
  const point = async (index) => {
    const at = await page.evaluate((i) => { const box = [...CSS.highlights.get("sk-spelling")][i].getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; }, index);
    await page.mouse.click(...at);
  };
  const card = page.getByRole("dialog", { name: "Spelling suggestion" });
  await point(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/spelling.png` });
  await card.getByRole("button", { name: "Element", exact: true }).click();
  await expect(page.locator(".mdb-edit", { hasText: /htmlElement/ })).toHaveCount(1);
  await expect.poll(() => marks(page, "sk-spelling")).toEqual(["recieve"]);
  await point(0);
  await card.getByRole("button", { name: "Ignore" }).click();
  await expect.poll(() => marks(page, "sk-spelling")).toEqual([]);
});

test("with the check turned off the browser checks a notebook, but not its code", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sketchizi:grammar-check", "off"));
  await open(page);
  await expect(page.locator(".mdt-root")).toHaveAttribute("spellcheck", "true");
  await page.keyboard.type("see `recieveData` now");
  await expect(page.locator(".mdt-paper code")).toHaveJSProperty("spellcheck", false);
});
