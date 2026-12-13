# Sketchizi Unified Backend

A single Spring Boot deployment hosting Google OAuth/session authentication, AI Ask, and the Sketchizi collaboration WebSocket endpoint. Collaboration remains a separate Java package within the same application, with its existing JSON protocol preserved for the unchanged Sketchizi 1.10.78 frontend.

## Runtime boundaries

- Authentication endpoints retain the existing `/auth/login/google`, `/api/auth/**`, and Spring OAuth callback routes.
- Collaboration is served by the public WebSocket endpoint `/collaboration`; `GET /health` remains available for the existing collaboration health checks. Host creation still requires the short-lived HMAC assertion from `/api/auth/collaboration-host-token`; guests can join an existing room without signing in.
- AI endpoints retain `/api/v1/ai/**` and the existing short-lived `X-Sketchizi-Identity` assertion contract used by the Cloudflare Pages AI gateway.
- AI security chain is ordered before the auth chain and only matches `/api/v1/ai/**`; the auth chain handles all other routes. The gateway continues to verify the existing server-side session before minting an AI assertion. The collaboration WebSocket handshake is explicitly public because room authorization is enforced in the collaboration protocol; host assertions are signed and room-bound.
- `sketchizi_users` and Spring Session JDBC tables remain in the existing default schema and are created idempotently by `schema.sql`.
- AI usage tables and Flyway history remain in the `sketchizi_ai` schema. The existing V1–V5 migration files are carried forward unchanged.
- AI Ask remains read-only. Built-in AI Ask calls Groq using the OpenAI-compatible `openai/gpt-oss-120b` model. The existing Gemini BYOK flow is retained. Existing 5-per-conversation and 10-per-rolling-12-hour built-in usage quotas, reservation logic, and request limits are retained.


## Built-in AI provider

The built-in AI Ask provider is configured to use Groq's OpenAI-compatible Chat Completions API with model ID `openai/gpt-oss-120b`. The API base URL is `https://api.groq.com/openai`; Spring AI adds the `/v1/chat/completions` path.

Set these Render environment variables (or equivalent local environment variables):

- `GROQ_API_KEY` — required; create it at https://console.groq.com/keys
- `GROQ_MODEL` — defaults to `openai/gpt-oss-120b`
- `GROQ_BASE_URL` — defaults to `https://api.groq.com/openai`
- `GROQ_MAX_COMPLETION_TOKENS` — defaults to `4096`; includes reasoning and visible completion tokens

The user-supplied Gemini BYOK path remains on Gemini and uses the submitted API key per request. Do not put either provider key in the React frontend. Check Groq's current model and account rate limits before production rollout: https://console.groq.com/docs/model/openai/gpt-oss-120b

## Build and test

Requires Java 17 and Maven 3.9+:

```sh
mvn -B -ntp test
mvn -B -ntp package
```


## Automated tests

The authentication integration tests use a disposable PostgreSQL 16 container through Testcontainers; H2 is not used. Run them from the project root with Docker available:

```bash
mvn clean test
```

The Testcontainers integration-test class is automatically skipped when Docker is unavailable (for example, during a container-image build environment without a Docker daemon). Unit tests still run. Run the full test command on a machine or CI runner with Docker to verify PostgreSQL migrations, Spring Session JDBC, and authentication flows.

## Deployment configuration

Deploy this folder as one Render Docker service. Configure the variables in `.env.example` using the values from the currently working services. Reuse the existing Neon database credentials and both existing signing secrets; do not rotate them during this consolidation unless the corresponding gateway and collaboration service are deliberately updated together.

Set the Cloudflare Pages environment variables `AUTH_SERVICE_ORIGIN` and `AI_SERVICE_ORIGIN` to the exact same unified service origin. Keep `AI_IDENTITY_HMAC_SECRET` in Cloudflare Pages and the backend identical. Keep `COLLAB_HOST_TOKEN_SECRET` unchanged: the auth controller issues the host assertion and the unified WebSocket endpoint verifies it using the same value. Retain the same value in the old Node service while it remains available for rollback. Neither secret belongs in frontend `VITE_*` variables.

