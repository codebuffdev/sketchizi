# sketchizi local sidecar (Developer / BYODB mode)

Spring Boot service + Postgres for self-hosted storage. The sketchizi web app talks to it directly from the
browser at `http://localhost:8090`, so no GitHub login and no Neon Free-tier limits apply.

```bash
cp .env.local.example .env   # optional
docker compose up -d --build
curl http://localhost:8090/api/health/db
```

Then in sketchizi: Welcome screen → **Self-hosting? Connect a local Postgres container →** (or click the storage pill
in the top bar), enter `http://localhost:8090`, tick migrate if you want existing browser work copied, and
**Test Connection & Activate**. Data lives in `./sketchizi-pgdata`.

## Endpoints
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health/db` | Connectivity, version, latency, schema status |
| POST | `/api/byodb/bootstrap` | Idempotent creation of `workspaces`, `workspace_tabs`, `canvas_splits`, `tasks`, `task_edges` |
| GET/POST/PATCH/DELETE | `/api/workspace/projects[/{id}]` (alias `/api/workspaces`) | Workspaces |
| GET/POST/PUT/PATCH/DELETE | `/api/workspace/diagrams[/{id}]` | Tabs/canvases (PUT needs `If-Match: <revision>`) |
| GET/PUT | `/api/byodb/tasks` (alias `/api/tasks`) | Tasks + task edges |

## Config
`SKETCHIZI_MODE=local` (default) runs every request as `local-dev-user`. `SKETCHIZI_ALLOW_DB_OVERRIDE=true` honours the
optional `X-Sketchizi-DB-Config: postgresql://…` header; set it to `false` to pin the container's own database.
CORS allows `https://sketchizi.pages.dev` and `http://localhost:*` (override with `SKETCHIZI_CORS_ORIGINS`), and answers
Chrome's Private Network Access preflight.

Only port 8090 is published, bound to 127.0.0.1. Never expose Postgres (5432).
