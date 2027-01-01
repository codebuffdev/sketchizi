import { expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// Cloud files: earlier versions, signing out, and saves that are neither lost, doubled nor made for nothing.
const shape = (id, type, x, more = {}) => ({ id, type, x, y: 200, width: 120, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more });
const drawing = (...elements) => ({ elements, appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" });
const joined = () => drawing(
  shape("a", "rectangle", 100, { index: "a0", boundElements: [{ id: "arrow", type: "arrow" }] }),
  shape("b", "rectangle", 500, { index: "a1", y: 330, boundElements: [{ id: "arrow", type: "arrow" }] }),
  shape("arrow", "arrow", 230, { index: "a2", y: 245, width: 200, height: 20, points: [[0, 0], [200, 20]], startBinding: { elementId: "a", focus: 0, gap: 4 }, endBinding: { elementId: "b", focus: 0, gap: 4 }, startArrowhead: null, endArrowhead: "arrow", elbowed: false, lastCommittedPoint: null }),
);
const DAY = "2026-12-20T10:00:00Z";

async function start(page, files) {
  const server = { files, calls: [], created: [], refuse: null, signedIn: true, versions: {} };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
  const row = (id) => ({ id, projectId: "p1", name: files[id].name, format: "excalidraw", revision: files[id].rev, createdAt: DAY, updatedAt: DAY, serializedBytes: 900, outline: { extensions: {}, elements: [] } });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const path = url.pathname.replace("/api/workspace", ""), id = path.match(/^\/diagrams\/(d\d)/)?.[1];
    if (path === "/api/auth/me") return json(route, server.signedIn ? { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } } : { authenticated: false });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/auth/logout") { server.signedIn = false; return route.fulfill({ status: 204 }); }
    if (!url.pathname.startsWith("/api/workspace")) return json(route, {});
    server.calls.push(`${method} ${path}${url.search}`);
    if (!server.signedIn) return json(route, { error: "Sign in.", code: "unauthorized" }, 401);
    const refusal = method !== "GET" && server.refuse?.(method, path, request);
    if (refusal) return refusal === "lost" ? route.abort() : json(route, { error: refusal.error, code: "refused" }, refusal.status);
    if (path === "/projects") return json(route, { projects: [{ id: "p1", name: "Work", updatedAt: DAY }] });
    if (path === "/projects/p1/diagrams") return json(route, Object.keys(files).map(row));
    if (path === "/diagrams") { const body = bodyOf(request); server.created.push(body); return json(route, { id: `n${server.created.length}`, revision: 1, projectId: "p1", name: body.name, document: body.document }, 201); }
    if (path.endsWith("/versions")) return json(route, (server.versions[id] || []).map(({ document: _document, ...version }) => version));
    if (path.includes("/versions/")) { const version = server.versions[id].find((item) => path.endsWith(`/${item.revision}`)); return json(route, { id, revision: version.revision, document: version.document }); }
    if (id && method === "GET") return json(route, { ...row(id), document: files[id].doc });
    if (id && method === "PUT") {
      server.packed = request.headers()["x-sketchizi-encoding"] === "gzip";
      files[id].doc = bodyOf(request);
      return json(route, { id, revision: files[id].rev += 1 });
    }
    return json(route, id ? row(id) : {});
  });
  await page.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText(files.d1.name, { timeout: 20_000 });
  await page.waitForTimeout(2000);
  return server;
}
const plan = () => ({ d1: { name: "My plan", rev: 3, doc: drawing(shape("a", "rectangle", 100, { index: "a0" })) } });
const saves = (server) => server.calls.filter((call) => call.startsWith("PUT")).length;
async function drawBox(page, x, y) {
  await page.keyboard.press("r");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
}
async function signOut(page) {
  await page.locator(".auth-account-control button").first().click();
  await page.getByRole("menuitem", { name: /sign out/i }).or(page.getByRole("button", { name: /sign out/i })).first().click();
}

