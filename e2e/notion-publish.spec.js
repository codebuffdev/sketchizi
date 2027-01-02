import { test, expect } from "@playwright/test";

// End-to-end "Save to Notion" flows in a real browser. The Sketchizi backend is mocked at the network layer
// (page.route), so the test exercises the real UI, snapshot building, uploads and progress polling.
// Set PW_CHANNEL=chrome to use an installed Chrome instead of Playwright's bundled Chromium.
if (process.env.PW_CHANNEL) test.use({ channel: process.env.PW_CHANNEL });

const PARENT = { id: "11111111-2222-3333-4444-555555555555", title: "Engineering", url: "https://www.notion.so/eng", icon: { type: "emoji", value: "🛠️" }, parent: { type: "workspace", title: "Workspace" } };

function mockBackend(page, { connected = true, limit = 5 * 1024 * 1024 } = {}) {
  const state = { requests: [], snapshot: null, publish: null, jobPolls: 0, targets: [] };
  page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const body = request.postData();
    state.requests.push({ method: request.method(), path, headers: request.headers(), body: path === "/api/notion/assets" ? `[${(request.postDataBuffer() || []).length} bytes]` : body });
    if (path === "/api/notion/assets") state.asset = request.postDataBuffer();
    const json = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "/api/auth/me") return json({ authenticated: true, user: { id: "u1", email: "dev@example.com", name: "Dev" }, role: "free", plan: "free" });
    if (path === "/api/auth/csrf") return json({ token: "csrf-e2e", headerName: "X-XSRF-TOKEN", parameterName: "_csrf" });
    if (path === "/api/auth/providers") return json({ google: true, github: false });
    if (path === "/api/notion/status") return json({ configured: true, connected, workspaceName: "Acme", imageWarningLimitBytes: limit, activeJobs: 0 });
    if (path === "/api/notion/targets") return json(state.targets);
    if (path === "/api/notion/history") return json([]);
    if (path === "/api/notion/pages/recent") return json({ recentDestinations: [], recentlyEdited: [PARENT] });
    if (path === "/api/notion/pages") return json({ pages: url.searchParams.get("query")?.toLowerCase().startsWith("eng") ? [PARENT] : [], nextCursor: null, hasMore: false });
    if (path === "/api/notion/assets") return json({ assetId: crypto.randomUUID(), sha256: "x", bytes: 10, contentType: "image/png" }, 201);
    if (path === "/api/notion/snapshots") {
      const sent = JSON.parse(body);
      state.snapshot = sent;
      return json({
        snapshotId: "snap-1", documentId: sent.documentId, documentVersion: 1, hash: "h", title: sent.title, markdown: sent.markdown, canvases: sent.canvases,
        warnings: [{ code: "HEADING_LEVEL", severity: "DEGRADED", message: "Notion has three heading levels; headings 4–6 are published as heading 3.", count: 1 }],
        stats: { blocks: 3, topLevelBlocks: 3, images: 0, totalImageBytes: 0, imageWarningLimitBytes: 5 * 1024 * 1024 },
      }, 201);
    }
    if (path === "/api/notion/publish") {
      state.publish = JSON.parse(body);
      return json({ jobId: "job-1", status: "QUEUED", step: "queued", percent: 0, currentStep: 0, totalSteps: 8 }, 202);
    }
    if (path === "/api/notion/publish/jobs/job-1") {
      state.jobPolls += 1;
      if (state.jobPolls < 2) return json({ jobId: "job-1", status: "RUNNING", step: "append", percent: 60, currentStep: 5, totalSteps: 8 });
      state.targets = [{ id: "t1", notionPageTitle: "Notion launch notes", notionPageUrl: "https://www.notion.so/new-page", available: true, workspaceName: "Acme", lastPublishedVersion: 1, lastJobStatus: "SUCCESS" }];
      return json({ jobId: "job-1", status: "SUCCESS", step: "complete", percent: 100, currentStep: 8, totalSteps: 8, documentVersion: 1, notionPageTitle: "Notion launch notes", notionPageUrl: "https://www.notion.so/new-page" });
    }
    return json({ ok: true });
  });
  return state;
}

