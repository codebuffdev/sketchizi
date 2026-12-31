import { expect, test } from "@playwright/test";
import { bodyOf } from "./request-body.js";

// A Markdown page can hold a drawing next to its text. Saving, merging and switching tabs must keep both.
const box = (id, x) => ({ id, type: "rectangle", x, y: 200, width: 80, height: 60, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: `a${id.charCodeAt(4) - 97}` });
const page = (text, ids) => ({
  elements: ids.map((id, at) => box(id, 100 + at * 200)), appState: {}, files: {}, metadata: {}, format: "excalidraw",
  extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { schema: 1, title: "Notes", text } } },
});
const START = "First line\n\nMiddle line\n\nLast line";
const textOf = (doc) => doc.extensions.sketchiziWorkspace.markdownDoc.text;
const idsOf = (doc) => doc.elements.map((element) => element.id).sort();

async function open(page_) {
  const server = { rev: 3, doc: page(START, ["box-a", "box-b"]), puts: 0, conflicts: 0 };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page_.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/workspace/diagrams/d1") {
      if (request.method() === "GET") return json(route, { id: "d1", projectId: "p1", name: "Notes", format: "excalidraw", revision: server.rev, document: server.doc });
      if (request.method() === "PUT") {
        if (String(request.headers()["if-match"]).replace(/\D/g, "") !== String(server.rev)) { server.conflicts += 1; return json(route, { error: "conflict", code: "revision_conflict" }, 409); }
        server.rev += 1; server.puts += 1; server.doc = bodyOf(request);
      }
      return json(route, { id: "d1", revision: server.rev });
    }
    return json(route, path.startsWith("/api/workspace") ? { projects: [], diagrams: [] } : {});
  });
  page_.on("dialog", (dialog) => dialog.accept().catch(() => {}));
  await page_.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(page_.getByText("Last line").first()).toBeVisible({ timeout: 20_000 });
  return server;
}

async function typeAfter(page_, line, words) {
  await page_.locator(".mdb[contenteditable=true], .mdb [contenteditable=true]").filter({ hasText: line }).first().click();
  await page_.keyboard.press("End");
  await page_.keyboard.type(words);
}

/** Another computer saves the page. */
const saveElsewhere = (server, text, ids) => { server.rev += 1; server.doc = page(text, ids); };

test("typing in a page keeps its drawing, also after a reload", async ({ page: tab }) => {
  const server = await open(tab);
  await typeAfter(tab, "Last line", " typed");
  await expect.poll(() => textOf(server.doc)).toContain("Last line typed");
  expect(idsOf(server.doc)).toEqual(["box-a", "box-b"]);
  await tab.waitForTimeout(700); // the tab itself is written to this browser
  await tab.goto("/?editor=1");
  await expect(tab.getByText("Last line typed").first()).toBeVisible({ timeout: 20_000 });
  await typeAfter(tab, "Last line typed", " again");
  await expect.poll(() => textOf(server.doc)).toContain("Last line typed again");
  expect(idsOf(server.doc)).toEqual(["box-a", "box-b"]);
});

test("a drawing changed on another computer is merged with words typed here", async ({ page: tab }) => {
  const server = await open(tab);
  saveElsewhere(server, START.replace("First line", "First line from elsewhere"), ["box-b", "box-c"]);
  await typeAfter(tab, "Last line", " typed");
  await expect.poll(() => textOf(server.doc)).toContain("Last line typed");
  expect(server.conflicts).toBeGreaterThan(0);
  expect(textOf(server.doc)).toContain("First line from elsewhere");
  expect(idsOf(server.doc)).toEqual(["box-b", "box-c"]);
  // The page now holds the merged version: the next save must not take the other computer's work away again.
  await typeAfter(tab, "Last line typed", " again");
  await expect.poll(() => textOf(server.doc)).toContain("Last line typed again");
  expect(textOf(server.doc)).toContain("First line from elsewhere");
  expect(idsOf(server.doc)).toEqual(["box-b", "box-c"]);
});

test("switching tabs brings in words and drawings from another computer", async ({ page: tab }) => {
  const server = await open(tab);
  await tab.waitForTimeout(500);
  saveElsewhere(server, START.replace("First line", "First line from elsewhere"), ["box-a", "box-b", "box-c"]);
  const puts = server.puts;
  await tab.keyboard.press("Escape");
  await tab.getByRole("button", { name: "Create new tab" }).click();
  await tab.getByRole("menuitem", { name: /^Infinity/ }).click();
  await expect.poll(() => server.puts).toBeGreaterThan(puts);
  await tab.waitForTimeout(500);
  await tab.getByRole("tab", { name: /Notes/ }).first().click();
  await typeAfter(tab, "Last line", " typed");
  await expect.poll(() => textOf(server.doc)).toContain("Last line typed");
  expect(textOf(server.doc)).toContain("First line from elsewhere");
  expect(idsOf(server.doc)).toEqual(["box-a", "box-b", "box-c"]);
});