test("opening a file reads it once and saves nothing, also when its arrows are recalculated", async ({ page }) => {
  const server = await start(page, { d1: { name: "Joined", rev: 3, doc: joined() } });
  await page.waitForTimeout(1500);
  expect(server.calls.filter((call) => call.includes("/diagrams/d1"))).toEqual(["GET /diagrams/d1"]);
  await drawBox(page, 700, 600);
  await expect.poll(() => saves(server)).toBe(1);
  expect(server.files.d1.doc.elements.map((element) => element.type).sort()).toEqual(["arrow", "rectangle", "rectangle", "rectangle"]);
});

test("an earlier cloud version opens as a copy, and the file stays as it is", async ({ page }) => {
  const server = await start(page, plan());
  server.versions.d1 = [{ revision: 2, savedAt: "2026-12-19T09:30:00Z", serializedBytes: 2048, document: drawing(shape("old-1", "ellipse", 100), shape("old-2", "ellipse", 300)) }];
  await page.locator(".canvas-tab-item.is-active .ob-save").click();
  await page.getByRole("menuitem", { name: /history/i }).or(page.getByRole("button", { name: /history/i })).first().click();
  await page.getByRole("button", { name: "Version Control" }).click();
  await expect(page.locator(".vh-row").filter({ hasText: "Cloud version" })).toContainText("2 KB");
  await page.getByRole("button", { name: /^Open a copy of the cloud version/ }).click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("My plan (");
  await drawBox(page, 700, 600);
  await page.waitForTimeout(1500);
  expect(server.files.d1.doc.elements.map((element) => element.id)).toEqual(["a"]);
});

test("signing out closes the account's files", async ({ page }) => {
  await start(page, plan());
  await signOut(page);
  await expect(page.locator(".canvas-tab-item")).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.getByText("My plan")).toHaveCount(0);
});

test("what is not in the account stays open after signing out, and nothing is sent for the files that close", async ({ page }) => {
  const server = await start(page, plan());
  await page.keyboard.press("Control+n");
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await page.waitForTimeout(800);
  await page.locator(".canvas-tab-item").first().click();
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("My plan");
  await page.waitForTimeout(500);
  const before = saves(server);
  await signOut(page);
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
  await expect(page.locator(".canvas-tab-item")).not.toContainText("My plan");
  await page.waitForTimeout(1200);
  expect(saves(server)).toBe(before);
  await expect(page.getByText(/could not save/i)).toHaveCount(0);
});

test("a file whose last save failed stays open after signing out", async ({ page }) => {
  const server = await start(page, plan());
  server.refuse = (method) => method === "PUT" && { status: 413, error: "This drawing is over the size limit." };
  await drawBox(page, 700, 600);
  await expect(page.getByText("This drawing is over the size limit.")).toBeVisible();
  await expect(page.getByTestId("sync-notice")).toHaveCount(0); // said once
  await signOut(page);
  await page.waitForTimeout(1000);
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
});

test("what could not be saved while signed out is sent after signing in, without another edit", async ({ page }) => {
  const server = await start(page, plan());
  server.signedIn = false;
  await drawBox(page, 700, 600);
  await expect(page.locator(".cloud-editor-save-status-error")).toBeVisible();
  expect(server.files.d1.doc.elements.length).toBe(1);
  server.signedIn = true; // in another window
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => server.files.d1.doc.elements.length).toBe(2);
  await expect(page.locator(".cloud-editor-save-status-error")).toBeHidden();
});

test("a large drawing is uploaded compressed", async ({ page }) => {
  const files = plan();
  files.d1.doc = drawing(...Array.from({ length: 80 }, (_, at) => shape(`s${at}`, "rectangle", at * 10)));
  const server = await start(page, files);
  await drawBox(page, 700, 600);
  await expect.poll(() => saves(server)).toBe(1);
  expect(server.packed).toBe(true);
  expect(files.d1.doc.elements.length).toBe(81);
});

