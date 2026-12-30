import { test, expect } from "@playwright/test";

/** One pretend account server, shared by several browsers. Synthetic data only. */
function createAccounts() {
  const lists = {};
  const server = { lists, reads: 0, writes: 0, down: false };
  server.connect = async (context, session) => {
    await context.addInitScript(() => { document.cookie = "XSRF-TOKEN=t; path=/"; });
    await context.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      if (path === "/api/auth/me") return session.id ? json(200, { authenticated: true, user: { id: session.id, name: session.id, email: `${session.id}@example.test` } }) : json(401, { authenticated: false });
      if (path === "/api/auth/csrf") return json(200, { headerName: "X-XSRF-TOKEN", parameterName: "_csrf", token: "t" });
      if (path === "/api/workspace/tasks") {
        if (server.down) return json(502, { code: "workspace_service_unavailable" });
        if (!session.id) return json(401, { code: "unauthorized" });
        const now = lists[session.id] || { revision: 0, tasks: [], edges: [] };
        if (request.method() === "GET") { server.reads += 1; return json(200, { account: session.id, ...now }); }
        const body = request.postDataJSON();
        if (body.account !== session.id) return json(409, { code: "account_changed" });
        if (Number(request.headers()["if-match"]) !== now.revision) return json(409, { code: "revision_conflict" });
        server.writes += 1;
        lists[session.id] = { revision: now.revision + 1, tasks: body.tasks, edges: body.edges };
        return json(200, { account: session.id, revision: now.revision + 1 });
      }
      return json(200, path.startsWith("/api/workspace") ? { projects: [], diagrams: [] } : {});
    });
  };
  server.titles = (who) => (lists[who]?.tasks || []).map((t) => t.title).sort();
  return server;
}

const openTasks = async (page) => {
  await page.goto("/");
  const box = page.locator(".tm-quickadd input").first();
  const phone = page.viewportSize().width < 768; // there it has its own button
  const button = page.getByRole("button", { name: phone ? "Tasks" : "Create new tab", exact: true }).first();
  await expect(box.or(button).first()).toBeVisible();
  if (!await box.isVisible()) { await button.click(); await (phone ? page.getByRole("button", { name: "Board, graph and timer" }) : page.locator(".canvas-tabs-create-option--todo")).click(); }   // after a reload the tab is open already
  await expect(box).toBeVisible();
};
const add = async (page, title) => { const box = page.locator(".tm-quickadd input").first(); await box.fill(title); await box.press("Enter"); };
const sign = (page) => page.locator(".tm-save-sign");
const shoot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test("a task added in one browser is in the other, and nothing is asked on a timer", async ({ browser }) => {
  test.setTimeout(60000);
  const server = createAccounts();
  const laptop = await browser.newContext(); const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await server.connect(laptop, { id: "ana" }); await server.connect(phone, { id: "ana" });
  const a = await laptop.newPage(); await openTasks(a);
  await expect(sign(a)).toHaveText("Saved");
  await add(a, "Send the bill");
  await expect(sign(a)).toHaveText("Waiting to save");
  await shoot(a, "cloud-waiting");
  await expect.poll(() => server.titles("ana"), { timeout: 9000 }).toEqual(["Send the bill"]);
  await expect(sign(a)).toHaveText("Saved");
  await shoot(a, "cloud-saved");
  const b = await phone.newPage(); await openTasks(b);
  await expect(b.getByText("Send the bill").first()).toBeVisible();
  await expect(sign(b)).toHaveText("Saved");
  await shoot(b, "cloud-phone");
  const { reads, writes } = server;
  await a.waitForTimeout(33000);   // past the 30 second tick of the background sync
  expect([server.reads, server.writes]).toEqual([reads, writes]);
  await laptop.close(); await phone.close();
});

test("offline and with the server asleep the task waits, survives a reload, and goes later", async ({ context, page }) => {
  test.setTimeout(45000);
  const server = createAccounts();
  await server.connect(context, { id: "ana" });
  await openTasks(page);
  await expect(sign(page)).toHaveText("Saved");
  await context.setOffline(true);
  await add(page, "On the train");
  await page.waitForTimeout(5000);
  await expect(sign(page)).toHaveText("Waiting to save");
  server.down = true;
  await context.setOffline(false);
  await openTasks(page);
  await expect(page.getByText("On the train").first()).toBeVisible();
  await expect(sign(page)).toHaveText("Waiting to save");
  server.down = false;
  await expect.poll(() => server.titles("ana"), { timeout: 20000 }).toEqual(["On the train"]);
  await expect(sign(page)).toHaveText("Saved");
});

test("two accounts in one browser each have their own list; signed out nothing is sent", async ({ context, page }) => {
  test.setTimeout(45000);
  const server = createAccounts();
  const session = { id: null };
  await server.connect(context, session);
  await openTasks(page);
  await add(page, "Made signed out");
  await page.waitForTimeout(5000);
  await expect(sign(page)).toHaveCount(0);
  expect([server.reads, server.writes]).toEqual([0, 0]);
  const as = async (id) => { session.id = id; await openTasks(page); await expect(sign(page)).toHaveText("Saved"); };
  await as("ana");
  await expect.poll(() => server.titles("ana")).toEqual(["Made signed out"]);
  await as("ben");
  await expect(page.getByText("Made signed out")).toHaveCount(0);
  await add(page, "Ben's own");
  await expect.poll(() => server.titles("ben"), { timeout: 9000 }).toEqual(["Ben's own"]);
  await as("ana");
  await expect(page.getByText("Made signed out").first()).toBeVisible();
  await expect(page.getByText("Ben's own")).toHaveCount(0);
  expect(server.titles("ana")).toEqual(["Made signed out"]);
});