async function openMarkdownDocument(page, text, { stayInSource = false } = {}) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create new tab" }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: /^Notebook/ }).click();
  await expect(page.locator(".mdt-root")).toBeVisible({ timeout: 20_000 });
  // Write the page through the Source view (exact Markdown).
  await page.keyboard.press("Control+/");
  const source = page.locator(".mdt-root textarea").first();
  await source.fill(text);
  if (!stayInSource) await page.keyboard.press("Control+/");
}

test("Save to Notion: create a page inside a chosen page and see progress", async ({ page }) => {
  const backend = mockBackend(page);
  await openMarkdownDocument(page, "# Notion launch notes\n\n#### Small heading\n\nShip **it**.\n\n- one\n- two");

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Connected to Workspace: Acme/)).toBeVisible();
  // A Markdown document always goes out as Notion blocks, so there is no format to choose.
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog.getByText(/Live Interactive Embed/)).toHaveCount(0);

  const save = dialog.getByRole("button", { name: "Save to Notion" });
  await expect(save).toBeDisabled();
  await dialog.getByRole("button", { name: "Choose a save destination" }).click();
  await dialog.getByRole("button", { name: "Engineering", exact: true }).click();
  await expect(dialog.getByText(/Creates a new page inside “Engineering”/)).toBeVisible();
  await dialog.getByLabel("Page Title").fill("Launch notes");

  await save.click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("link", { name: "Open in Notion" }).first()).toHaveAttribute("href", "https://www.notion.so/new-page");

  expect(backend.publish.destination).toEqual({ mode: "CREATE", parentPageId: PARENT.id });
  expect(backend.publish.idempotencyKey).toMatch(/^pub-/);
  expect(backend.snapshot.markdown).toContain("Ship **it**.");
  expect(backend.snapshot.title).toBe("Launch notes");
  expect(backend.snapshot.documentId).toMatch(/^local:/);
  for (const req of backend.requests.filter((r) => r.path.startsWith("/api/notion") && r.method !== "GET")) {
    expect(req.headers["x-xsrf-token"], `${req.method} ${req.path} carries CSRF`).toBe("csrf-e2e");
  }
  expect(JSON.stringify(backend.requests)).not.toMatch(/access_token|Bearer /);
});

