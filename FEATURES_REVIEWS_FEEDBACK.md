# Sketchizi Reviews, Private Feedback, Admin, and Join the Team

This change adds the initial feature implementation to the existing React frontend and unified Spring Boot backend. Existing canvas, collaboration, authentication, and AI Ask source files are otherwise left intact.

## Frontend routes

- `/reviews` — public, moderated reviews and aggregate rating
- `/reviews/write` — submit a review
- `/reviews/mine` — edit or delete the signed-in user's review
- `/feedback/new` — submit private feedback
- `/feedback` — list the signed-in user's feedback
- `/feedback/:id` — feedback details and status history
- `/admin/reviews` — admin moderation and private feedback queues
- `/join-team` — team application form with CV attachment

## API and database

The Pages Functions proxy the new feature routes to `AUTH_SERVICE_ORIGIN`. The Spring Boot backend uses the existing OIDC session and CSRF configuration. Migration `V6__reviews_feedback_and_team_applications.sql` adds review, report, private feedback, status-history, and private-response tables in `sketchizi_ai`.

New API route families:

- `GET /api/reviews` and `GET /api/reviews/summary` are public.
- Authenticated review mutations use `/api/reviews` and `/api/reviews/mine`.
- Private feedback uses `/api/feedback` and `/api/feedback/mine`.
- Admin operations use `/api/admin/reviews`, `/api/admin/reports`, and `/api/admin/feedback`.
- Join Team uses multipart `POST /api/team-applications`.

## Required Render environment configuration

- `ADMIN_GOOGLE_SUBJECTS`: comma-separated stable Google OIDC `sub` values allowed to administer reviews and feedback. Leave empty to disable admin access.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_AUTH`, `SMTP_STARTTLS`: SMTP delivery settings.
- `TEAM_APPLICATION_RECIPIENT`: destination email for team applications.
- `TEAM_APPLICATION_SENDER`: verified sender address.
- `TEAM_CV_MAX_BYTES` (default 5242880), `TEAM_CV_MAX_SIZE` (default `5MB`), and `TEAM_REQUEST_MAX_SIZE` (default `6MB`).

Without the admin allowlist, admin APIs fail closed. Without SMTP recipient/sender configuration, the team application endpoint returns a service-unavailable response rather than claiming success. Do not commit these values to source control.

## Verification status

- Frontend existing Node tests plus the new community gateway tests: 130 passed, 1 failed in the all-tests run. The failing collaboration-sync characterization test could not load its expected test dependency in this environment.
- Community gateway tests: 3 passed.
- Frontend production build could not be run because Vite was unavailable after dependency installation timed out; npm registry access/cache was unavailable.
- Backend Maven tests could not be run because Maven is not installed in the environment.

Run `npm ci && npm run build && node --test tests/*.test.js` in the frontend repo, and `mvn test` in the backend repo before deploying. Review the database migration against a staging PostgreSQL database before production deployment.

## Review deletion privacy hardening

When an author deletes a review, or an administrator removes a published review after a report, the review remains soft-deleted for audit and is excluded from public listing/aggregates. The stored display name is replaced with `Deleted user` and the title/body are cleared so deleted review content is not retained unnecessarily. The account subject and lifecycle timestamps remain on the restricted record for audit/ownership history.
