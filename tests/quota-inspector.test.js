import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("./fixtures/hook-smoke-loader.mjs", import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const model = await import("../src/features/admin/quotaInspector/quotaModel.js");
const { classifyUsageFailure, fetchUsage } = await import("../src/features/admin/quotaInspector/useQuotaUsage.js");
const { canAccessFeature } = await import("../src/config/privileges.js");
const {
  computeMeter, meterPercent, normalizeUsagePayload, buildAccountRows, filterAndSortRows, summarizeRows, rowsToCsv, formatBytes, readLimitOverride,
} = model;

const MB = 1024 * 1024;
const payload = () => ({
  generatedAt: "2026-12-09T10:00:00Z",
  totals: { accounts: 5, projects: 40, storageBytes: 900 * MB, byRole: { free: 3, pro: 1, admin: 1 } },
  ai: { windowHours: 12, accountQuestionLimit: 20, maxConcurrent: 4, questionsInRange: 120, rejectedInRange: 6, series: [{ date: "2026-12-08", questions: 5, rejected: 1 }, { date: "2026-12-07", questions: 9, rejected: 0 }] },
  accounts: [
    { id: "u1", email: "full@x.co", role: "free", projects: 3, storageBytes: 10 * MB, aiQuestions: 5, githubRepos: 0 },
    { id: "u2", email: "over@x.co", role: "free", projects: 4, storageBytes: 60 * MB, aiQuestions: 21, githubRepos: 1 },
    { id: "u3", email: "calm@x.co", role: "free", projects: 1, storage_bytes: 1 * MB, ai_questions: 2 },
    { id: "u4", email: "pro@x.co", role: "pro", projects: 400, storageBytes: 4.9 * 1024 * MB, aiQuestions: 30, aiQuestionLimit: null },
    { id: "u5", email: "boss@x.co", role: "admin", projects: 90, storageBytes: 9999 * MB, aiQuestions: 999 },
  ],
});

test("the grant exists only for admins and the UI keys off the grant, not a role string", () => {
  assert.equal(canAccessFeature("admin", "workspace.quotaInspector"), true);
  assert.equal(canAccessFeature("pro", "workspace.quotaInspector"), false);
  assert.equal(canAccessFeature("free", "workspace.quotaInspector"), false);
  assert.match(read("../src/features/admin/quotaInspector/QuotaInspectorModal.jsx"), /canAccessFeature\(role, QUOTA_FEATURE\)/);
});

test("computeMeter thresholds: warn 80%, critical 95% (includes at-limit), over >100%, plus non-capped states", () => {
  assert.equal(computeMeter(1, 3).level, "ok");
  assert.equal(computeMeter(4, 5).level, "warn");
  assert.equal(computeMeter(19, 20).level, "critical");
  assert.deepEqual([computeMeter(3, 3).level, computeMeter(3, 3).atLimit], ["critical", true]);
  assert.equal(computeMeter(4, 3).level, "over");
  assert.equal(computeMeter(5, Infinity).level, "unlimited");
  assert.equal(computeMeter(5, null).level, "nocap");
  assert.equal(computeMeter(null, 3).level, "unknown");
  assert.equal(computeMeter(1, 0).level, "over");
  assert.equal(computeMeter(0, 0).level, "ok");
  assert.equal(meterPercent(computeMeter(9, 3)), 100);
  assert.equal(meterPercent(computeMeter(1, 4)), 25);
  assert.equal(meterPercent(computeMeter(1, 0)), 100);
});

test("limit overrides: undefined = role default, null/negative/non-finite = no cap", () => {
  assert.equal(readLimitOverride({}, "a"), undefined);
  assert.equal(readLimitOverride({ a: null }, "a"), Infinity);
  assert.equal(readLimitOverride({ a: -1 }, "a"), Infinity);
  assert.equal(readLimitOverride({ a: "x" }, "a"), Infinity);
  assert.equal(readLimitOverride({ a: 7.9 }, "a"), 7);
});

test("normalizeUsagePayload tolerates snake_case, junk and non-objects without throwing", () => {
  assert.equal(normalizeUsagePayload("<html>").valid, false);
  assert.equal(normalizeUsagePayload(null).valid, false);
  const empty = normalizeUsagePayload({});
  assert.equal(empty.valid, true);
  assert.deepEqual(empty.accounts, []);
  const n = normalizeUsagePayload(payload());
  assert.equal(n.accounts[2].used.storage, 1 * MB, "snake_case storage_bytes");
  assert.equal(n.accounts[2].used.ai, 2, "snake_case ai_questions");
  assert.equal(n.accounts[2].used.repos, null, "missing usage stays null, not 0");
  assert.deepEqual(n.ai.series.map((p) => p.date), ["2026-12-07", "2026-12-08"], "series sorted by date");
  assert.equal(n.accountsTotal, 5);
  assert.equal(n.accountsTruncated, false);
  const bad = normalizeUsagePayload({ accounts: [null, { id: 1, role: "superuser", projects: -4, storageBytes: "abc" }, "x"] });
  assert.equal(bad.accounts.length, 3);
  assert.equal(bad.accounts[1].role, "free");
  assert.equal(bad.accounts[1].used.projects, null);
  assert.equal(bad.accounts[1].used.storage, null);
});

test("truncated account pages keep server totals and say so", () => {
  const n = normalizeUsagePayload({ totals: { accounts: 500, projects: 1234 }, accounts: [{ id: "a", email: "a@x.co", role: "free", projects: 1 }] });
  assert.equal(n.accountsTruncated, true);
  assert.equal(n.totals.projects, 1234);
  assert.equal(n.accountsTotal, 500);
});

test("rows use role limits from privileges.js, overrides, and the global AI cap", () => {
  const n = normalizeUsagePayload(payload());
  const rows = Object.fromEntries(buildAccountRows(n.accounts, n.ai).map((r) => [r.id, r]));
  assert.equal(rows.u1.meters.projects.limit, 3);
  assert.equal(rows.u1.meters.projects.level, "critical");
  assert.equal(rows.u1.meters.storage.limit, 50 * MB);
  assert.equal(rows.u2.worstLevel, "over");
  assert.equal(rows.u2.meters.ai.limit, 20);
  assert.equal(rows.u3.worstLevel, "ok");
  assert.equal(rows.u4.meters.projects.level, "unlimited");
  assert.equal(rows.u4.meters.storage.limit, 5 * 1024 * MB);
  assert.equal(rows.u4.meters.storage.level, "critical", "4.9 GB of 5 GB");
  assert.equal(rows.u4.meters.ai.level, "unlimited", "per-account null override = no cap");
  assert.equal(rows.u5.worstLevel, "unlimited");
  assert.equal(rows.u5.nearLimit, false);
  const withoutCap = buildAccountRows(n.accounts, { accountQuestionLimit: null });
  assert.equal(withoutCap.find((r) => r.id === "u2").meters.ai.level, "nocap");
});

test("summary, filtering and sorting (worst-first by default, empties last)", () => {
  const n = normalizeUsagePayload(payload());
  const rows = buildAccountRows(n.accounts, n.ai);
  assert.deepEqual(summarizeRows(rows), { listed: 5, nearLimit: 3, atOrOver: 3, over: 1 });
  assert.deepEqual(filterAndSortRows(rows).slice(0, 2).map((r) => r.id), ["u2", "u1"]);
  assert.deepEqual(filterAndSortRows(rows, { onlyNearLimit: true }).map((r) => r.id).sort(), ["u1", "u2", "u4"]);
  assert.deepEqual(filterAndSortRows(rows, { role: "pro" }).map((r) => r.id), ["u4"]);
  assert.deepEqual(filterAndSortRows(rows, { query: "  OVER@" }).map((r) => r.id), ["u2"]);
  assert.deepEqual(filterAndSortRows(rows, { sortKey: "email", sortDir: "asc" }).map((r) => r.email), ["boss@x.co", "calm@x.co", "full@x.co", "over@x.co", "pro@x.co"]);
  const repos = filterAndSortRows(rows, { sortKey: "repos", sortDir: "desc" });
  assert.deepEqual(repos.slice(0, 2).map((r) => r.id), ["u2", "u1"], "accounts with no reported repo usage sort after those with values");
  assert.deepEqual(filterAndSortRows(rows, { sortKey: "repos", sortDir: "asc" }).slice(0, 2).map((r) => r.id), ["u1", "u2"], "and still last when ascending");
  assert.equal(filterAndSortRows(rows, { sortKey: "bogus" })[0].id, "u2", "unknown sort key falls back to risk");
});

test("CSV export quotes values and neutralises spreadsheet formula injection", () => {
  const rows = buildAccountRows(normalizeUsagePayload({ accounts: [
    { id: "1", email: "=HYPERLINK(\"http://evil\")", role: "free", projects: 1 },
    { id: "2", email: "a,b\"c@x.co", role: "pro", projects: 2 },
    { id: "3", email: "-cmd@x.co", role: "free" },
    { id: "4", email: "@sum@x.co", role: "free" },
  ] }).accounts);
  const csv = rowsToCsv(rows);
  const lines = csv.trim().split("\r\n");
  assert.match(lines[0], /^id,email,role,status,projects,project_limit/);
  assert.match(lines[1], /^1,"'=HYPERLINK\(""http:\/\/evil""\)",free,/);
  assert.match(lines[2], /^2,"a,b""c@x\.co",pro,/);
  assert.match(lines[3], /^3,'-cmd@x\.co,/);
  assert.match(lines[4], /^4,'@sum@x\.co,/);
  assert.match(lines[2], /,unlimited,/, "pro projects limit");
});

test("formatBytes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(50 * MB), "50 MB");
  assert.equal(formatBytes(1.5 * MB), "1.5 MB");
  assert.equal(formatBytes(5 * 1024 * MB), "5.0 GB".replace(".0", ""));
  assert.equal(formatBytes(null), "—");
  assert.equal(formatBytes(-1), "—");
});

test("fetch classification: auth, missing endpoint, SPA fallback HTML, bad body, success", async () => {
  assert.equal(classifyUsageFailure(401), "forbidden");
  assert.equal(classifyUsageFailure(403), "forbidden");
  assert.equal(classifyUsageFailure(404), "unavailable");
  assert.equal(classifyUsageFailure(503), "unavailable");
  assert.equal(classifyUsageFailure(500), "failed");
  const realFetch = globalThis.fetch;
  const respond = (status, body, type = "application/json") => async (url, init) => {
    respond.last = { url, init };
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": type } });
  };
  try {
    globalThis.fetch = respond(200, "<!doctype html>", "text/html");
    await assert.rejects(fetchUsage("7d"), (e) => e.kind === "unavailable");
    globalThis.fetch = respond(403, { error: "no" });
    await assert.rejects(fetchUsage("7d"), (e) => e.kind === "forbidden" && e.status === 403);
    globalThis.fetch = respond(200, "[]");
    await assert.rejects(fetchUsage("7d"), (e) => e.kind === "failed");
    globalThis.fetch = respond(200, payload());
    const data = await fetchUsage("bogus-range");
    assert.equal(data.accounts.length, 5);
    assert.match(respond.last.url, /\/api\/admin\/usage\?range=7d$/, "invalid range is replaced by the default");
    assert.equal(respond.last.init.credentials, "include");
    assert.equal(respond.last.init.cache, "no-store");
  } finally { globalThis.fetch = realFetch; }
});

test("modal renders nothing (and so fetches nothing) for non-admins or when closed", async () => {
  globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  globalThis.document ??= { querySelector: () => null, body: {} };
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  // Node cannot load .jsx: bundle the modal with esbuild (a Vite dependency), keeping packages external.
  const { build } = await import("esbuild");
  const { mkdirSync } = await import("node:fs");
  const outDir = new URL("../node_modules/.cache/quota-inspector-test/", import.meta.url);
  mkdirSync(outDir, { recursive: true });
  const outfile = new URL("modal.mjs", outDir);
  await build({
    entryPoints: [new URL("../src/features/admin/quotaInspector/QuotaInspectorModal.jsx", import.meta.url).pathname],
    outfile: outfile.pathname, bundle: true, format: "esm", platform: "node", jsx: "automatic", packages: "external", logLevel: "silent",
  });
  const { default: Modal } = await import(outfile.href);
  for (const [role, open] of [["free", true], ["pro", true], [undefined, true], ["admin", false]]) {
    assert.equal(renderToString(React.createElement(Modal, { role, open, onClose() {} })), "", `${role}/${open}`);
  }
});

test("wiring: profile strip, lazy modal, gated mount, dev gateway, stylesheet", () => {
  const identity = read("../src/features/auth/ProfileIdentity.jsx");
  assert.match(identity, /role !== USER_ROLES\.ADMIN/);
  assert.match(identity, /Usage &amp; Quotas ↗/);
  assert.match(identity, /canAccessFeature\(role, "workspace\.quotaInspector"\)/);
  const control = read("../src/features/auth/AuthenticationControl.jsx");
  assert.match(control, /lazy\(\(\) => import\("\.\.\/admin\/quotaInspector\/QuotaInspectorModal\.jsx"\)\)/);
  assert.match(control, /quotasOpen && accountRole === USER_ROLES\.ADMIN && auth\.status === "authenticated"/);
  assert.match(read("../vite.config.js"), /\/api\/admin/);
  assert.match(read("../src/styles.css"), /quota-inspector\.css/);
  assert.match(read("../src/features/admin/quotaInspector/useQuotaUsage.js"), /credentials: "include"/);
});

test("formatRelative and formatDayLabel", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  assert.equal(model.formatRelative("2026-12-13T11:59:40Z", now), "just now");
  assert.equal(model.formatRelative("2026-12-13T11:55:00Z", now), "5m ago");
  assert.equal(model.formatRelative("2026-12-13T09:00:00Z", now), "3h ago");
  assert.equal(model.formatRelative("2026-12-11T12:00:00Z", now), "2d ago");
  assert.equal(model.formatRelative("2026-09-01T12:00:00Z", now), null, "old dates fall back to a calendar date");
  assert.equal(model.formatRelative("nope", now), null);
  assert.equal(model.formatRelative("2026-12-14T12:00:00Z", now), "just now", "clock skew never yields a negative age");
  assert.equal(model.formatDayLabel("2026-12-06"), "Dec 6");
  assert.equal(model.formatDayLabel("garbage"), "garbage");
});
