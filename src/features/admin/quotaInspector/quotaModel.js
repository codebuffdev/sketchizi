// Pure model for the admin Usage & Quotas dashboard (privilege: workspace.quotaInspector).
//
// Everything here is UI-side presentation of numbers the backend reports. Nothing in this file
// enforces a quota: enforcement and the admin check itself belong to GET /api/admin/usage.
// See docs/ADMIN_USAGE_QUOTA_DASHBOARD.md for the payload contract.

import { ROLE_PRIVILEGES, USER_ROLES, isUserRole, resolveUserRole } from "../../../config/privileges.js";

export const QUOTA_RANGES = Object.freeze(["24h", "7d", "30d"]);
export const DEFAULT_QUOTA_RANGE = "7d";
export const WARN_RATIO = 0.8;
export const CRITICAL_RATIO = 0.95;
export const MAX_SERIES_POINTS = 90;

/** Severity order used for sorting and for "worst meter" roll-ups. Non-capped states rank lowest. */
export const LEVEL_RANK = Object.freeze({ over: 4, critical: 3, warn: 2, ok: 1, unlimited: 0, nocap: 0, unknown: 0 });

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Finite, non-negative number or null. Strings are accepted because some JSON bigint encoders emit them. */
export function toCount(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** First defined value among camelCase / snake_case aliases. */
const pick = (source, ...keys) => {
  if (!isObject(source)) return undefined;
  for (const key of keys) if (source[key] !== undefined) return source[key];
  return undefined;
};

/**
 * Per-account limit override. undefined = "use the role default"; null, negative or non-finite =
 * "no cap" (JSON cannot carry Infinity); a finite number is the cap. Same convention as diagramLimit.js.
 */
export function readLimitOverride(source, ...keys) {
  const raw = pick(source, ...keys);
  if (raw === undefined) return undefined;
  if (raw === null) return Infinity;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : Infinity;
}

// ---- formatting --------------------------------------------------------------------------------

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];
export function formatBytes(value) {
  const n = toCount(value);
  if (n === null) return "—";
  let size = n;
  let unit = 0;
  while (size >= 1024 && unit < BYTE_UNITS.length - 1) { size /= 1024; unit += 1; }
  const text = unit === 0 || size >= 10 ? String(Math.round(size)) : size.toFixed(1).replace(/\.0$/, "");
  return `${text} ${BYTE_UNITS[unit]}`;
}

export function formatCount(value) {
  const n = toCount(value);
  return n === null ? "—" : n.toLocaleString("en-US");
}

/** "just now", "5m ago", "3h ago", "2d ago", else null (caller falls back to a date). Pure: `now` is injectable. */
export function formatRelative(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const seconds = Math.max(0, Math.round((now - t) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 86400 * 45) return `${Math.floor(seconds / 86400)}d ago`;
  return null;
}

/** "2026-12-06" -> "Dec 6" (UTC, so the label matches the server's day buckets). Unparseable input is returned as is. */
export function formatDayLabel(date) {
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(t) ? String(date) : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

// ---- meters ------------------------------------------------------------------------------------

/**
 * level: ok | warn (>=80%) | critical (>=95%, includes "at limit") | over (>100%)
 *        unlimited (no cap) | nocap (cap unknown to the server payload) | unknown (usage not reported)
 */
export function computeMeter(used, limit) {
  const usedCount = toCount(used);
  if (usedCount === null) return { used: null, limit: limit ?? null, ratio: null, level: "unknown", atLimit: false };
  if (limit === null || limit === undefined) return { used: usedCount, limit: null, ratio: null, level: "nocap", atLimit: false };
  if (limit === Infinity) return { used: usedCount, limit: Infinity, ratio: 0, level: "unlimited", atLimit: false };
  if (limit <= 0) {
    const over = usedCount > 0;
    return { used: usedCount, limit, ratio: over ? Infinity : 0, level: over ? "over" : "ok", atLimit: !over };
  }
  const ratio = usedCount / limit;
  const level = ratio > 1 ? "over" : ratio >= CRITICAL_RATIO ? "critical" : ratio >= WARN_RATIO ? "warn" : "ok";
  return { used: usedCount, limit, ratio, level, atLimit: ratio === 1 };
}

/** Width (0-100) for a meter bar; never NaN, always clamped. */
export function meterPercent(meter) {
  if (!meter || meter.ratio === null || !Number.isFinite(meter.ratio)) return meter?.level === "over" ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round(meter.ratio * 100)));
}

