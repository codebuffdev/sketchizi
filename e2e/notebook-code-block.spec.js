import { expect, test } from "@playwright/test";

const open = async (page) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill("Before");
  await source.click();
  await page.locator(".mdt-paper .mdb-edit", { hasText: "Before" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
};
const markdown = async (page) => { await page.keyboard.press("Control+/"); return (await page.locator("textarea.mdt-source").inputValue()).trim(); };
const code = (page) => page.locator(".mdb-code-text");

test("three backticks open a code block at once, ready to type in", async ({ page }) => {
  await open(page);
  await page.keyboard.type("```");
  await expect(code(page)).toBeFocused();
  await page.keyboard.type("let a = 1;");
  await page.keyboard.press("Enter");
  await page.keyboard.type("js");
  await page.keyboard.press("Enter");
  await expect(code(page)).toHaveValue("let a = 1;\njs\n");
  await page.keyboard.press("Escape"); // out of the block, also at the end of the page
  await page.keyboard.type("After");
  expect(await markdown(page)).toMatch(/^Before\n\n```\nlet a = 1;\njs\n+```\n\nAfter$/);
});

test("```js and Enter still sets the language; Backspace in an empty block goes back to text", async ({ page }) => {
  await open(page);
  await page.keyboard.type("```js");
  await page.keyboard.press("Enter");
  await expect(page.locator(".mdb-lang")).toHaveValue("js");
  await expect(code(page)).toHaveValue("");
  await expect(code(page)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(code(page)).toHaveCount(0);
  await page.keyboard.type("```npm install");
  await page.keyboard.press("Enter");
  await expect(code(page)).toHaveValue("npm install\n");
  await expect(page.locator(".mdb-lang")).toHaveValue("");
});

test("single backticks around several lines make a code block, and undo gives the lines back", async ({ page }) => {
  await open(page);
  const lines = ["`(", "React.createElement", '("h1",', "{},", '"Hello From React");', ")`"];
  for (const [index, line] of lines.entries()) {
    if (index) await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
  await expect(code(page)).toHaveValue('(\nReact.createElement\n("h1",\n{},\n"Hello From React");\n)');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tick-block.png` });
  await page.keyboard.press("Control+z");
  await expect(code(page)).toHaveCount(0);
  await expect(page.locator(".mdt-paper .mdb-edit", { hasText: ")`" })).toBeVisible();
  await page.keyboard.press("Control+Shift+z");
  await expect(code(page)).toHaveCount(1);
  await page.locator(".mdt-paper .mdb-edit").last().click();
  await page.keyboard.type("After `one` line");
  await expect(page.locator(".mdt-paper .mdb-edit code")).toHaveText("one");
  // Lines made with Shift+Enter are one paragraph.
  await page.keyboard.press("Enter");
  await page.keyboard.type("`a = 1;");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("b = `x`;`");
  await expect(code(page).nth(1)).toHaveValue("a = 1;\nb = `x`;");
  await page.keyboard.type("End");
  expect(await markdown(page)).toMatch(/After `one` line\n\n```\na = 1;\nb = `x`;\n```\n\nEnd$/);
});

test("pasted lines between single backticks lose them and become a code block", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "`first line\nsecond line`");
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(code(page)).toHaveValue("first line\nsecond line");
});
