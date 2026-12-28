import { expect, test } from "@playwright/test";

const open = async (page) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = page.getByRole("button", { name: /Source/ });
  await source.click();
  await page.locator("textarea.mdt-source").fill("Before");
  await source.click();
  await page.locator(".mdt-paper .mdb-edit", { hasText: "Before" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
};
const markdown = async (page) => { await page.getByRole("button", { name: /Source/ }).click(); return (await page.locator("textarea.mdt-source").inputValue()).trim(); };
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
