# Roles and entitlements

`UserRoleService` (`dev.sketchizi.auth.role`) is the single source of truth for `admin | pro | free`.

| Order | Rule | Source |
|---|---|---|
| 1 | Google `sub` is listed | `ADMIN_GOOGLE_SUBJECTS` -> `admin` |
| 2 | Verified Google email is listed (case-insensitive) | `APP_WORKSPACE_ADMIN_EMAILS` -> `admin` |
| 3 | `role` or `plan` is `pro` on the user's `sketchizi_users` row | database -> `pro` |
| 4 | anything else | `free` |

Admin is decided by configuration only; a database value of `admin` never grants admin. GitHub identities
(`github:<id>`) never match Google subjects or admin emails.

## Surfaces
- `GET /api/auth/me` -> `user.role`, `user.plan`, `user.isAdmin` (also mirrored at the top level).
- `GET /api/workspace/limits` -> adds `role` and `maxDocumentBytes` (whole-document cap for the account; null = unlimited/admin).
  The frontend uses `maxDocumentBytes` to pre-check uploads instead of waiting for a 413.
- AI Ask: `IdentityAssertionService` marks admins (by subject or email) so they skip account/conversation quotas
  and per-minute limits; request-size and provider-timeout guards still apply.
- Cloud Workspace: Free 3 diagrams / 2 MiB each; Pro `PRO_WORKSPACE_DIAGRAM_LIMIT` (50) / `PRO_WORKSPACE_DOCUMENT_BYTES`
  (10 MiB); admin unlimited. Free users over the diagram cap get `403 {"code":"diagram_limit_reached","requiredRole":"pro","currentRole":"free"}`
  (the original code is kept for existing clients; the role fields are additive). The oversize-document response keeps `413 document_too_large` and adds the same `requiredRole`/`currentRole` fields.
- `@RequireRole(UserRole.PRO|ADMIN)` on a controller or method (enforced for `/api/**` by `RequireRoleInterceptor`),
  or `PrivilegeGuard.requireAtLeast(user, UserRole.PRO)` inside a service. Blocked -> HTTP 403
  `{code: UPGRADE_REQUIRED | ADMIN_REQUIRED, requiredRole, currentRole}`; anonymous -> 401.
- `GET /api/admin/entitlements` is an admin-only inspector of the effective limits.

## Granting Pro
`UPDATE sketchizi_users SET role = 'pro', plan = 'pro' WHERE provider = 'google' AND provider_subject = '<sub>';`
(takes effect within ~15 s; the lookup is cached briefly).

## Admin diagnostics (`GET /api/admin/diagnostics`)
Admin-only (`@RequireRole(ADMIN)`): anonymous -> 401, free/pro -> 403, admin -> 200 `{build, quotas, runtime, collab}`.
The payload is built from an explicit allowlist of config keys; secrets are never read. `runtime.dbHealthy` is a
`SELECT 1` bounded to 1 s (including pool wait). `collab.activeRooms` and `runtime.builtinModel` are small additions to the contract.

Build metadata: `git-commit-id-maven-plugin` writes `git.properties` (commit id, branch, build time only) and the build never
fails without `.git`. Without it the commit comes from the first valid of `GIT_COMMIT_SHA`, `RENDER_GIT_COMMIT`,
`RAILWAY_GIT_COMMIT_SHA`, `COMMIT_SHA` (branch: `GIT_BRANCH`, `RENDER_GIT_BRANCH`, `RAILWAY_GIT_BRANCH`). Docker builds can also pass
`--build-arg GIT_COMMIT_SHA=$(git rev-parse HEAD) --build-arg GIT_BRANCH=main`. Values that are not hex / safe branch names are reported as `unknown`.

## Email verification
Admin-by-email only applies to Google identities whose email is not reported as unverified (`email_verified != false`).
Every path now keeps that state: `/api/auth/me`, `@RequireRole`, Community, and Cloud Workspace (which uses the authenticated
principal, not a rebuilt account id). The AI gateway assertion may carry an `email_verified` boolean claim; an explicit `false` is
never trusted for admin-by-email, while an absent claim keeps the previous behaviour. `/api/auth/me` exposes `user.emailVerified`
so the gateway can forward it (the gateway lives in the frontend repository: `functions/api/ai/[[path]].js`).
