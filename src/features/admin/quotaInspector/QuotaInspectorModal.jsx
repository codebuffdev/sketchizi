import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { canAccessFeature } from "../../../config/privileges.js";
import { useQuotaUsage } from "./useQuotaUsage.js";
import {
  DEFAULT_QUOTA_RANGE, METER_DEFS, QUOTA_RANGES, buildAccountRows, filterAndSortRows, formatBytes, formatCount, formatDayLabel, formatRelative,
  meterPercent, rowsToCsv, summarizeRows,
} from "./quotaModel.js";

export const QUOTA_FEATURE = "workspace.quotaInspector";

const ERROR_COPY = {
  forbidden: "This session isn't authorised to read usage data. Sign in again as an administrator.",
  unavailable: "This backend doesn't provide usage data yet (GET /api/admin/usage is not available).",
  failed: "Usage data couldn't be loaded.",
};
const LEVEL_TEXT = { over: "Over limit", critical: "Near limit", warn: "High" };
const DEFAULT_DIRECTION = { email: "asc", role: "asc" };
const COLUMNS = [
  { key: "email", label: "Account" },
  { key: "projects", label: "Projects", numeric: true },
  { key: "storage", label: "Storage", numeric: true },
  { key: "ai", label: "AI questions", numeric: true },
  { key: "repos", label: "GitHub repos", numeric: true },
  { key: "lastActive", label: "Last active" },
];

const formatters = Object.fromEntries(METER_DEFS.map((def) => [def.key, def.format]));
const formatLastActive = (iso) => formatRelative(iso) ?? formatWhen(iso, { dateStyle: "medium" });
const formatWhen = (iso, style = { dateStyle: "medium", timeStyle: "short" }) => { const t = Date.parse(iso); return Number.isNaN(t) ? "—" : new Date(t).toLocaleString(undefined, style); };
const SORT_LABELS = { risk: "highest usage", email: "account", role: "role", projects: "projects", storage: "storage", ai: "AI questions", repos: "GitHub repos", lastActive: "last active" };

function describeMeter(meter, format) {
  if (meter.level === "unknown") return "—";
  if (meter.level === "unlimited") return `${format(meter.used)} / ∞`;
  if (meter.level === "nocap") return format(meter.used);
  return `${format(meter.used)} / ${format(meter.limit)}`;
}

/** Bar plus text. The state is also spelled out ("Near limit"), so colour is never the only signal. */
export function Meter({ meter, format }) {
  const flag = meter.atLimit ? "At limit" : LEVEL_TEXT[meter.level];
  const text = describeMeter(meter, format);
  const capped = meter.level === "ok" || meter.level === "warn" || meter.level === "critical" || meter.level === "over";
  return (
    <div className={`aq-meter is-${meter.level}${meter.used === 0 ? " is-zero" : ""}`}>
      {capped && (
        <span className="aq-meter-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={meterPercent(meter)} aria-valuetext={`${text}${flag ? `, ${flag}` : ""}`}>
          <i style={{ width: `${meterPercent(meter)}%` }} />
        </span>
      )}
      <span className="aq-meter-text">{text}</span>
      {flag && <b className="aq-meter-flag">{flag}</b>}
    </div>
  );
}

