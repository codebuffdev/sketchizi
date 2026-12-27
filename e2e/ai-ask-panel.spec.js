import { expect, test } from "@playwright/test";

// The AI Ask panel with a stand-in for the AI service.
const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

test("ask, choose the AI, and clear", async ({ page }) => {
  const asked = [];
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/chat")) {
      asked.push(route.request().postDataJSON().question);
      return route.fulfill(json({ answer: "One database, **no copy**.", usage: { accountRemaining: 6, conversationRemaining: 19 } }));
    }
    if (path.endsWith("/conversations")) return route.fulfill(json({ conversationId: "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" }));
    if (path.includes("/usage")) return route.fulfill(json({ admin: false, accountRemaining: 7, conversationRemaining: 20 }));
    if (path === "/api/auth/me") return route.fulfill(json({ authenticated: true, user: { id: "u1", name: "Test" } }));
    return route.fulfill(json({ ok: true, status: "UP", token: "t", csrfToken: "t", headerName: "X-CSRF-TOKEN" }));
  });
  await page.goto("/?aiAsk=1");
  const panel = page.getByRole("dialog", { name: "AI Ask" });
  const chooser = panel.getByTitle("Choose the AI");
  const send = panel.getByRole("button", { name: "Ask", exact: true });
  const box = panel.getByRole("textbox");
  await expect(chooser).toHaveText("Sketchizi AI · 7 left", { timeout: 20_000 });
  await expect(panel.getByRole("button", { name: "Clear conversation messages" })).toHaveCount(0);

  await chooser.click();
  await panel.getByRole("radio", { name: /Your Gemini key/ }).check();
  await expect(chooser).toHaveText("Gemini, add your key");
  await panel.getByLabel("Gemini API key").fill("test-key");
  await panel.getByRole("button", { name: "Use key" }).click();
  await expect(chooser).toHaveText("Gemini, your key");
  await panel.getByRole("button", { name: "Remove key" }).click();
  await panel.getByRole("radio", { name: /Sketchizi AI/ }).check();
  await expect(panel.locator(".ai-ask-usage")).toContainText("7 questions left in 12 hours");
  await chooser.click();
  await expect(panel.getByRole("radio")).toHaveCount(0);

  await expect(send).toBeDisabled();
  const low = (await box.boundingBox()).height;
  await box.fill("What is");
  await box.press("End");
  for (const line of ["wrong", "here", "and why?"]) { await box.press("Shift+Enter"); await box.pressSequentially(line); }
  expect((await box.boundingBox()).height).toBeGreaterThan(low);
  expect(asked).toEqual([]);
  await box.press("Enter");
  await expect(panel.getByText("One database, no copy.")).toBeVisible();
  expect(asked).toEqual(["What is\nwrong\nhere\nand why?"]);
  await expect(chooser).toHaveText("Sketchizi AI · 6 left");
  await panel.getByRole("button", { name: "Clear conversation messages" }).click();
  await panel.getByRole("button", { name: "Summarize this diagram." }).click();
  await expect.poll(() => asked.length).toBe(2);
  await panel.getByRole("button", { name: "Close AI Ask" }).click();
  await expect(panel).toBeHidden();
});

test("the person's own key is there in every tab until they sign out", async ({ context }) => {
  let user = { id: "u1", name: "Test" };
  const keys = [];
  await context.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/chat")) { keys.push(route.request().postDataJSON().apiKey); return route.fulfill(json({ answer: "Fine." })); }
    if (path.endsWith("/conversations")) return route.fulfill(json({ conversationId: "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" }));
    if (path.includes("/usage")) return route.fulfill(json({ admin: false, accountRemaining: 7, conversationRemaining: 20 }));
    if (path === "/api/auth/logout") { user = null; return route.fulfill({ status: 204 }); }
    if (path === "/api/auth/me") return route.fulfill(json({ authenticated: Boolean(user), user }));
    return route.fulfill(json({ ok: true, status: "UP", token: "t", csrfToken: "t", headerName: "X-CSRF-TOKEN" }));
  });
  const stored = (page) => page.evaluate(() => localStorage.getItem("sketchizi.aiAsk.byokKey.v1"));
  const visit = async () => {
    const page = await context.newPage();
    await page.goto("/?aiAsk=1");
    const panel = page.getByRole("dialog", { name: "AI Ask" });
    return { page, panel, chooser: panel.getByTitle("Choose the AI") };
  };
  const one = await visit();
  await one.chooser.click({ timeout: 20_000 });
  await one.panel.getByRole("radio", { name: /Your Gemini key/ }).check();
  await one.panel.getByLabel("Gemini API key").fill("my-own-key");
  await one.panel.getByRole("button", { name: "Use key" }).click();
  await expect(one.chooser).toHaveText("Gemini, your key");
  await one.page.close();

  const two = await visit(), three = await visit();
  await expect(two.chooser).toHaveText("Gemini, your key", { timeout: 20_000 });
  await expect(three.chooser).toHaveText("Gemini, your key", { timeout: 20_000 });
  await two.panel.getByRole("textbox").last().fill("Hello");
  await two.panel.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(two.panel.getByText("Fine.")).toBeVisible();
  expect(keys).toEqual(["my-own-key"]);

  await two.panel.getByRole("button", { name: "Close AI Ask" }).click();
  await two.page.getByRole("button", { name: /account|profile/i }).first().click();
  await two.page.getByRole("button", { name: /sign out|log out/i }).or(two.page.getByRole("menuitem", { name: /sign out|log out/i })).first().click();
  await expect.poll(() => stored(two.page)).toBeNull();
  await expect(three.chooser).toHaveText("Gemini, add your key");
});
