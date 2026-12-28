import { expect, test } from "@playwright/test";

// The own Gemini key in AI Ask, with a stand-in for the server.
const CONVERSATION = "2a72e3eb-9968-4986-b121-19a33fc7408f";
async function open(page, chat, usage = {}) {
  let answered = 11;
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (path.endsWith("/chat")) { const [status, body] = chat(); if (status === 200) answered += 1; return reply(status, body); }
    if (path.endsWith("/usage")) return reply(200, { accountRemaining: 9, conversationRemaining: 4, accountUsed: 1, conversationUsed: 1, admin: false, ownKeyToday: answered, ownKeyResetsAt: "2030-01-01T08:00:00Z", ...usage });
    if (path.endsWith("/conversations")) return reply(200, { conversationId: CONVERSATION });
    if (path === "/api/auth/me") return reply(200, { authenticated: true, user: { id: "u1", name: "Test" } });
    return reply(200, { ok: true, status: "UP", token: "t", csrfToken: "t", headerName: "X-CSRF-TOKEN" });
  });
  await page.addInitScript(() => localStorage.setItem("sketchizi.aiAsk.byokKey.v1", JSON.stringify({ schemaVersion: 1, accountId: "u1", key: "not-a-real-key", inUse: true })));
  await page.goto("/?editor=1");
  await page.getByRole("button", { name: "AI Assistant" }).first().click({ timeout: 20_000 });
  await expect(model(page)).toContainText("Gemini, your key");
}
const model = (page) => page.locator(".ai-ask-model");
const line = (page) => page.locator(".ai-ask-own-usage");
const ask = async (page) => { await page.locator("#ai-ask-question").fill("What is this?"); await page.keyboard.press("Enter"); };
const limited = (code, status, error, limit) => () => [status, { error, code, ...(limit ? { limit } : {}) }];
const shot = async (page, name) => { if (process.env.SHOTS) await page.locator(".ai-ask-panel").screenshot({ path: `${process.env.SHOTS}/own-key-${name}.png` }); };

test("the settings count the day's answers, and show Google's limit once it was reached", async ({ page }) => {
  let full = false;
  await open(page, () => (full
    ? [502, { error: "Your Gemini key has reached its daily limit. Google allows 20 requests a day for this model on your plan. It starts again at midnight Pacific time.", code: "provider_quota_exhausted", limit: { per: "day", unit: "requests", value: 20 } }]
    : [200, { status: "succeeded", answer: "A drawing.", usage: null }]));
  await model(page).click();
  await expect(line(page)).toContainText("11 answers today");
  await expect(line(page)).not.toContainText("Google allows");
  await expect(line(page).getByRole("link")).toHaveAttribute("href", /aistudio\.google\.com/);
  await ask(page);
  await expect(page.locator(".ai-ask-messages")).toContainText("A drawing.");
  await expect(line(page)).toContainText("12 answers today");
  full = true;
  await ask(page);
  await expect(page.locator(".ai-ask-error")).toContainText("reached its daily limit");
  await expect(page.locator(".ai-ask-error")).not.toContainText("HTTP");
  await expect(line(page)).toContainText("Google allows 20 requests a day");
  await shot(page, "limit");
  await page.getByRole("button", { name: "Remove key" }).click();
  await expect(line(page)).toHaveCount(0);
});

test("a short wait and a wrong key are told as what they are", async ({ page }) => {
  const replies = [
    limited("provider_rate_limited", 429, "Too many requests with your Gemini key in a short time. Try again in 27 seconds.", { per: "minute", unit: "requests", value: 5, retrySeconds: 27 }),
    limited("provider_auth_failed", 502, "Gemini rejected the API key supplied for this request."),
  ];
  await open(page, () => replies.shift()());
  await ask(page);
  await expect(page.locator(".ai-ask-error")).toContainText("Try again in 27 seconds");
  await page.locator(".ai-ask-error").getByRole("button", { name: "Retry question" }).click();
  await expect(page.locator(".ai-ask-error")).toContainText("Gemini rejected the API key");
  await expect(page.locator(".ai-ask-error")).not.toContainText("administrator");
});

test("a server that does not count yet leaves only the link", async ({ page }) => {
  await open(page, () => [200, {}], { ownKeyToday: undefined, ownKeyResetsAt: undefined });
  await model(page).click();
  await expect(line(page)).toHaveText("See your limits at Google");
});
