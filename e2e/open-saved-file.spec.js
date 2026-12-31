import { expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// A saved file opens in place: the list stays until the file is here, then the file shows. No reload, no other page in between.
const box = (id, x) => ({ id, type: "rectangle", x, y: 200, width: 120, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: `a${x}` });
const drawing = (ids) => ({ elements: ids.map((id, at) => box(id, 1 + at * 200)), appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" });
const notes = { ...drawing([]), extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { schema: 1, title: "Notes", text: "Words from the server" } } } };
const idsOf = (doc) => doc.elements.filter((element) => !element.isDeleted).map((element) => element.id);

async function start(page) {
  const server = { slow: 0, broken: false, files: {
    d1: { name: "My plan", rev: 3, doc: drawing(["box-a", "box-b"]) }, d2: { name: "Second plan", rev: 1, doc: drawing(["box-c"]) }, d3: { name: "Notes", rev: 1, doc: notes },
  } };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
  const row = (id) => ({ id, projectId: "p1", name: server.files[id].name, format: "excalidraw", revision: server.files[id].rev, updatedAt: "2026-12-20T10:00:00Z" });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname, id = path.match(/^\/api\/workspace\/diagrams\/(d\d)$/)?.[1];
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/workspace/projects") return json(route, { projects: [{ id: "p1", name: "Work", diagramCount: 3, updatedAt: "2026-12-20T10:00:00Z" }] });
    if (path === "/api/workspace/projects/p1/diagrams") return json(route, { diagrams: Object.keys(server.files).map(row) });
    if (id && request.method() === "GET") {
      if (server.broken) return json(route, { error: "boom" }, 500);
      const answer = { ...row(id), document: server.files[id].doc };
      if (server.slow && (!server.slowId || server.slowId === id)) await new Promise((resolve) => setTimeout(resolve, server.slow));
      return json(route, answer);
    }
    if (id && request.method() === "PUT") {
      const file = server.files[id];
      if (String(request.headers()["if-match"]).replace(/\D/g, "") !== String(file.rev)) return json(route, { error: "conflict", code: "revision_conflict" }, 409);
      file.rev += 1; file.doc = bodyOf(request);
      return json(route, { id, revision: file.rev });
    }
    if (id) return json(route, row(id));
    return json(route, {});
  });
  page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  await openList(page, "/?dashboard=1");
  await page.evaluate(() => { window.samePage = true; });
  return server;
}
const DASHBOARD = "html[data-sketchizi-dashboard=open]";
const card = (page, name) => page.locator(".pgw-card[data-chapter-id]").filter({ hasText: name }).first();
async function openList(page, address) {
  if (address) await page.goto(address);
  else { await page.getByRole("button", { name: "Files", exact: true }).first().click(); await page.locator(".workspace-popover").getByRole("button", { name: /dashboard|all files/i }).first().click(); }
  await expect(card(page, "My plan")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800); // the pictures of the files are in
}
const active = (page) => page.locator(".canvas-tab-item.is-active");
const samePage = (page) => page.evaluate(() => window.samePage === true);
/** Everything that was on screen while `work` ran. */
async function watch(page, work) {
  await page.evaluate(() => {
    window.seen = [];
    const look = () => {
      const now = document.documentElement.getAttribute("data-sketchizi-dashboard") === "open" ? "list"
        : document.querySelector(".startup-canvas-backdrop") ? "welcome" : document.querySelector(".canvas-tab-item.is-active")?.innerText.trim().split("\n")[0] || "nothing";
      if (window.seen.at(-1) !== now) window.seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  });
  await work();
  return page.evaluate(() => window.seen);
}

test("the list stays until the file is here; edits are saved; a reload brings it back", async ({ page }) => {
  const server = await start(page);
  server.slow = 900;
  const seen = await watch(page, async () => {
    await card(page, "My plan").click();
    await expect(card(page, "My plan")).toContainText("Opening…");
    await expect(active(page)).toContainText("My plan");
    await expect(page.locator(DASHBOARD)).toHaveCount(0);
  });
  expect(seen).toEqual(["list", "My plan"]);
  expect(await samePage(page)).toBe(true);
  server.slow = 0;
  await page.keyboard.press("r");
  await page.mouse.move(560, 520); await page.mouse.down(); await page.mouse.move(700, 600, { steps: 5 }); await page.mouse.up();
  await expect.poll(() => idsOf(server.files.d1.doc).length, { timeout: 15_000 }).toBe(3);
  expect(idsOf(server.files.d1.doc)).toEqual(expect.arrayContaining(["box-a", "box-b"]));
  expect(idsOf(server.files.d2.doc)).toEqual(["box-c"]);
  await page.waitForTimeout(700);
  await page.goto("/?editor=1");
  await expect(active(page)).toContainText("My plan", { timeout: 20_000 });
});

test("a file that is open already gets no second tab, and shows what changed on another computer", async ({ page }) => {
  const server = await start(page);
  await card(page, "My plan").click();
  await expect(active(page)).toContainText("My plan");
  await openList(page);
  await card(page, "Second plan").click();
  await expect(active(page)).toContainText("Second plan");
  server.files.d1.rev += 1;
  server.files.d1.doc = drawing(["box-a", "box-b", "box-z"]);
  await openList(page);
  await card(page, "My plan").click();
  await expect(active(page)).toContainText("My plan");
  await expect(page.locator(".canvas-tab-item").filter({ hasText: "My plan" })).toHaveCount(1);
  await expect(page.locator(DASHBOARD)).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.keyboard.press("r");
  await page.mouse.move(560, 520); await page.mouse.down(); await page.mouse.move(700, 600, { steps: 5 }); await page.mouse.up();
  await expect.poll(() => idsOf(server.files.d1.doc).length, { timeout: 15_000 }).toBe(4);
  expect(idsOf(server.files.d1.doc)).toEqual(expect.arrayContaining(["box-a", "box-b", "box-z"]));
  expect(idsOf(server.files.d2.doc)).toEqual(["box-c"]);
  expect(await samePage(page)).toBe(true);
});

test("a file that cannot be read leaves the list open and says so; the next try works", async ({ page }) => {
  const server = await start(page);
  server.broken = true;
  await card(page, "Second plan").click();
  await expect(page.getByText(/Could not open "Second plan"/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(DASHBOARD)).toHaveCount(1);
  server.broken = false;
  await card(page, "Second plan").click();
  await expect(active(page)).toContainText("Second plan");
  await expect(page.locator(DASHBOARD)).toHaveCount(0);
});

test("of two files clicked one after the other, the last one opens", async ({ page }) => {
  const server = await start(page);
  Object.assign(server, { slow: 1200, slowId: "d1" });
  await card(page, "My plan").click();
  await card(page, "Second plan").click();
  await expect(active(page)).toContainText("Second plan");
  await page.waitForTimeout(1600);
  await expect(active(page)).toContainText("Second plan");
  await expect(page.locator(".canvas-tab-item").filter({ hasText: "My plan" })).toHaveCount(0);
});

test("from the welcome page, a Markdown file opens as Markdown", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Back to canvas" }).click();
  while (await page.locator(".canvas-tab-item").count()) {
    await page.locator(".canvas-tab-item").first().getByRole("button", { name: /^Close/ }).click();
    await page.waitForTimeout(300);
  }
  await expect(page.locator(".startup-canvas-backdrop")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("sketchizi:open-dashboard")));
  await expect(card(page, "Notes")).toBeVisible();
  const seen = await watch(page, async () => {
    await card(page, "Notes").click();
    await expect(page.locator(DASHBOARD)).toHaveCount(0);
    await expect(page.locator(".mdb").getByText("Words from the server").first()).toBeVisible();
  });
  expect(seen).toEqual(["list", "Notes"]);
  expect(await samePage(page)).toBe(true);
});

