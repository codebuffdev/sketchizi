# Admin Usage & Quotas dashboard

Privilege: `workspace.quotaInspector` (admin tier, `src/config/privileges.js`).
Entry point: profile popover, admin tools row, **Usage & Quotas ↗** (next to **Diagnostics ↗**).

Code: `src/features/admin/quotaInspector/`
- `quotaModel.js`: pure model (payload normalisation, meters, filter/sort, CSV). No React.
- `useQuotaUsage.js`: fetch hook (`GET /api/admin/usage`), abort-safe, keeps stale data while refreshing.
- `QuotaInspectorModal.jsx`: the dialog. Lazy-loaded; only mounted for an authenticated admin.
- Styles: `src/styles/quota-inspector.css`. Tests: `tests/quota-inspector.test.js`.

## Security

The UI gate is a convenience. **`GET /api/admin/usage` must verify the caller is an admin server-side**
and return 401/403 otherwise. The dashboard exposes every account's email, so treat the endpoint as
sensitive: no caching (the Pages gateway already sets `no-store`), and ideally audit-log reads.

## Contract: `GET /api/admin/usage?range=24h|7d|30d`

Both camelCase and snake_case keys are accepted. Missing usage values render as "—", never as 0.

```jsonc
{
  "generatedAt": "2026-12-09T10:00:00Z",
  "totals": {
    "accounts": 412,              // all accounts, not just the listed ones
    "projects": 1810,
    "storageBytes": 103079215104,
    "byRole": { "free": 380, "pro": 31, "admin": 1 }
  },
  "ai": {
    "windowHours": 12,            // same values as /api/admin/diagnostics quotas
    "accountQuestionLimit": 20,
    "maxConcurrent": 4,
    "questionsInRange": 159,      // for the requested range
    "rejectedInRange": 12,        // requests refused by quota/concurrency
    "series": [{ "date": "2026-12-03", "questions": 12, "rejected": 0 }]   // one point per day, max 90
  },
  "accounts": [                   // cap the page (e.g. 200), highest usage first
    {
      "id": "u1", "email": "a@b.co", "role": "free",
      "projects": 3, "storageBytes": 50331648,
      "aiQuestions": 19,          // questions in the CURRENT ai window (what the cap enforces), not the range
      "githubRepos": 1,
      "lastActiveAt": "2026-12-09T08:12:00Z",
      // optional per-account overrides; omit to use the role default
      "projectLimit": 10, "storageLimitBytes": 1073741824, "aiQuestionLimit": 200, "githubRepoLimit": null
    }
  ]
}
```

Limit resolution per meter: per-account override, else the role default from `ROLE_PRIVILEGES`
(free 3 projects / 50 MB / 1 repo, pro 5 GB, admin unlimited). An override of `null` (or a negative or
non-finite number) means **no cap**. AI uses the per-account override, else `ai.accountQuestionLimit`,
else admin = unlimited; with no cap known the count is shown without a bar. Send `aiQuestionLimit` for
accounts whose cap differs from the global one (for example Pro's "monthly-high" quota).

If `accounts` is shorter than `totals.accounts` the UI says so; "Near or over limit" then counts only listed accounts.

## Levels

`ok` below 80%, `warn` (High) from 80%, `critical` (Near limit / At limit) from 95%, `over` above 100%.
Thresholds live in `quotaModel.js` (`WARN_RATIO`, `CRITICAL_RATIO`).

## Dev

`vite.config.js` now routes `/api/admin/*` through the same gateway as auth/workspace/AI (it previously fell
through to the SPA). Without a backend that implements the endpoint, the dashboard shows
"This backend doesn't provide usage data yet".
