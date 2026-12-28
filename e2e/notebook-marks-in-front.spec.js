import { expect, test } from "@playwright/test";

test("#, 1., - and the others work in front of text that was written first", async ({ page }) => {
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.locator(".canvas-tabs-create-option--markdown").click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  const area = page.locator("textarea.mdt-source");
  const lines = ["Title **bold**", "Second", "Third", "one", "bullet", "todo", "said", "let a = 1;", "plain"];
  await source.click();
  await area.fill(lines.join("\n\n"));
  await source.click();
  const front = async (text, mark) => {
    await page.locator(".mdt-paper .mdb-edit", { hasText: text }).click();
    await page.keyboard.press("Home");
    await page.keyboard.type(mark);
  };
  for (const [text, mark] of [["Title", "# "], ["Second", "## "], ["Third", "### "], ["one", "1. "], ["bullet", "- "], ["todo", "[] "], ["said", "> "], ["let a", "```"]]) await front(text, mark);
  await front("plain", "- ");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/marks-in-front.png` });
  await page.keyboard.type("X"); // the caret is in front of the text
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(page.locator(".mdt-paper .mdb-edit").last()).toHaveText("- plain"); // undo gives the marks back
  await page.keyboard.press("Control+Shift+z");
  await front("Second", "#### "); // another level
  await source.click();
  expect((await area.inputValue()).trim()).toBe("# Title **bold**\n\n#### Second\n\n### Third\n\n1. one\n\n- bullet\n- [ ] todo\n\n> said\n\n```\nlet a = 1;\n```\n\n- plain");
});