test("a file with shapes that cannot be read says so", async ({ page }) => {
  await start(page, plan());
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], "newer.excalidraw", { type: "application/json" }));
    document.querySelector(".excalidraw canvas.interactive").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, clientX: 600, clientY: 400 }));
  }, JSON.stringify({ type: "excalidraw", version: 2, elements: [shape("a", "rectangle", 0), shape("x", "hologram", 200), shape("y", "hologram", 400)], appState: {}, files: {} }));
  await expect(page.getByText("Opened newer.excalidraw without 2 shapes that could not be read")).toBeVisible();
});

test("trying again after a lost answer makes the same file, not a second one", async ({ page }) => {
  const server = await start(page, plan());
  await page.goto("/?dashboard=1");
  const lost = [];
  server.refuse = (method, path, request) => method === "POST" && path === "/diagrams" && lost.push(bodyOf(request).clientId) && "lost";
  const make = async () => {
    await page.getByRole("button", { name: "New file" }).first().click();
    await page.getByRole("menuitem", { name: "Canvas" }).first().click();
  };
  await make();
  await expect.poll(() => lost.length).toBe(1);
  await page.waitForTimeout(500);
  server.refuse = null;
  await make();
  await expect.poll(() => server.created.length).toBe(1);
  expect(lost[0]).toBeTruthy();
  expect(server.created[0].clientId).toBe(lost[0]);
});

/** My plan, open and saved, with an empty canvas beside it. */
async function startWithTwoTabs(page) {
  const server = await start(page, plan());
  await page.keyboard.press("Control+n");
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await page.waitForTimeout(600);
  await page.locator(".canvas-tab-item").first().click();
  await page.waitForTimeout(600);
  return server;
}
async function closesWithoutAsking(page) {
  await page.locator(".canvas-tab-item").filter({ hasText: "My plan" }).locator(".canvas-tab-close").dispatchEvent("click"); // a tab in the background hides its button
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
}
async function lookAround(page) {
  await page.mouse.move(600, 400);
  await page.mouse.wheel(40, 60);
  await page.mouse.click(745, 602);
  await page.waitForTimeout(600);
}

test("closing a saved cloud file asks nothing after it was only looked at", async ({ page }) => {
  const server = await startWithTwoTabs(page);
  await drawBox(page, 700, 600);
  await expect.poll(() => server.files.d1.doc.elements.length).toBe(2);
  await page.waitForTimeout(600);
  await lookAround(page);
  await closesWithoutAsking(page);
});

test("closing a cloud file from another tab asks nothing either", async ({ page }) => {
  await startWithTwoTabs(page);
  await lookAround(page);
  await page.locator(".canvas-tab-item").nth(1).click();
  await page.waitForTimeout(800);
  await closesWithoutAsking(page);
});

test("a change of this very moment is sent before its file closes", async ({ page }) => {
  const server = await startWithTwoTabs(page);
  await drawBox(page, 400, 600);
  await closesWithoutAsking(page);
  expect(server.files.d1.doc.elements.length).toBe(2);
});

test("the only open file: a change of this very moment reaches the cloud before it closes", async ({ page }) => {
  const server = await start(page, plan());
  await drawBox(page, 700, 600);
  await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).click();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(server.files.d1.doc.elements.length).toBe(2);
});

test("closing still asks when the cloud could not take the last change", async ({ page }) => {
  const server = await start(page, plan());
  server.refuse = (method) => method === "PUT" && { status: 413, error: "This drawing is over the size limit." };
  await drawBox(page, 700, 600);
  await page.locator(".canvas-tab-item").getByRole("button", { name: /^Close/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Some changes aren’t synced yet.");
  await expect(page.locator(".canvas-tab-item")).toHaveCount(1);
});

test("the place of a file in its project is told in the tab's menu, and the top bar is free of it", async ({ page }) => {
  const other = (name) => ({ name, rev: 1, doc: drawing(shape("a", "rectangle", 100, { index: "a0" })) });
  await start(page, { ...plan(), d2: other("Second"), d3: other("Third") });
  await expect(page.locator(".desktop-app-top-controls")).not.toContainText("/3");
  await page.locator(".canvas-tab-item.is-active .ob-save").click();
  await expect(page.locator(".ob-save-size").filter({ hasText: "In this project" })).toContainText(/File [1-3] of 3/);
});