test("the small Saved Files window opens a file in place too", async ({ page }) => {
  const server = await start(page);
  await page.getByRole("button", { name: "Back to canvas" }).click();
  await page.getByRole("button", { name: "Files", exact: true }).first().click();
  server.slow = 700;
  const row = page.locator(".workspace-popover-chapter").filter({ hasText: "Second plan" }).first();
  await row.click();
  await expect(row).toContainText("Opening…");
  await expect(active(page)).toContainText("Second plan");
  await expect(row).toHaveCount(0);
  expect(await samePage(page)).toBe(true);
});

/** Whether anything is painted on the canvas. */
const painted = (page) => page.evaluate(() => {
  const canvas = document.querySelector("canvas.static"), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let other = 0;
  for (let at = 0; at < data.length; at += 4) if (Math.abs(data[at] - data[0]) > 60) other += 1;
  return other > 100;
});
const closeAll = async (page) => {
  while (await page.locator(".canvas-tab-item").count()) {
    await page.locator(".canvas-tab-item").first().getByRole("button", { name: /^Close/ }).click();
    await page.waitForTimeout(300);
  }
  await expect(page.locator(".startup-canvas-backdrop")).toBeVisible();
};

for (const reload of [false, true]) {
  test(`with no tab open${reload ? ", after a reload," : ""} a drawing opens with what is in it, and an edit keeps the rest`, async ({ page }) => {
    const server = await start(page);
    await page.getByRole("button", { name: "Back to canvas" }).click();
    await closeAll(page);
    if (reload) { await page.waitForTimeout(600); await page.reload(); await expect(page.locator(".startup-canvas-backdrop")).toBeVisible(); }
    for (const [name, id, ids] of [["My plan", "d1", ["box-a", "box-b"]], ["Second plan", "d2", ["box-c"]]]) {
      await page.evaluate(() => window.dispatchEvent(new Event("sketchizi:open-dashboard")));
      await card(page, name).click();
      await expect(page.locator(DASHBOARD)).toHaveCount(0);
      await expect(active(page)).toContainText(name);
      await expect.poll(() => painted(page)).toBe(true);
      await page.waitForTimeout(800); // and it stays
      expect(await painted(page)).toBe(true);
      await page.keyboard.press("r");
      await page.mouse.move(700, 600); await page.mouse.down(); await page.mouse.move(820, 680, { steps: 5 }); await page.mouse.up();
      await expect.poll(() => idsOf(server.files[id].doc).length, { timeout: 10_000 }).toBe(ids.length + 1);
      expect(idsOf(server.files[id].doc)).toEqual(expect.arrayContaining(ids));
      await page.waitForTimeout(500);
      await closeAll(page);
    }
  });
}