test("turning off “Create new page” adds the Sketchizi section to the chosen page", async ({ page }) => {
  const backend = mockBackend(page);
  await openMarkdownDocument(page, "# Doc\n\ntext");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  await dialog.getByRole("button", { name: "Choose a save destination" }).click();
  await dialog.getByRole("button", { name: "Engineering", exact: true }).click();
  await dialog.getByRole("button", { name: "Create new page in Notion" }).click();
  await expect(dialog.getByText(/Adds a Sketchizi section to the end of “Engineering”/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save to Notion" }).click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  expect(backend.publish.destination).toEqual({ mode: "UPDATE", notionPageId: PARENT.id });
});

test("the page title starts as the tab's current name and can be renamed before saving", async ({ page }) => {
  const backend = mockBackend(page);
  await openMarkdownDocument(page, "# Rate limiter (LLD + HLD)\n\ntext");
  await page.getByRole("tab", { selected: true }).dblclick();
  const rename = page.locator(".canvas-tab-rename-input");
  await rename.fill("Rate Limiter System");
  await rename.press("Enter");

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  const title = dialog.getByLabel("Page Title");
  await expect(title).toHaveValue("Rate Limiter System");
  await title.fill("Rate limiter — design notes");
  await expect(dialog.getByRole("button", { name: "Reset" })).toBeVisible();
  await dialog.getByRole("button", { name: "Choose a save destination" }).click();
  await dialog.getByRole("button", { name: "Engineering", exact: true }).click();
  await dialog.getByRole("button", { name: "Save to Notion" }).click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  expect(backend.snapshot.title).toBe("Rate limiter — design notes");
});

test("oversized pictures require an explicit choice and leave a placeholder reference", async ({ page }) => {
  // The threshold is configurable on the server (NOTION_IMAGE_WARNING_LIMIT_BYTES); a 10 KB limit keeps this test fast.
  const backend = mockBackend(page, { limit: 10 * 1024 });
  const picture = "A".repeat(40 * 1024); // 30 KB once decoded
  await openMarkdownDocument(page, `# Photos\n\n![huge photo](data:image/png;base64,${picture})\n\nAfter`);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  await dialog.getByRole("button", { name: "Choose a save destination" }).click();
  await dialog.getByRole("button", { name: "Engineering", exact: true }).click();

  await expect(dialog.getByText(/1 image is larger than 10 KB/)).toBeVisible();
  await expect(dialog.getByText(/Picture “huge photo” — 30 KB/)).toBeVisible();
  const save = dialog.getByRole("button", { name: "Save to Notion" });
  await expect(save).toBeDisabled();
  await dialog.getByText("Continue without the oversized image").click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  expect(backend.snapshot.markdown).toMatch(/!\[huge photo\]\(sketchizi-omitted:\d+\)/);
  expect(backend.snapshot.markdown).not.toContain("data:image");
  expect(backend.requests.some((r) => r.path === "/api/notion/assets")).toBe(false);
});

test("a large handwritten canvas is packed to fit Notion's limit instead of being refused", async ({ page }) => {
  const backend = mockBackend(page);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const elements = Array.from({ length: 900 }, (_, i) => {
    const text = `${Math.floor(random() * 1e9)} users are active daily, ${Math.floor(random() * 1e6)} requests`;
    return { id: `t${i}`, type: "text", x: (i % 6) * 560, y: Math.floor(i / 6) * 34, width: 540, height: 25, angle: 0, strokeColor: ["#1e1e1e", "#1971c2", "#e03131"][i % 3], backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, index: `a${i.toString(36).padStart(3, "1")}V`, text, originalText: text, fontSize: 20, fontFamily: 5, textAlign: "left", verticalAlign: "top", containerId: null, autoResize: true, lineHeight: 1.25 };
  });
  const file = { id: "d1", projectId: "p1", name: "Estimates", format: "excalidraw", revision: 1, createdAt: "2026-12-20T10:00:00Z", updatedAt: "2026-12-20T10:00:00Z", serializedBytes: 900, outline: { extensions: {}, elements: [] } };
  await page.route("**/api/workspace/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/projects") ? { projects: [{ id: "p1", name: "Work", updatedAt: file.updatedAt }] } : path.endsWith("/diagrams") ? [file]
      : { ...file, document: { elements, appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw" } };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("/?editor=1&cloudDiagramId=d1&cloudProjectId=p1");
  await expect(page.locator(".canvas-tab-item.is-active")).toContainText("Estimates", { timeout: 20_000 });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  await dialog.getByRole("button", { name: "Choose a save destination" }).click();
  await dialog.getByRole("button", { name: "Engineering", exact: true }).click();
  await dialog.getByRole("radio", { name: /One image/ }).check({ force: true }); // so big that small ones are offered first
  const save = dialog.getByRole("button", { name: "Save to Notion" });
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await expect(dialog.getByText(/larger than/)).toHaveCount(0);
  await save.click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  expect(backend.asset.subarray(8, 12).toString()).toBe("WEBP");
  expect(backend.asset.length).toBeLessThanOrEqual(5 * 1024 * 1024);
  expect(backend.snapshot.canvases[0].status).toBe("INCLUDED");
});

test("not connected: the panel offers Connect Notion and the clipboard copy only as a fallback", async ({ page }) => {
  mockBackend(page, { connected: false });
  await openMarkdownDocument(page, "# Doc\n\ntext");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Save to Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to Notion" });
  await expect(dialog.getByRole("button", { name: "Connect Notion" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy for pasting into Notion instead" })).toBeVisible();
});

test("Settings → Integrations → Notion opens from the account menu", async ({ page }) => {
  mockBackend(page);
  await page.goto("/");
  const option = page.locator(".startup-canvas-options .startup-canvas-option").first();
  if (await option.isVisible({ timeout: 8000 }).catch(() => false)) await option.click();
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("menuitem", { name: "Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Integrations › Notion" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Acme")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Disconnect" })).toBeVisible();
});
