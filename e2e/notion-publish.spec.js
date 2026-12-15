import { test, expect } from "@playwright/test";

// End-to-end "Write in Notion" flows in a real browser. The Sketchizi backend is mocked at the network layer
// (page.route), so the test exercises the real UI, snapshot building, uploads, preview and progress polling.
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
  await page.getByRole("menuitem", { name: /^Markdown/ }).click();
  await expect(page.locator(".mdt-root")).toBeVisible({ timeout: 20_000 });
  // Write the page through the Source view (exact Markdown).
  await page.getByRole("button", { name: /Source/ }).click();
  const source = page.locator(".mdt-root textarea").first();
  await source.fill(text);
  if (!stayInSource) await page.getByRole("button", { name: /Source/ }).click();
}

test("Write in Notion: create a page under a chosen parent, preview, publish and see progress", async ({ page }) => {
  const backend = mockBackend(page);
  await openMarkdownDocument(page, "# Notion launch notes\n\n#### Small heading\n\nShip **it**.\n\n- one\n- two");

  await page.getByRole("button", { name: "Write in Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Write in Notion" });
  await expect(dialog).toBeVisible();
  await dialog.getByText("Create a new page").click();
  await dialog.getByRole("button", { name: /Engineering/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();

  await expect(dialog.getByText(/Content captured at/)).toBeVisible();
  await expect(dialog.getByText("This document has no canvases or embedded diagrams.")).toBeVisible();
  await dialog.getByRole("button", { name: "Preview" }).click();

  const preview = dialog.getByLabel("Notion page preview");
  await expect(preview).toBeVisible();
  await expect(preview.locator("h1").first()).toBeVisible();
  await expect(dialog.getByText(/headings 4–6 are published as heading 3/)).toBeVisible();
  await expect(dialog.getByText(/New page in “Engineering”/)).toBeVisible();

  await dialog.getByRole("button", { name: "Publish to Notion" }).click();
  await expect(dialog.getByText("Published to Notion")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("link", { name: "Open in Notion" }).first()).toHaveAttribute("href", "https://www.notion.so/new-page");

  expect(backend.publish.destination).toEqual({ mode: "CREATE", parentPageId: PARENT.id });
  expect(backend.publish.idempotencyKey).toMatch(/^pub-/);
  expect(backend.snapshot.markdown).toContain("Ship **it**.");
  expect(backend.snapshot.documentId).toMatch(/^local:/);
  for (const req of backend.requests.filter((r) => r.path.startsWith("/api/notion") && r.method !== "GET")) {
    expect(req.headers["x-xsrf-token"], `${req.method} ${req.path} carries CSRF`).toBe("csrf-e2e");
  }
  expect(JSON.stringify(backend.requests)).not.toMatch(/access_token|Bearer /);
});

test("oversized pictures require an explicit choice and leave a placeholder reference", async ({ page }) => {
  // The threshold is configurable on the server (NOTION_IMAGE_WARNING_LIMIT_BYTES); a 10 KB limit keeps this test fast.
  const backend = mockBackend(page, { limit: 10 * 1024 });
  const picture = "A".repeat(40 * 1024); // 30 KB once decoded
  await openMarkdownDocument(page, `# Photos\n\n![huge photo](data:image/png;base64,${picture})\n\nAfter`);
  await page.getByRole("button", { name: "Write in Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Write in Notion" });
  await dialog.getByText("Create a new page").click();
  await dialog.getByRole("button", { name: /Engineering/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();

  await expect(dialog.getByText(/1 image is larger than 10 KB/)).toBeVisible();
  await expect(dialog.getByText(/Picture “huge photo” — 30 KB/)).toBeVisible();
  const previewButton = dialog.getByRole("button", { name: "Preview" });
  await expect(previewButton).toBeDisabled();
  await dialog.getByText("Continue without the oversized image").click();
  await expect(previewButton).toBeEnabled();
  await previewButton.click();
  await expect(dialog.getByLabel("Notion page preview")).toBeVisible();
  await expect(dialog.getByText(/Image “huge photo” not published/)).toBeVisible();
  expect(backend.snapshot.markdown).toMatch(/!\[huge photo\]\(sketchizi-omitted:\d+\)/);
  expect(backend.snapshot.markdown).not.toContain("data:image");
  expect(backend.requests.some((r) => r.path === "/api/notion/assets")).toBe(false);
});

test("not connected: the dialog offers Connect Notion and the clipboard copy only as a fallback", async ({ page }) => {
  mockBackend(page, { connected: false });
  await openMarkdownDocument(page, "# Doc\n\ntext");
  await page.getByRole("button", { name: "Write in Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Write in Notion" });
  await expect(dialog.getByRole("button", { name: "Connect Notion" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy for pasting into Notion instead" })).toBeVisible();
});

test("Settings → Integrations → Notion opens from the account menu", async ({ page }) => {
  mockBackend(page);
  await page.goto("/");
  const option = page.locator(".startup-canvas-option").first();
  if (await option.isVisible({ timeout: 8000 }).catch(() => false)) await option.click();
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("menuitem", { name: "Notion" }).click();
  const dialog = page.getByRole("dialog", { name: "Integrations › Notion" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Acme")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Disconnect" })).toBeVisible();
});