test("a board saved as Thinking Board 4 is listed, found and opened as Brainstorm 4; the server's copy is not renamed", async ({ page }) => {
  const server = await start(page);
  const board = { title: "Thinking Board 4", cards: [{ id: "card_a", type: "note", title: "An older idea", body: "", tags: [], x: 200, y: 200, width: 260, height: 60 }], edges: [], clusters: [], scratchpad: [] };
  server.files.d4 = { name: "Thinking Board 4", rev: 1, doc: { ...drawing([]), extensions: { sketchiziWorkspace: { tabMode: "thinking", thinkingBoard: board } } } };
  await page.reload();
  await openList(page, "/?dashboard=1");
  await expect(card(page, "Brainstorm 4")).toBeVisible();
  await expect(page.getByText("Thinking Board")).toHaveCount(0);
  await card(page, "Brainstorm 4").click();
  await expect(active(page)).toContainText("Brainstorm 4");
  await expect(page.locator(".tb-card textarea").first()).toHaveValue("An older idea");
  await page.waitForTimeout(1500);
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/workspace/diagrams/d4"));
  await page.reload();
  await answered; // the server's copy, with its old name, has arrived
  await page.waitForTimeout(1500);
  await expect(active(page)).toContainText("Brainstorm 4", { timeout: 20_000 });
  await expect(page.locator(".tb-card textarea").first()).toHaveValue("An older idea");
  expect(server.files.d4.name).toBe("Thinking Board 4");
});

test("an untouched new Notebook closes without a question, and the welcome page offers one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: /^Notebook/ }).click();
  await expect(page.locator(".mdt-root").getByText("Welcome to your notebook").first()).toBeVisible();
  const tabs = page.locator(".canvas-tab-item");
  await expect(tabs.last()).toContainText("Notebook 1");
  for (let left = await tabs.count(); left > 0; left -= 1) {
    await tabs.last().getByRole("button", { name: /^Close/ }).click();
    await expect(tabs).toHaveCount(left - 1);
  }
  await expect(page.locator(".startup-canvas-option-markdown")).toContainText("Notebook");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/nb-welcome.png` });
});
