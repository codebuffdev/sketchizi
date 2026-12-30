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
  const panel = page.getByRole("dialog", { name: "Ask AI" });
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
  await panel.getByRole("button", { name: /^What is missing/ }).click();
  await expect.poll(() => asked.length).toBe(2);
  await panel.getByRole("button", { name: "Close Ask AI" }).click();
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
    const panel = page.getByRole("dialog", { name: "Ask AI" });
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

  await two.panel.getByRole("button", { name: "Close Ask AI" }).click();
  await two.page.getByRole("button", { name: /account|profile/i }).first().click();
  await two.page.getByRole("button", { name: /sign out|log out/i }).or(two.page.getByRole("menuitem", { name: /sign out|log out/i })).first().click();
  await expect.poll(() => stored(two.page)).toBeNull();
  await expect(three.chooser).toHaveText("Gemini, add your key");
});

/** The service, asleep until `wake()`. `signedIn` says who is there once it is awake. */
async function sleeping(page, answer, signedIn = true) {
  let awake = false;
  const asked = [];
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!awake) return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "temporarily unavailable" }) });
    if (path === "/api/auth/me") return route.fulfill(json(signedIn ? { authenticated: true, user: { id: "u1", name: "Test" } } : { authenticated: false }));
    if (path.endsWith("/chat")) { asked.push(route.request().postDataJSON()); return route.fulfill(json({ answer, usage: { accountRemaining: 6, conversationRemaining: 19 } })); }
    if (path.endsWith("/conversations")) return route.fulfill(json({ conversationId: "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" }));
    if (path.includes("/usage")) return route.fulfill(json({ admin: false, accountRemaining: 7, conversationRemaining: 20 }));
    return route.fulfill(json({ ok: true, status: "UP", token: "t", csrfToken: "t", headerName: "X-CSRF-TOKEN" }));
  });
  await page.goto("/?editor=1&aiAsk=1");
  return { asked, wake: () => { awake = true; }, signIn: () => { signedIn = true; } };
}

test("while the service wakes up a question can be written; it is sent once, and becomes a drawing", async ({ page }) => {
  const service = await sleeping(page, "Visitor -> Sign-up form\nSign-up form -> Email valid?: sent\nEmail valid? -> Account ready: yes\nEmail valid? -> Sign-up form: no");
  const panel = page.getByRole("dialog", { name: "Ask AI" });
  await expect(panel.getByText(/^Getting ready/)).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-wait.png` });
  await panel.getByRole("button", { name: /^Draw this for me/ }).click();
  await panel.getByRole("textbox").fill("A sign-up flow");
  await panel.getByRole("textbox").press("Enter");
  await expect(panel.locator(".is-waiting")).toContainText("Draw this: A sign-up flow");
  await panel.getByRole("textbox").fill("And another thing"); // the next one can be written meanwhile
  expect(service.asked).toHaveLength(0);
  service.wake();
  await panel.getByRole("button", { name: "Put on the canvas" }).click({ timeout: 30_000 });
  await expect(page.getByText(/^Diagram .*4 links/)).toBeVisible();
  expect(service.asked).toHaveLength(1);
  expect(service.asked[0].question).toContain("A sign-up flow");
  await expect(panel.getByRole("textbox")).toHaveValue("And another thing");
  await expect(panel.locator(".ai-ask-message.user")).toHaveText(/Draw this: A sign-up flow$/);
  if (process.env.SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}/ai-drawn.png` }); }
});

test("someone who is not signed in keeps the question", async ({ page }) => {
  const service = await sleeping(page, "", false);
  const panel = page.getByRole("dialog", { name: "Ask AI" });
  await panel.getByRole("textbox").fill("What is this?");
  await panel.getByRole("textbox").press("Enter");
  service.wake();
  await expect(panel.getByRole("button", { name: "Continue with Google" })).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByRole("textbox")).toHaveValue("What is this?");
  await expect(panel.getByText(/^Sign in to send it/)).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-out.png` });
  await panel.getByRole("button", { name: /^Turn a wireframe/ }).click();
  await expect(panel.getByRole("alert")).toContainText("Select the wireframe");
  expect(service.asked).toHaveLength(0);
  service.signIn(); // and back from the sign-in page
  await page.goto("/?aiAsk=1");
  await expect(panel.getByTitle("Choose the AI")).toHaveText("Sketchizi AI · 7 left", { timeout: 20_000 });
  await expect(panel.getByRole("textbox")).toHaveValue("What is this?");
});

test("Ask AI keeps its width while it closes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?aiAsk=1");
  const panel = page.getByRole("dialog", { name: "Ask AI" });
  await expect(panel).toHaveAttribute("data-edge-motion", "idle");
  const { open, closing } = await panel.evaluate((node) => new Promise((resolve) => {
    const open = node.offsetWidth, closing = [];
    const look = () => { if (!node.isConnected) return resolve({ open, closing }); closing.push(node.offsetWidth); requestAnimationFrame(look); };
    node.querySelector('button[aria-label^="Close"]').click();
    requestAnimationFrame(look);
  }));
  expect(closing.length).toBeGreaterThan(0);
  expect(Math.max(...closing)).toBe(open);
});