export const METER_DEFS = Object.freeze([
  { key: "projects", label: "Projects", used: ["projects", "projectCount", "project_count"], override: ["projectLimit", "project_limit"], role: (l) => l.maxProjects, format: formatCount },
  { key: "storage", label: "Storage", used: ["storageBytes", "storage_bytes"], override: ["storageLimitBytes", "storage_limit_bytes"], role: (l) => l.storageBytes, format: formatBytes },
  { key: "ai", label: "AI questions", used: ["aiQuestions", "ai_questions"], override: ["aiQuestionLimit", "ai_question_limit"], role: null, format: formatCount },
  { key: "repos", label: "GitHub repos", used: ["githubRepos", "github_repos"], override: ["githubRepoLimit", "github_repo_limit"], role: (l) => l.maxGithubRepos, format: formatCount },
]);

// ---- payload normalisation ---------------------------------------------------------------------

function normalizeSeries(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isObject)
    .map((p) => ({
      date: typeof p.date === "string" ? p.date : "",
      questions: toCount(pick(p, "questions", "count")) ?? 0,
      rejected: toCount(pick(p, "rejected", "blocked")) ?? 0,
    }))
    .filter((p) => p.date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-MAX_SERIES_POINTS);
}

function normalizeAccount(raw, index) {
  const a = isObject(raw) ? raw : {};
  const email = typeof a.email === "string" ? a.email.trim() : "";
  const id = String(a.id ?? a.userId ?? a.user_id ?? (email || `account-${index}`));
  // adminEmails = []: the client-side VITE_ADMIN_EMAILS allowlist describes the signed-in admin, not other users.
  const role = isUserRole(String(a.role ?? "").toLowerCase()) ? String(a.role).toLowerCase() : resolveUserRole(a, []);
  const account = {
    id,
    email,
    name: typeof a.name === "string" ? a.name.trim() : "",
    role,
    lastActiveAt: typeof pick(a, "lastActiveAt", "last_active_at") === "string" ? pick(a, "lastActiveAt", "last_active_at") : "",
    used: {},
    overrides: {},
  };
  for (const def of METER_DEFS) {
    account.used[def.key] = toCount(pick(a, ...def.used));
    account.overrides[def.key] = readLimitOverride(a, ...def.override);
  }
  return account;
}

/**
 * Accepts the /api/admin/usage payload (camelCase or snake_case) and never throws.
 * `valid` is false when the body was not an object, so the UI can say "unexpected response".
 */
export function normalizeUsagePayload(raw) {
  if (!isObject(raw)) {
    return { valid: false, generatedAt: "", range: DEFAULT_QUOTA_RANGE, accounts: [], accountsTotal: 0, accountsTruncated: false, totals: {}, ai: { windowHours: null, accountQuestionLimit: null, maxConcurrent: null, questionsInRange: null, rejectedInRange: null, series: [] } };
  }
  const accounts = (Array.isArray(raw.accounts) ? raw.accounts : []).map(normalizeAccount);
  const totals = isObject(raw.totals) ? raw.totals : {};
  const ai = isObject(raw.ai) ? raw.ai : {};
  const accountsTotal = toCount(pick(totals, "accounts", "users")) ?? accounts.length;
  const sum = (key) => accounts.reduce((acc, a) => acc + (a.used[key] ?? 0), 0);
  return {
    valid: true,
    generatedAt: typeof pick(raw, "generatedAt", "generated_at") === "string" ? pick(raw, "generatedAt", "generated_at") : "",
    range: QUOTA_RANGES.includes(raw.range) ? raw.range : DEFAULT_QUOTA_RANGE,
    accounts,
    accountsTotal,
    accountsTruncated: accountsTotal > accounts.length || raw.accountsTruncated === true,
    totals: {
      // Server totals win: the account list may be a truncated "top N by usage" page.
      projects: toCount(totals.projects) ?? sum("projects"),
      storageBytes: toCount(pick(totals, "storageBytes", "storage_bytes")) ?? sum("storage"),
      byRole: isObject(totals.byRole) ? totals.byRole : isObject(totals.by_role) ? totals.by_role : null,
    },
    ai: {
      windowHours: toCount(pick(ai, "windowHours", "window_hours")),
      accountQuestionLimit: toCount(pick(ai, "accountQuestionLimit", "account_question_limit")),
      maxConcurrent: toCount(pick(ai, "maxConcurrent", "max_concurrent", "maxConcurrentRequests")),
      questionsInRange: toCount(pick(ai, "questionsInRange", "questions_in_range")),
      rejectedInRange: toCount(pick(ai, "rejectedInRange", "rejected_in_range")),
      series: normalizeSeries(ai.series),
    },
  };
}

