import { chromium, expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// Work that must not be lost: a saved file stays what it is when another file is opened, when two devices edit it, when a file on
// this computer changes elsewhere, and when one moves on before it has arrived.
const box = (id, x, more = {}) => ({ id, type: "rectangle", x, y: 200, width: 120, height: 90, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "#a5d8ff", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: `a${id.charCodeAt(4)}`, ...more });
const drawing = (...elements) => ({ elements, appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" });
const local = (...ids) => JSON.stringify({ type: "excalidraw", version: 2, source: "test", elements: ids.map((id, at) => box(id, at * 200)), appState: {}, files: {} });
const live = (doc) => doc.elements.filter((element) => !element.isDeleted);
const idsOf = (doc) => live(doc).map((element) => element.id).sort();

async function start(page, address) {
  const server = { slow: {}, created: [], reads: 0, files: {
    d1: { name: "My plan", rev: 3, doc: drawing(box("box-a", 100), box("box-b", 300)) }, d2: { name: "Second plan", rev: 1, doc: drawing(box("box-c", 100)) },
  } };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
  const row = (id) => ({ id, projectId: "p1", name: server.files[id].name, format: "excalidraw", revision: server.files[id].rev, updatedAt: "2026-12-20T10:00:00Z" });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname, id = path.match(/^\/api\/workspace\/diagrams\/(d\d)$/)?.[1];
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/workspace/projects") return json(route, { projects: [{ id: "p1", name: "Work", diagramCount: 2, updatedAt: "2026-12-20T10:00:00Z" }] });
    if (path === "/api/workspace/projects/p1/diagrams") return json(route, { diagrams: Object.keys(server.files).map(row) });
    if (path === "/api/workspace/diagrams" && request.method() === "POST") {
      const body = bodyOf(request);
      if (server.created.some((file) => file.name === body.name)) return json(route, { error: "The name is taken.", code: "duplicate_diagram_name" }, 409);
      server.created.push(body);
      return json(route, { id: `n${server.created.length}`, revision: 1, ...body }, 201);
    }
    if (id && request.method() === "GET") {
      server.reads += 1;
      if (server.slow[id]) await new Promise((resolve) => setTimeout(resolve, server.slow[id]));
      return json(route, { ...row(id), document: server.files[id].doc });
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
  await page.addInitScript(() => {
    // Files in the browser's own store stand in for files on disk. `window.disk` names the one that is picked.
    const root = () => navigator.storage.getDirectory();
    FileSystemFileHandle.prototype.queryPermission = async () => "granted";
    FileSystemFileHandle.prototype.requestPermission = async () => "granted";
    window.writeDisk = async (name, text) => { const file = await (await (await root()).getFileHandle(name, { create: true })).createWritable(); await file.write(text); await file.close(); };
    window.readDisk = async (name) => { // again when the app is just writing to it
      for (let left = 10; ; left -= 1) try { return await (await (await (await root()).getFileHandle(name)).getFile()).text(); } catch (error) { if (!left) throw error; await new Promise((resolve) => setTimeout(resolve, 100)); }
    };
    window.showOpenFilePicker = async () => [await (await root()).getFileHandle(window.disk)];
    window.showSaveFilePicker = async () => (await root()).getFileHandle("another.sketchizi", { create: true });
  });
  if (address) await page.goto(address);
  return server;
}
const LINK = (id) => `/?editor=1&cloudDiagramId=${id}&cloudProjectId=p1`;
const active = (page) => page.locator(".canvas-tab-item.is-active");
async function drawBox(page, x, y) {
  await page.keyboard.press("r");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
}
async function openLink(page, id) {
  const server = await start(page, LINK(id));
  await expect(active(page)).toContainText(server.files[id].name, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  return server;
}
const pick = (page, name, text) => page.evaluate(async ([file, content]) => { await window.writeDisk(file, content); window.disk = file; }, [name, text]);

test("a file from this computer never takes the place of the cloud file that is open", async ({ page }) => {
  const server = await openLink(page, "d1");
  await pick(page, "local.excalidraw", local("box-x"));
  await page.keyboard.press("Control+o");
  await expect(page.getByText("Opened local.excalidraw")).toBeVisible();
  await expect(active(page)).toContainText("local");
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await drawBox(page, 700, 500);
  await page.waitForTimeout(2500); // more than the wait before a cloud save
  expect(idsOf(server.files.d1.doc)).toEqual(["box-a", "box-b"]);
});

test("nor does one that is dropped on the canvas", async ({ page }) => {
  const server = await openLink(page, "d1");
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], "dropped.excalidraw", { type: "application/json" }));
    document.querySelector(".excalidraw canvas.interactive").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, clientX: 600, clientY: 400 }));
  }, local("box-x"));
  await expect(page.getByText("Opened dropped.excalidraw")).toBeVisible();
  await expect(page.locator(".canvas-tab-item")).toHaveCount(2);
  await page.waitForTimeout(2500);
  expect(idsOf(server.files.d1.doc)).toEqual(["box-a", "box-b"]);
});

