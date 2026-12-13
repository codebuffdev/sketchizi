# GET /api/admin/usage

Backs the admin **Usage & Quotas** dashboard in the PWA (`docs/ADMIN_USAGE_QUOTA_DASHBOARD.md` in the frontend repo).

- **Auth:** `@RequireRole(ADMIN)`: anonymous 401, non-admin 403. `Cache-Control: no-store`. Every read is logged (admin subject and range only).
- **Query:** `range=24h|7d|30d` (anything else falls back to `7d`).
- **Code:** `AdminUsageController`, `AdminUsageService` (one SQL pass per section, read-only transaction).

## Field sources

| Field | Source |
| --- | --- |
| `totals.accounts`, `totals.byRole` | `sketchizi_users`, roles resolved like `UserRoleService` (config admin, then `role`/`plan` = pro, else free) |
| `totals.projects`, `totals.storageBytes` | `workspace_diagrams` (a "project" in the UI is a cloud diagram: the unit capped at 3 free / `PRO_WORKSPACE_DIAGRAM_LIMIT` pro). Storage is `SUM(serialized_bytes)` |
| `ai.windowHours`, `accountQuestionLimit`, `maxConcurrent` | same config keys as `/api/admin/diagnostics` |
| `ai.questionsInRange`, `ai.series` | answered requests (built-in and BYOK) by UTC completion day, zero-filled |
| `accounts[].aiQuestions` | built-in questions in the current rolling window, including pending leases: the count the cap enforces |
| `accounts[].projectLimit` | free = 3, pro = `PRO_WORKSPACE_DIAGRAM_LIMIT` (the enforced caps); omitted for admins |
| `accounts[]` | top 200 by worst of diagram and AI-window pressure; admins rank last |

## Intentionally omitted (UI shows "—")

- `ai.rejectedInRange` / `series[].rejected`: quota and concurrency rejections are thrown before any row is written, so they are not recorded.
- `accounts[].githubRepos`: the backend stores one connection per account, not repository counts.
- Storage limits: the backend caps document size, not total storage, so the UI's role defaults apply.

## Caveat

Admin detection by email matches `APP_WORKSPACE_ADMIN_EMAILS` against the stored email. `email_verified` is not stored, so unlike live requests this cannot check it.