// ---- rows --------------------------------------------------------------------------------------

/** Effective cap for one meter: per-account override, else the role default (AI uses the global window cap). */
export function resolveAccountLimit(account, def, ai = {}) {
  const override = account.overrides[def.key];
  if (override !== undefined) return override;
  if (def.key === "ai") {
    if (account.role === USER_ROLES.ADMIN) return Infinity; // ROLE_PRIVILEGES.admin.limits.aiQuota === "unrestricted"
    return ai.accountQuestionLimit ?? null;
  }
  return def.role(ROLE_PRIVILEGES[account.role].limits);
}

export function buildAccountRows(accounts, ai = {}) {
  return accounts.map((account) => {
    const meters = {};
    let worstLevel = "unlimited";
    let worstRatio = null;
    for (const def of METER_DEFS) {
      const meter = computeMeter(account.used[def.key], resolveAccountLimit(account, def, ai));
      meters[def.key] = meter;
      if (LEVEL_RANK[meter.level] > LEVEL_RANK[worstLevel]) worstLevel = meter.level;
      if (meter.ratio !== null && (worstRatio === null || meter.ratio > worstRatio)) worstRatio = meter.ratio;
    }
    return {
      id: account.id, email: account.email, name: account.name, role: account.role, lastActiveAt: account.lastActiveAt,
      meters, worstLevel, worstRatio,
      nearLimit: LEVEL_RANK[worstLevel] >= LEVEL_RANK.warn,
    };
  });
}

export function summarizeRows(rows) {
  const out = { listed: rows.length, nearLimit: 0, atOrOver: 0, over: 0 };
  for (const row of rows) {
    if (row.nearLimit) out.nearLimit += 1;
    if (LEVEL_RANK[row.worstLevel] >= LEVEL_RANK.critical) out.atOrOver += 1;
    if (row.worstLevel === "over") out.over += 1;
  }
  return out;
}

export const SORT_KEYS = Object.freeze(["risk", "email", "role", "projects", "storage", "ai", "repos", "lastActive"]);

const compareNullLast = (a, b, dir) => {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1; // empty values stay last in both directions
  if (b === null || b === undefined) return -1;
  return a < b ? -dir : a > b ? dir : 0;
};

const ROLE_ORDER = Object.freeze({ free: 0, pro: 1, admin: 2 });

function sortValue(row, key) {
  switch (key) {
    case "risk": return row.worstRatio;
    case "email": return (row.email || row.id).toLowerCase();
    case "role": return ROLE_ORDER[row.role] ?? 0;
    case "lastActive": { const t = Date.parse(row.lastActiveAt); return Number.isNaN(t) ? null : t; }
    default: return row.meters[key]?.used ?? null;
  }
}

export function filterAndSortRows(rows, { query = "", role = "all", onlyNearLimit = false, sortKey = "risk", sortDir = "desc" } = {}) {
  const needle = String(query).trim().toLowerCase();
  const dir = sortDir === "asc" ? 1 : -1;
  const key = SORT_KEYS.includes(sortKey) ? sortKey : "risk";
  return rows
    .filter((row) => (role === "all" || row.role === role)
      && (!onlyNearLimit || row.nearLimit)
      && (!needle || `${row.email} ${row.name} ${row.id}`.toLowerCase().includes(needle)))
    .map((row, index) => ({ row, index }))
    .sort((a, b) => compareNullLast(sortValue(a.row, key), sortValue(b.row, key), dir)
      || (a.row.email || a.row.id).localeCompare(b.row.email || b.row.id)
      || a.index - b.index)
    .map(({ row }) => row);
}

// ---- export ------------------------------------------------------------------------------------

const csvCell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  // Emails and names are user-controlled: neutralise spreadsheet formula injection (OWASP CSV injection).
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const limitCell = (meter) => (meter.limit === Infinity ? "unlimited" : meter.limit === null ? "" : meter.limit);

export function rowsToCsv(rows) {
  const header = ["id", "email", "role", "status", "projects", "project_limit", "storage_bytes", "storage_limit_bytes", "ai_questions", "ai_question_limit", "github_repos", "github_repo_limit", "last_active_at"];
  const lines = [header.join(",")];
  for (const row of rows) {
    const m = row.meters;
    lines.push([
      row.id, row.email, row.role, row.worstLevel,
      m.projects.used, limitCell(m.projects), m.storage.used, limitCell(m.storage),
      m.ai.used, limitCell(m.ai), m.repos.used, limitCell(m.repos), row.lastActiveAt,
    ].map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
