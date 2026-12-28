import { test, expect } from "@playwright/test";

/** The free backend sleeps when nobody uses it. Until it is up, the gateway in front of it answers 502. */
test.use({ serviceWorkers: "block" });

test("sign-in shows that the server is waking up, and then signs in by itself", async ({ page }) => {
  let awake = false;
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!awake) return json(route, 502, { error: "temporarily unavailable" });
    if (path === "/api/ai/warmup") return json(route, 200, { ready: true });
    if (path === "/api/auth/me") return json(route, 200, { authenticated: true, user: { id: "u1", name: "Test Person", email: "person@example.test" } });
    if (path === "/api/auth/providers") return json(route, 200, { google: true, github: true });
    return json(route, 404, { error: "not found" });
  });
  await page.goto("/?editor=1");
  const signIn = page.getByRole("button", { name: "Sign in", exact: true }).first();
  await expect(signIn).toHaveAttribute("title", /asleep and is starting/, { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Retry checking your sign-in session" })).toHaveCount(0);
  await signIn.click();
  await expect(page.getByRole("dialog").getByText(/asleep and is starting/)).toBeVisible();
  await page.getByRole("button", { name: "Close sign-in dialog" }).click();
  // Looking away and back must not turn waiting into a failure.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(1500);
  await expect(signIn).toHaveAttribute("title", /asleep and is starting/);
  awake = true;
  await expect(page.locator(".auth-account-trigger").first()).toBeVisible({ timeout: 15_000 });
  await expect(signIn).toHaveCount(0);
});

for (const [state, status] of [["asleep", 502], ["unreachable", 500]]) {
  test(`opening the side bar moves neither the account icon nor its own button while the server is ${state}`, async ({ page }) => {
    await page.route("**/api/**", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: "x" }) }));
    await page.goto("/?editor=1");
    const rail = page.locator(".desktop-app-header-right-rail");
    const icon = rail.locator(".auth-header-sign-in-icon");
    const toggle = rail.locator(".desktop-app-header-reveal-handle");
    const retry = rail.getByRole("button", { name: "Retry checking your sign-in session", includeHidden: true });
    if (state === "asleep") await expect(icon).toHaveAttribute("title", /asleep and is starting/, { timeout: 20_000 });
    else await expect(retry).toBeAttached({ timeout: 20_000 });
    const before = [await icon.boundingBox(), await toggle.boundingBox()];
    await toggle.click();
    await expect(toggle).toHaveClass(/is-expanded/);
    if (state === "unreachable") await expect(retry).toBeVisible();
    await expect.poll(async () => [await icon.boundingBox(), await toggle.boundingBox()]).toEqual(before);
  });
}
