import { test, expect } from "@playwright/test";

const open = async (page, words) => {
  await page.goto("/?editor=1");
  await expect(page.locator(".excalidraw canvas.interactive")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.keyboard.type(words);
  await page.locator(".sketchizi-command-palette").getByRole("option").first().click();
};

test("the SQL studio shows the diagram at once, marks the lines of a table and follows the text", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await open(page, "sql");
  const studio = page.getByRole("dialog", { name: "SQL Studio" });
  const card = (name) => studio.getByRole("button", { name, exact: true });
  await expect(studio.getByRole("tab", { name: "Diagram" })).toHaveAttribute("aria-selected", "true");
  await card("orders").click();
  await expect(card("orders")).toHaveAttribute("aria-pressed", "true");
  await expect(studio.locator(".devops-where")).toHaveText(/^orders, lines \d+ to \d+$/);
  expect(await studio.locator(".devops-shown-line").first().textContent()).toContain("CREATE TABLE orders");
  expect((await studio.locator(".devops-shown-line").last().textContent()).trim()).toBe(");");

  await studio.getByRole("textbox", { name: "SQL" }).fill("CREATE TABLE cats (id INT PRIMARY KEY);\nCREATE TABLE toys (\n  id INT PRIMARY KEY,\n  cat_id INT REFERENCES cats (id)\n);\n");
  await expect(card("toys")).toBeVisible();
  await expect(card("orders")).toHaveCount(0);
  await expect(studio.getByText("2 tables, 1 link")).toBeVisible();
  await studio.getByRole("tab", { name: "List" }).click();
  await expect(studio.getByRole("heading", { name: /^Links/ })).toBeVisible();
  await studio.getByRole("tab", { name: /No problems found|problem/ }).click();
  await expect(studio.getByRole("region", { name: "Validation" })).toBeVisible();
  await studio.getByRole("button", { name: "Use this diagram" }).click();
  await expect(studio).toHaveCount(0);
  await expect(page.getByText(/^Database diagram .*2 tables/)).toBeVisible();
});

for (const [words, name] of [["docker compose", "Docker Compose Studio"], ["kubernetes studio", "K8s Studio"], ["terraform", "Terraform Studio"], ["github actions", "GitHub Actions Studio"]]) {
  test(`${name} draws at once and goes back to the canvas`, async ({ page }) => {
    await open(page, words);
    const studio = page.getByRole("dialog", { name });
    const cards = studio.locator(".devops-diagram-paper > button");
    await cards.last().click();
    await expect(studio.locator(".devops-where")).toHaveText(/, lines? \d+/);
    await studio.getByRole("tab", { name: "List" }).click();
    await expect(studio.locator(".devops-tile").first()).toBeVisible();
    await studio.getByRole("button", { name: `Close ${name}` }).click();
    await expect(studio).toHaveCount(0);
  });
}
