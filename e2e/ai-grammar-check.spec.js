import { expect, test } from "@playwright/test";

// "Check with AI" in a Notebook, with a stand-in for the AI: it answers with the corrections in `fixes`.
const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

async function open(page, text, answer) {
  const asked = [];
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/chat")) {
      const { diagramContext, question } = route.request().postDataJSON();
      asked.push({ parts: diagramContext.elements, question });
      return route.fulfill(json({ answer: JSON.stringify(answer(diagramContext.elements)), usage: { accountRemaining: 9 } }));
    }
    if (path.endsWith("/conversations")) return route.fulfill(json({ conversationId: "c1" }));
    if (path === "/api/auth/me") return route.fulfill(json({ authenticated: true, user: { id: "u1", name: "Test" } }));
    return route.fulfill(json({ ok: true, status: "UP", token: "t", csrfToken: "t", headerName: "X-CSRF-TOKEN" }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: /^Notebook/ }).click();
  const source = { click: async () => { await page.locator(".mdt-bar").waitFor(); await page.keyboard.press("Control+/"); } };
  await source.click();
  await page.locator("textarea.mdt-source").fill(text);
  await source.click();
  return asked;
}
const replace = (fixes) => (parts) => parts.flatMap(({ id, label }) => fixes.filter(([from]) => label.includes(from)).map(([from, to]) => ({ id, from, to, why: "Test" })));
const marks = (page) => page.evaluate(() => [...(CSS.highlights.get("sk-grammar") || [])].map((range) => range.toString()));
const button = (page) => page.locator(".sk-ai-check");

test("a page that is only opened and clicked can be checked, and every mistake is underlined", async ({ page }) => {
  await open(page, "The cat sat here.\n\nShe go home. We eat. She go home.\n\nWe met the peple", replace([["She go home", "She goes home"], ["peple", "people"]]));
  await page.reload(); // nothing was typed since
  await page.locator(".mdt-root [contenteditable='true']", { hasText: "We met" }).click();
  await page.keyboard.press("End"); // the caret is right behind the last mistake
  await expect(button(page)).toBeVisible();
  await expect(page.locator(".mdt-bar .sk-ai-check")).toHaveCount(1); // one of the tools, not on top of them
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-in-bar.png` });
  await button(page).click();
  await expect(button(page)).toContainText("3 found");
  await expect.poll(() => marks(page)).toEqual(["go", "go", "peple"]);
});

test("a long page is checked part by part, and what was found before stays", async ({ page }) => {
  const line = (word) => `${word} are a sentence. ${"Some more plain words here. ".repeat(45)}`.trim();
  const asked = await open(page, ["One", "Two", "Three", "Four", "Five", "Six", "Seven"].map(line).join("\n\n"), replace([["are a", "is a"]]));
  await page.locator(".mdt-root [contenteditable='true']").first().click();
  await page.keyboard.press("Control+Home");
  await button(page).click();
  await expect(button(page)).toContainText("4 found in this part");
  await button(page).click();
  await expect(button(page)).toContainText("3 found");
  expect(asked[1].parts[0].label).toContain("Five");
  await expect.poll(async () => (await marks(page)).filter((word) => word === "are").length).toBe(7);
});

test("an answer that fits nowhere is not called a clean text", async ({ page }) => {
  await open(page, "He are a good man.", () => [{ id: "part-1", from: "words that are not there", to: "other words", why: "Test" }]);
  await page.locator(".mdt-root [contenteditable='true']").first().click();
  await button(page).click();
  await expect(button(page)).toContainText("could not be read");
});

test.describe("without the quick checker", () => {
  test.use({ serviceWorkers: "block" }); // or it would come from the offline copy

  test("what the AI found is underlined without the quick checker, and can be fixed", async ({ page }) => {
    let blocked = 0;
    await page.context().route(/harper|grammar\.worker/, (route) => { blocked += 1; return route.abort(); });
    await open(page, "He are a good man.\n\nThey was late.", replace([["He are", "He is"], ["They was", "They were"]]));
    await page.locator(".mdt-root [contenteditable='true']").first().click();
    await button(page).click();
    await expect.poll(() => marks(page)).toEqual(["are", "was"]);
    const spot = await page.evaluate(() => { const box = [...CSS.highlights.get("sk-grammar")][0].getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
    await page.mouse.click(spot.x, spot.y);
    await page.locator(".sk-writing-fixes .is-first").click();
    await expect(page.locator(".mdt-root")).toContainText("He is a good man.");
    await expect.poll(() => marks(page)).toEqual(["was"]);
    expect(blocked).toBeGreaterThan(0);
  });
});
