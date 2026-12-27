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