function AiSeriesChart({ series, total, rejected }) {
  if (!series.length) return <p className="admin-diag-muted">No AI activity reported for this range.</p>;
  // The backend does not record refused requests; only draw the "rejected" layer when some were reported.
  const showRejected = (rejected ?? 0) > 0 || series.some((p) => p.rejected > 0);
  const stack = (p) => p.questions + (showRejected ? p.rejected : 0);
  const peak = series.reduce((best, p) => (stack(p) > stack(best) ? p : best), series[0]);
  const max = Math.max(1, stack(peak));
  const dense = series.length > 14;
  const tickEvery = dense ? Math.ceil(series.length / 8) : 1;
  const label = `AI questions per day over ${series.length} days. ${total ?? series.reduce((a, p) => a + p.questions, 0)} total${showRejected ? `, ${rejected ?? series.reduce((a, p) => a + p.rejected, 0)} rejected` : ""}. Peak ${stack(peak)} on ${peak.date}.`;
  return (
    <div className="aq-chart-wrap" role="img" aria-label={label}>
      <div className="aq-chart-scale" aria-hidden="true"><span>{formatCount(max)}</span><span>0</span></div>
      <div className="aq-chart-body">
        <div className={`aq-chart${dense ? " is-dense" : ""}`}>
          {series.map((p, index) => (
            <div key={p.date} className={`aq-chart-col${stack(p) === 0 ? " is-empty" : ""}`} title={`${formatDayLabel(p.date)}: ${p.questions} answered${showRejected ? `, ${p.rejected} rejected` : ""}`}>
              {!dense && stack(p) > 0 && <span className="aq-chart-value">{formatCount(stack(p))}</span>}
              <span className="aq-chart-stack" style={{ height: `${(stack(p) / max) * 100}%` }}>
                {showRejected && p.rejected > 0 && <i className="is-rejected" style={{ flexGrow: p.rejected }} />}
                <i className="is-ok" style={{ flexGrow: Math.max(p.questions, 0.0001) }} />
              </span>
              <span className="aq-chart-day" aria-hidden="true">{index % tickEvery === 0 || index === series.length - 1 ? formatDayLabel(p.date) : ""}</span>
            </div>
          ))}
        </div>
        <div className="aq-legend" aria-hidden="true">
          <i className="is-ok" /> answered{showRejected && <><i className="is-rejected" /> rejected</>} · peak {formatCount(stack(peak))} on {formatDayLabel(peak.date)}
        </div>
      </div>
    </div>
  );
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.rel = "noopener";
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Admin-only usage & quota dashboard. Renders and fetches nothing unless `open` and the role holds workspace.quotaInspector. */
export default function QuotaInspectorModal({ role, open, onClose }) {
  const allowed = canAccessFeature(role, QUOTA_FEATURE);
  const active = allowed && open;
  const [range, setRange] = useState(DEFAULT_QUOTA_RANGE);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [onlyNearLimit, setOnlyNearLimit] = useState(false);
  const [sort, setSort] = useState({ key: "risk", dir: "desc" });
  const { status, data, error, refresh } = useQuotaUsage({ active, range });
  const dark = typeof document !== "undefined" && Boolean(document.querySelector(".app.theme-dark"));

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => { if (event.key === "Escape") { event.stopPropagation(); onClose?.(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, onClose]);

  const rows = useMemo(() => (data ? buildAccountRows(data.accounts, data.ai) : []), [data]);
  const visible = useMemo(
    () => filterAndSortRows(rows, { query, role: roleFilter, onlyNearLimit, sortKey: sort.key, sortDir: sort.dir }),
    [rows, query, roleFilter, onlyNearLimit, sort],
  );
  const summary = useMemo(() => summarizeRows(rows), [rows]);
  // GitHub repo usage is optional in the payload: drop the column instead of showing a wall of "—".
  const showRepos = useMemo(() => rows.some((row) => row.meters.repos.used !== null), [rows]);
  const columns = useMemo(() => COLUMNS.filter((col) => col.key !== "repos" || showRepos), [showRepos]);

  const toggleSort = useCallback((key) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: DEFAULT_DIRECTION[key] || "desc" }));
  }, []);
  const exportCsv = useCallback(() => {
    download(`sketchizi-usage-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCsv(visible));
  }, [visible]);

  if (!active || typeof document === "undefined") return null;

  const loading = status === "loading";
  const hardError = status === "error" && !data;
  const ai = data?.ai;
  const byRole = data?.totals?.byRole;

  return createPortal(
    <div className={`admin-diag-backdrop${dark ? " is-dark" : ""}`} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <section className="admin-diag aq" role="dialog" aria-modal="true" aria-labelledby="aq-title">
        <header className="admin-diag-header">
          <h2 id="aq-title">Usage &amp; Quotas</h2>
          <button type="button" className="admin-diag-close" aria-label="Close usage and quotas" autoFocus onClick={onClose}>×</button>
        </header>

        <div className="aq-toolbar">
          <div className="aq-range" role="group" aria-label="Time range">
            {QUOTA_RANGES.map((value) => (
              <button key={value} type="button" className={range === value ? "is-active" : ""} aria-pressed={range === value} onClick={() => setRange(value)}>{value}</button>
            ))}
          </div>
          <span className="aq-toolbar-spacer" />
          <span className="admin-diag-muted aq-stamp" role="status" aria-live="polite">
            {loading ? "Refreshing…" : data?.generatedAt ? `Updated ${formatWhen(data.generatedAt, { timeStyle: "short", dateStyle: "medium" })}` : ""}
          </span>
          <button type="button" className="aq-btn" onClick={refresh} disabled={loading}>Refresh</button>
          <button type="button" className="aq-btn" onClick={exportCsv} disabled={!visible.length}>Export CSV ({visible.length})</button>
        </div>

        {status === "error" && (
          <div className="admin-diag-banner" role="alert">
            {ERROR_COPY[error?.kind] || ERROR_COPY.failed}{error?.status >= 400 ? ` (HTTP ${error.status})` : ""}
            {data ? " Showing the last data that loaded." : ""}
            <button type="button" className="aq-btn aq-banner-retry" onClick={refresh}>Retry</button>
          </div>
        )}

        {loading && !data && <p className="admin-diag-muted aq-empty" role="status">Loading usage…</p>}

        {!hardError && data && (
          <>
            <div className="aq-tiles">
              <div><span>Accounts</span><strong>{formatCount(data.accountsTotal)}</strong>{byRole && <em>{["free", "pro", "admin"].filter((r) => byRole[r] != null).map((r) => `${formatCount(byRole[r])} ${r}`).join(" · ")}</em>}</div>
              <div><span>Projects</span><strong>{formatCount(data.totals.projects)}</strong></div>
              <div><span>Storage</span><strong>{formatBytes(data.totals.storageBytes)}</strong></div>
              <div><span>AI questions ({range})</span><strong>{formatCount(ai.questionsInRange)}</strong>{ai.rejectedInRange ? <em>{formatCount(ai.rejectedInRange)} rejected</em> : null}</div>
              <div className={summary.nearLimit ? "is-alert" : ""}><span>Near or over limit</span><strong>{summary.nearLimit}</strong><em>{summary.over ? `${summary.over} over` : `of ${summary.listed} listed`}</em></div>
            </div>

            <div className="admin-diag-card">
              <div className="admin-diag-card-title">
                <span>AI activity</span>
                <span className="admin-diag-badge">{ai.accountQuestionLimit != null ? `${ai.accountQuestionLimit} questions / ${ai.windowHours ?? "—"}h per account` : "Per-account cap not reported"}{ai.maxConcurrent != null ? ` · ${ai.maxConcurrent} concurrent` : ""}</span>
              </div>
              <AiSeriesChart series={ai.series} total={ai.questionsInRange} rejected={ai.rejectedInRange} />
            </div>

            <div className="admin-diag-card">
              <div className="admin-diag-card-title"><span>Accounts</span><span className="admin-diag-badge">Sorted by {SORT_LABELS[sort.key]}{sort.key === "risk" ? "" : sort.dir === "asc" ? " ↑" : " ↓"}</span></div>
              <div className="aq-filters">
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search email or name" aria-label="Search accounts" />
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
                  <option value="all">All roles</option><option value="free">Free</option><option value="pro">Pro</option><option value="admin">Admin</option>
                </select>
                <label className="aq-check"><input type="checkbox" checked={onlyNearLimit} onChange={(e) => setOnlyNearLimit(e.target.checked)} /> Near or over limit only</label>
              </div>

              {visible.length === 0 ? (
                <p className="admin-diag-muted aq-empty">{rows.length === 0 ? "No accounts reported." : "No accounts match these filters."}</p>
              ) : (
                <div className="aq-table-wrap">
                  <table className="aq-table">
                    <thead>
                      <tr>
                        {columns.map((col) => {
                          const current = sort.key === col.key;
                          return (
                            <th key={col.key} scope="col" aria-sort={current ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                              <button type="button" className="aq-sort" onClick={() => toggleSort(col.key)}>
                                {col.key === "ai" && ai.windowHours != null ? `AI (${ai.windowHours}h)` : col.label}
                                <span aria-hidden="true">{current ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</span>
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((row) => (
                        <tr key={row.id} className={`is-${row.worstLevel}`}>
                          <th scope="row">
                            <div className="aq-account">
                              <span className="aq-identity">
                                <span className="aq-email" title={row.email || row.name || row.id}>{row.email || row.name || row.id}</span>
                                {row.email && row.name && row.name !== row.email && <span className="aq-name" title={row.name}>{row.name}</span>}
                              </span>
                              <b className={`auth-role-pill auth-role-pill-${row.role}`}>{row.role.toUpperCase()}</b>
                            </div>
                          </th>
                          {["projects", "storage", "ai", ...(showRepos ? ["repos"] : [])].map((key) => (
                            <td key={key}><Meter meter={row.meters[key]} format={formatters[key]} /></td>
                          ))}
                          <td className="aq-when" title={row.lastActiveAt ? formatWhen(row.lastActiveAt) : undefined}>{row.lastActiveAt ? formatLastActive(row.lastActiveAt) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {data.accountsTruncated && <p className="admin-diag-muted aq-note">Showing {data.accounts.length} of {formatCount(data.accountsTotal)} accounts. Totals above cover everyone; near-limit counts cover only the listed accounts.</p>}
            </div>
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
