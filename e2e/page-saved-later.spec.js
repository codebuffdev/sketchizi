import { expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// The server can be asleep when a page is saved. What was drawn has to reach it later, without another edit.
const box = (id, x) => ({ id, type: "rectangle", x, y: 200, width: 120, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: `a${x}` });
const drawing = (ids) => ({ elements: ids.map((id, at) => box(id, 1 + at * 200)), appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" });
const notes = { ...drawing([]), extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { schema: 1, title: "Notes", text: "Words from the server\n\nLast line" } } } };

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
      if (server.get === "fail") return json(route, { error: "down" }, 503);
      const answer = { ...row(id), document: server.files[id].doc };
      if (server.slow && (!server.slowId || server.slowId === id)) await new Promise((resolve) => setTimeout(resolve, server.slow));
      return json(route, answer);
    }
    if (id && request.method() === "PUT") {
      if (server.put === "fail") server.refused = (server.refused || 0) + 1;
      if (server.put === "fail") return json(route, { error: "down" }, 503);
      const file = server.files[id];
      if (String(request.headers()["if-match"]).replace(/\D/g, "") !== String(file.rev)) return json(route, { error: "conflict", code: "revision_conflict" }, 409);
      file.rev += 1; file.doc = bodyOf(request);
      return json(route, { id, revision: file.rev });
    }
    if (path === "/api/workspace/limits") return json(route, { admin: true, maxDiagrams: 100, diagramCount: 1 });
    if (/diagrams$/.test(path) && request.method() === "POST") { server.files.d4 = { name: "New", rev: 1, doc: bodyOf(request).document }; server.posted = bodyOf(request); return json(route, { id: "d4", projectId: "p1", name: "New", revision: 1 }); }
    if (id) return json(route, row(id));
    return json(route, {});
  });
  page.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  await openList(page, "/?dashboard=1");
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

const bar = (tab) => tab.getByRole("toolbar", { name: "Drawing in this page" });
async function stroke(tab, x = 500, y = 380) {
  await tab.mouse.move(x, y); await tab.mouse.down();
  for (let step = 1; step <= 12; step += 1) await tab.mouse.move(x + step * 14, y + Math.sin(step / 2) * 50);
  await tab.mouse.up(); await tab.waitForTimeout(150);
}
async function slash(tab) {
  await tab.locator(".mdb[contenteditable=true], .mdb [contenteditable=true]").filter({ hasText: "Last line" }).first().click();
  await tab.keyboard.press("End"); await tab.keyboard.press("Enter");
  await tab.keyboard.type("/draw"); await tab.keyboard.press("Enter");
  await expect(bar(tab)).toBeVisible(); await tab.waitForTimeout(250);
}
const drawn = (server) => server.files.d3.doc.elements.filter((element) => !element.isDeleted).length;
async function openNotes(page) { await card(page, "Notes").click(); await expect(page.locator(".mdb").getByText("Last line").first()).toBeVisible(); await page.waitForTimeout(500); }

/** The block is on the server, the drawing in it is not: the state people found as "Nothing drawn here yet". */
async function drawWhileAsleep(page) {
  const server = await start(page);
  await openNotes(page); await slash(page);
  await expect.poll(() => server.files.d3.doc.extensions.sketchiziWorkspace.markdownDoc.text).toContain("drawing:");
  server.put = "fail";
  await stroke(page); await bar(page).getByRole("button", { name: "Done" }).click();
  await expect.poll(() => server.refused).toBeGreaterThan(0);
  expect(drawn(server)).toBe(0);
  return server;
}
const wake = (server) => { server.put = ""; };

test("the drawing is sent by itself once the server is back", async ({ page }) => {
  const server = await drawWhileAsleep(page);
  wake(server);
  await expect.poll(() => drawn(server), { timeout: 20_000 }).toBe(1);
  const { rev } = server.files.d3;
  await page.waitForTimeout(3000);
  expect(server.files.d3.rev).toBe(rev); // sent once, not over and over
});

test("the drawing is sent when the page is opened again in another visit", async ({ page }) => {
  const server = await drawWhileAsleep(page);
  server.get = "fail";
  await page.reload();
  await expect(page.locator(".mdb-drawing-picture svg path").first()).toBeVisible({ timeout: 20_000 });
  wake(server); server.get = "";
  await page.reload();
  await expect.poll(() => drawn(server), { timeout: 20_000 }).toBe(1);
  await expect(page.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
});

test("the drawing is sent when the person comes back from another tab", async ({ page }) => {
  const server = await drawWhileAsleep(page);
  await openList(page); await card(page, "My plan").click(); await expect(page.locator(DASHBOARD)).toHaveCount(0);
  await page.waitForTimeout(1000);
  wake(server);
  await page.locator(".canvas-tab-item").filter({ hasText: "Notes" }).getByRole("tab").click();
  await expect.poll(() => drawn(server), { timeout: 20_000 }).toBe(1);
  await expect(page.locator(".mdb-drawing-picture svg path").first()).toBeVisible();
});