test("when two devices change the same shape, the version that is not kept is in the conflicted copy", async ({ page }) => {
  const server = await openLink(page, "d1");
  // The other device: one change, saved.
  const file = server.files.d1, there = "#ff0000";
  server.files.d1 = { ...file, rev: 4, doc: drawing(file.doc.elements[0], { ...file.doc.elements[1], backgroundColor: there, version: 2, versionNonce: 77 }) };
  // This one, which has not heard of it: several changes, so its version is the higher one.
  await page.mouse.click(800, 650);
  await page.keyboard.press("Control+a");
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("ArrowRight");
  const colour = (doc) => live(doc).find((element) => element.id === "box-b").backgroundColor;
  await expect(page.getByText("the other version is kept in a conflicted copy")).toBeVisible();
  await expect.poll(() => colour(server.files.d1.doc)).toBe("#a5d8ff");
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // the copy waits for the next round otherwise
  await expect.poll(() => server.created.length, { timeout: 15_000 }).toBe(1);
  expect(server.created[0].name).toBe("My plan (conflicted copy)");
  expect(colour(server.created[0].document)).toBe(there);
});

test("saving asks before it replaces a file that was changed outside Sketchizi", async ({ baseURL, viewport }) => {
  // A normal profile: a private one keeps this browser file store in memory, and reloading with it ends the page on some machines.
  const context = await chromium.launchPersistentContext("", { baseURL, viewport });
  const page = context.pages()[0];
  await start(page, "/?editor=1");
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await pick(page, "plan.sketchizi", local("box-x"));
  await page.keyboard.press("Control+o");
  await expect(page.getByText("Opened plan.sketchizi")).toBeVisible();
  const save = async () => { await page.keyboard.press("Control+s"); await page.locator("[role=dialog] button").filter({ hasText: "This computer" }).first().click(); };
  const onDisk = async (name) => idsOf(await page.evaluate(async (file) => { const text = JSON.parse(await window.readDisk(file)); return text.diagram || text; }, name));
  const question = page.getByRole("alertdialog");
  await drawBox(page, 700, 500);
  await save(); // nobody else wrote to it: no question, now and the next time
  await expect(page.getByText("Drawing saved")).toBeVisible();
  expect((await onDisk("plan.sketchizi")).length).toBe(2);
  await drawBox(page, 850, 500);
  await save();
  await expect.poll(async () => (await onDisk("plan.sketchizi")).length).toBe(3);
  await expect(question).toHaveCount(0);

  await page.evaluate((text) => window.writeDisk("plan.sketchizi", text), local("box-1", "box-2", "box-3", "box-4", "box-5"));
  await save();
  await expect(question).toContainText("changed outside Sketchizi");
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  expect((await onDisk("plan.sketchizi")).length).toBe(5);
  await page.reload(); // it is still known after a reload
  await expect(page.locator(".sketchizi-tool-sidebar")).toBeVisible();
  await page.waitForTimeout(1500);
  await save();
  await question.getByRole("button", { name: "Save as another file" }).click();
  await expect(page.getByText("Saved as another.sketchizi")).toBeVisible();
  expect((await onDisk("plan.sketchizi")).length).toBe(5);
  expect((await onDisk("another.sketchizi")).length).toBe(3);
  await context.close();
});

test("a file that is on its way still arrives in its tab when one moves to another file meanwhile", async ({ page }) => {
  const server = await openLink(page, "d1");
  server.slow = { d2: 5000 };
  await page.goto(LINK("d2"));
  const tabs = page.locator(".canvas-tab-item"), second = tabs.nth(1), first = tabs.nth(0);
  await expect(tabs).toHaveCount(2, { timeout: 20_000 });
  await page.waitForTimeout(500);
  const locked = page.locator(".excalidraw--view-mode");
  await expect(locked).toHaveCount(1); // nothing can be drawn where the file is about to be
  await first.click();
  await expect(locked).toHaveCount(0);
  await page.waitForTimeout(700);
  await drawBox(page, 700, 500);
  await second.click();
  await expect(second).toContainText("Second plan", { timeout: 15_000 });
  await page.waitForTimeout(1500);
  await drawBox(page, 850, 600);
  await expect.poll(() => idsOf(server.files.d2.doc).length, { timeout: 10_000 }).toBe(2);
  expect(idsOf(server.files.d2.doc)).toContain("box-c");
  expect(idsOf(server.files.d1.doc).length).toBe(3);
  expect(idsOf(server.files.d1.doc)).toEqual(expect.arrayContaining(["box-a", "box-b"]));
});

test("and when it arrives while another file is open", async ({ page }) => {
  const server = await openLink(page, "d1");
  server.slow = { d2: 2500 };
  await page.goto(LINK("d2"));
  const tabs = page.locator(".canvas-tab-item");
  await expect(tabs).toHaveCount(2, { timeout: 20_000 });
  await tabs.nth(0).click();
  await expect(tabs.nth(1)).toContainText("Second plan", { timeout: 15_000 });
  await tabs.nth(1).click();
  await page.waitForTimeout(1500);
  await drawBox(page, 850, 600);
  await expect.poll(() => idsOf(server.files.d2.doc).length, { timeout: 10_000 }).toBe(2);
  expect(idsOf(server.files.d1.doc)).toEqual(["box-a", "box-b"]);
});

test("a tab whose file cannot be loaded can be drawn on again", async ({ page }) => {
  await start(page);
  await page.route("**/api/workspace/diagrams/d1", (route) => new Promise((resolve) => setTimeout(resolve, 2500)).then(() => route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"Diagram not found."}' })));
  await page.goto(LINK("d1"));
  const locked = page.locator(".excalidraw--view-mode");
  await expect(locked).toHaveCount(1, { timeout: 20_000 });
  await expect(locked).toHaveCount(0, { timeout: 15_000 });
});
