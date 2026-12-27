# Storage targets: switching safely

Sketchizi has three storage targets. **Only one is active at a time.** This is not a multi-database workspace:
there are no simultaneous writes and no sync layer between targets.

| Target | Data location | Selector label |
|---|---|---|
| This Device | Browser IndexedDB | `local_browser` |
| Cloud | Hosted Spring Boot backend, Neon PostgreSQL | `neon_cloud` |
| Custom Postgres | Local Docker sidecar (`http://localhost:8090`) or an external PostgreSQL | `custom_postgres` |

## The one rule

**Switching the active target never copies, moves, clears or deletes data.** It only changes where Sketchizi
reads and saves from that point on. Each target keeps its own workspaces; switching back restores them.
Migration is a separate, explicit action (the opt-in checkbox in the storage modal, OFF by default).

## How it works

- `src/services/storage/storageTargets.js` is the single source of truth: the active target (persisted in
  `localStorage["sketchizi_storage_mode"]`, so it survives refresh and restart), the Custom Postgres connection
  (kept when you switch away), per-target health, a **storage epoch** that increments on every switch, and
  tracking of in-flight writes.
- `workspaceClient` snapshots the target once per request. A write therefore always finishes on the provider it
  started on, even if you switch mid-flight. A *read* that finishes after a switch is discarded
  (`storage_epoch_changed`) so a late reply can never fill the new target's lists.
- `diagramOwnership.js` remembers which provider issued each project/diagram id. A request for an id owned by a
  different provider is refused **before any network call** (`storage_target_mismatch`, HTTP-style 423; not a
  revision conflict and not auto-retried). Canvases persist their provider in `cloudSession.providerId`.
- The project-list cache is per provider. Cloud keeps the original key `sketchizi.workspace.cache.v1`; other
  providers use `sketchizi.workspace.cache.v1:<provider key>`.
- `switchStorageTarget()` lets in-flight writes settle (bounded wait), then switches. Unsent edits stay in their
  canvas in IndexedDB and are never redirected to another target; they sync again when their target is active.
- On startup (and on every switch) the active target is probed read-only. If it is unreachable, a notice
  explains it and offers **Retry** and **Storage settings**. Sketchizi never falls back to another target and
  never creates an empty workspace.

## Canvases that belong to an inactive target

They stay open and keep their content. They are not refreshed from, saved to, or deleted on the active target.
Canvases saved before provider stamps existed are treated as **Cloud** canvases and are never reinterpreted as
Custom Postgres. Because the Custom Postgres provider key includes the sidecar URL and database host/name,
pointing Custom Postgres at a *different* database makes its old canvases belong to the old database.

## Tasks

The task list lives in `localStorage` (`sketchizi.taskManager.v1`) and works without an account or a connection.

- **Signed in** (`src/features/tasks/taskCloud.js`): the list is also kept in the account, `GET`/`PUT /api/workspace/tasks`.
  It is read when the app opens and when the tab is looked at again, and written a few seconds after a change. Never on a
  timer, so that the database can sleep. A write names the revision it started from; the server refuses a stale one and the
  two lists are merged task by task (`taskMerge.js`, the newest `updatedAt` wins).
- **Someone chose This Device** explicitly, or is signed out: nothing is sent.
- **Custom Postgres**: `startOfflineSync.js` keeps the list at `/api/byodb/tasks`.

The list carries its owner (`meta.owner`). When somebody else signs in, it is put aside under
`sketchizi.tasks.aside.v1:<account>` with whatever it has not sent yet, and comes back with its owner.

## This Device and Cloud

`This Device` and `Cloud` have always used the same remote route, so Cloud-bound canvases keep syncing to Cloud
while This Device is selected. This is existing behaviour and is unchanged; only Custom Postgres reroutes.

## Tests

`tests/storage-targets.test.js` (part of `npm run test:all`) covers switching, isolation, cache separation,
stale responses, in-flight writes, persistence, sidecar-down behaviour and the data-safety guarantees.
