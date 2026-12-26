import { expect, test } from "@playwright/test";

// A canvas inside a Markdown page whose own canvas is gone: the saved picture is fitted into the block, goes with the
// page's theme and is what the minimap shows. And files opened from the menu for a new tab.
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900"><rect x="0" y="0" width="600" height="900" fill="#ffffff"></rect>'
  + '<path d="M60 700 L540 700 L540 840 L60 840 Z" stroke="#1e1e1e" stroke-width="4" fill="none"></path><path d="M300 100 L300 700" stroke="#1e1e1e" stroke-width="6" fill="none"></path></svg>';
const text = `# Notes\n\n\`\`\`sketchizi-diagram\nsketchizi://tab/gone\nname: Canvas 1\nat: 1766700000000\nsvg: ${Buffer.from(SVG).toString("base64")}\n\`\`\`\n\nLast line`;
const page = { elements: [], appState: {}, files: {}, metadata: {}, format: "excalidraw", extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { schema: 1, title: "Notes", text } } } };

async function open(tab, theme) {
  await tab.addInitScript((value) => localStorage.setItem("diagram-app-theme", value), theme);
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await tab.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return json(route, { authenticated: true, user: { id: "u1", email: "synthetic@example.test", name: "Synthetic" } });
    if (path === "/api/auth/csrf") return json(route, { csrfToken: "t", token: "t" });
    if (path === "/api/workspace/diagrams/d1") return json(route, { id: "d1", projectId: "p1", name: "Notes", format: "excalidraw", revision: 3, document: page });
    return json(route, path.startsWith("/api/workspace") ? { projects: [], diagrams: [] } : {});
  });
  await tab.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(tab.getByText("Last line").first()).toBeVisible({ timeout: 20_000 });
}
const menu = async (tab) => {
  await tab.locator(".canvas-tabs-create-wrap > button").first().click();
  await expect(tab.getByRole("menuitem", { name: /This computer/ })).toBeVisible();
};

for (const theme of ["dark", "light"]) {
  test(`a saved canvas picture is whole, follows the ${theme} page and shows in the minimap`, async ({ page: tab }) => {
    await open(tab, theme);
    const block = tab.locator(".mdb-diagram-embed"), view = block.locator(".sk-diagram");
    await expect(block.locator(".sk-diagram-svg svg")).toBeVisible();
    await expect(block).toContainText("Canvas 1 (saved picture)");
    expect(await view.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
    await expect(view).toHaveClass(theme === "dark" ? /is-tinted/ : /^sk-diagram$/);
    // The box is at the bottom of the picture and a single line leads to it, so the lower part of the miniature has more ink.
    const ink = () => tab.evaluate(() => {
      const canvas = document.querySelector(".mdt-minimap canvas");
      const { data, width, height } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      const rows = [];
      for (let y = 0; y < height; y += 1) { let count = 0; for (let x = 0; x < width; x += 1) if (data[(y * width + x) * 4 + 3] > 90) count += 1; rows.push(count); }
      return { thin: rows.filter((count) => count > 0 && count < width * 0.1).length, wide: rows.filter((count) => count > width * 0.2).length };
    });
    await expect.poll(async () => (await ink()).thin).toBeGreaterThan(8);
    expect((await ink()).wide).toBeGreaterThan(0);
  });
}

test("Saved Files opens from the menu for a new tab", async ({ page: tab }) => {
  await open(tab, "dark");
  const tabs = await tab.locator(".canvas-tab-main, [role=tab]").count();
  await menu(tab);
  await tab.getByRole("menuitem", { name: /Saved Files/ }).click();
  await expect(tab.getByRole("dialog").or(tab.locator("[class*=dashboard]")).first()).toBeVisible();
  expect(await tab.locator(".canvas-tab-main, [role=tab]").count()).toBe(tabs);
});

test("a file of this computer opens in its own tab, and cancelling leaves no empty tab", async ({ page: tab }) => {
  await tab.addInitScript(() => { delete window.showOpenFilePicker; });
  await open(tab, "dark");
  const tabs = tab.getByRole("tab"), before = await tabs.count();
  await menu(tab);
  const first = tab.waitForEvent("filechooser");
  await tab.getByRole("menuitem", { name: /This computer/ }).click();
  const chooser = await first;
  await tab.waitForTimeout(400);
  expect(await tabs.count()).toBe(before); // nothing yet: this is also what a cancelled picker leaves
  const element = { id: "box", type: "frame", name: "Router room", x: 6000, y: 4000, width: 200, height: 100, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false };
  await chooser.setFiles({ name: "Router plan.excalidraw", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ type: "excalidraw", version: 2, elements: [element], appState: {}, files: {} })) });
  await expect(tabs.filter({ hasText: "Router plan" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs).toHaveCount(before + 1);
  // The drawing is there and moved into view, although it lies far from the corner.
  await expect(tab.locator(".frame-name", { hasText: "Router room" })).toBeInViewport();
  await expect(tab.locator(".mdb-diagram-embed")).toHaveCount(0);
});

test("edited as a canvas, the block follows that canvas and still goes with the page", async ({ page: tab }) => {
  await open(tab, "dark");
  const block = tab.locator(".mdb-diagram-embed");
  await block.getByRole("button", { name: "Edit as canvas" }).click();
  await expect(tab.getByRole("tab")).toHaveCount(2);
  await tab.getByRole("tab", { name: /Notes/ }).click();
  await expect(block).toContainText("(live)");
  await expect(block.locator(".sk-diagram-svg svg")).toBeVisible();
  await expect(block.locator(".sk-diagram")).toHaveClass(/is-tinted|is-dark/);
  await expect(block.locator(".sk-diagram-banner")).toHaveCount(0);
});

test("a frozen picture has a theme switch of its own, which is saved with the page", async ({ page: tab }) => {
  await open(tab, "dark");
  const block = tab.locator(".mdb-diagram-embed"), view = block.locator(".sk-diagram");
  await block.getByRole("button", { name: "Keep as static" }).click();
  await expect(block).toContainText("Canvas 1 (static)");
  await expect(view).toHaveClass(/is-tinted/);
  await block.getByRole("button", { name: "Switch this diagram to light theme" }).click();
  await expect(view).toHaveClass(/^sk-diagram$/);
  await tab.waitForTimeout(800);
  await tab.goto("/?editor=1");
  await expect(view).toHaveClass(/^sk-diagram$/, { timeout: 20_000 });
  await block.getByRole("button", { name: "Switch this diagram to dark theme" }).click();
  await expect(view).toHaveClass(/is-tinted/);
});