Set `COLLAB_ALLOWED_ORIGINS` to the comma-separated origins that should be permitted to open browser WebSocket connections. Production defaults to `https://sketchizi.pages.dev` only. For local Vite development, append `http://localhost:5173,http://127.0.0.1:5173`; for a Pages preview test, add that exact preview origin in the test backend environment. Add custom frontend domains explicitly and do not use a broad wildcard in production.

The collaboration room registry and scene state are in-memory, as in the current Node implementation. Run one unified backend instance until room-state distribution is deliberately designed and tested; multiple instances would otherwise create isolated room registries.

Google OAuth authorized redirect URI remains:

`https://YOUR-UNIFIED-SERVICE.onrender.com/api/auth/oauth2/callback/google`

The Cloudflare auth gateway rewrites this public callback to Spring Security's internal `/login/oauth2/code/google` endpoint. Preserve the existing callback URL setup or update the Google OAuth console only as part of a coordinated deployment.

## Safe rollout

1. Deploy to a new Render service using the existing Neon database and current secrets; do not delete either existing service yet.
2. Confirm health, Google sign-in/sign-out, CSRF, session continuity, AI Built-in GPT-OSS 120B via Groq, Gemini BYOK, quota accounting, and host-authorization issuance.
3. Point both Cloudflare service-origin variables to the unified service only after verification.
4. Set the Cloudflare Pages build variable `VITE_COLLAB_WS_URL` to `wss://YOUR-UNIFIED-SERVICE.onrender.com/collaboration`, rebuild the frontend, and test authenticated host creation plus guest joining against the unified backend. Do not change React or Excalidraw source code for this cutover.
5. Verify empty-canvas creation, non-empty snapshots, images/files, permission requests, edit approval/revocation, chat audiences, host disconnect/recovery, guest leave, host termination, refresh/reconnect, and a backend restart.
6. Keep the old Node service available for rollback until production smoke tests pass. Rollback is performed by restoring the previous `VITE_COLLAB_WS_URL` and rebuilding/redeploying the unchanged frontend.


No database reset, drop, or truncation is part of this migration.

## GitHub sign-in configuration

Google sign-in remains enabled as before. GitHub sign-in is an optional second login provider and is disabled by default until its OAuth App credentials are configured. Set these backend environment variables:

- `GITHUB_CLIENT_ID`: OAuth App client ID.
- `GITHUB_CLIENT_SECRET`: OAuth App client secret.
- `GITHUB_OAUTH_ENABLED=true`: enables the GitHub button and login route.
- `PUBLIC_BASE_URL`: the public Sketchizi origin used by the existing Google callback configuration.

Register the GitHub OAuth App callback URL as `${PUBLIC_BASE_URL}/api/auth/oauth2/callback/github`, matching the existing callback convention used for Google. The Cloudflare Pages `/api/auth/*` gateway rewrites this callback to Spring Security's `/login/oauth2/code/github` endpoint. The requested `read:user` and `user:email` scopes are for identity/profile data only; they do not grant repository access. Repository authorization will be a separate later feature.

GitHub identities are keyed by GitHub's immutable numeric account ID and receive a provider-qualified Sketchizi subject (`github:<id>`). They are not automatically merged with Google accounts when email addresses match.

## Local sidecar + Postgres (no tunnel)

```bash
cp .env.local.example .env      # optional: change the DB password
docker compose up -d --build    # first build downloads Maven deps once; later builds reuse the BuildKit cache
```

Then open Sketchizi → Storage → Custom Postgres → *Local sidecar* → `http://localhost:8090`.
Postgres is not published to the host and the sidecar listens on `127.0.0.1` only. Never tunnel port 5432;
if you need another device, tunnel port 8090 only.

Hosted-backend BYODB (`X-Sketchizi-DB-Config`) only accepts `postgresql://` URIs to public hosts; private,
loopback and link-local addresses are refused unless `SKETCHIZI_MODE=local` or `BYODB_ALLOW_PRIVATE_HOSTS=true`.
