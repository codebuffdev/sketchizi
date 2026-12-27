# Offline-first and sync

Sketchizi installs as an app, opens without a connection, keeps every edit made offline, and merges it
with the server copy when the connection returns. Nothing is silently dropped.

## Pieces

| Concern | Where |
| --- | --- |
| Installable app | `public/manifest.webmanifest` (PNG 192/512 + maskable icons), `src/pwa/registerServiceWorker.js` |
| Opens offline | `public/service-worker.js` (app shell + precache), `scripts/vite-precache-plugin.mjs` (build step) |
| Durable queue of unsynced edits | `src/features/offline/outbox.js` on IndexedDB (`kvStore.js`) |
| Cached diagrams for offline reading | `src/features/offline/diagramCache.js` |
| Merge | `src/features/offline/sceneMerge.js` (scenes), `taskMerge.js` (tasks) |
| Background replay | `src/features/offline/syncEngine.js`, started by `startOfflineSync.js` |
| Status UI | `OfflineStatusLayer.jsx` (badge, update + install prompts), header pill in `DesktopAppHeader.jsx` |
| Editor integration | `src/hooks/useDocumentPersistence.js` (records every cloud save to the outbox, merges on conflict) |

## How a save travels

1. The editor builds the cloud document and **writes it to the outbox first**, then sends the request.
2. On success the entry is acknowledged and removed. On a network failure it stays; the editor's own
   retry/backoff continues, and the background engine takes over when the editor is idle or closed.
3. Leaving the page sends a waiting save at once. An edit that is not in the outbox by then is also copied to
   `localStorage` (`unloadJournal.js`), the only write certain to finish while a page closes. The next page moves
   the copy into the outbox before it opens the diagram.
4. The outbox keeps **one entry per diagram** (the latest scene), so it grows with the number of diagrams
   touched, not with the number of edits.

Entries are scoped to *storage target + signed-in account*. They are never replayed under another
account or target, and are never deleted automatically: a refused entry is parked as `failed` with a
reason and stays visible in the sync panel until the person retries or discards it.

## Conflicts

Every save sends the revision it was based on (`If-Match`). A 409 means the server moved on:

1. fetch the server copy;
2. if it equals our scene, our earlier request had already landed: acknowledge it;
3. otherwise **three-way merge** (`sceneMerge.js`) against the last state known to be on the server;
4. save the merged scene on the new revision (up to 3 rounds if it keeps moving).

Cloud documents store only live elements (no tombstones), so the merge uses a stored *base*
(`id -> version:versionNonce`) to tell "deleted on one side" from "added on the other". Per element:
changed on one side only → that side; both → higher `version` (tie: lower `versionNonce`, Excalidraw's
rule); deleted vs untouched → deleted; deleted vs edited → the edit survives. With no base nothing is
treated as deleted (union). When the same element was edited in both places, the losing version is saved
as **"<name> (conflicted copy)"** so no work vanishes. If anything in the automatic path throws, the
editor falls back to the original "reload latest / download backup" banner.

## Open diagrams

* While the editor has a diagram open and active, it **claims** it (20 s lease renewed on each save);
  the background engine leaves claimed diagrams alone. One writer per diagram per tab.
* Reopening a diagram offline serves the last copy opened on this device **with unsynced edits on top**.
  Reopening it online while edits are waiting merges them with the server copy immediately.
* `workspaceClient.getDiagram` is read-through; `workspaceTransport` is the raw network layer used by
  the sync engine (so a replay never reads its own queue).

## Privacy

* The service worker still never caches `/api/auth`, `/api/ai` or `/api/workspace`.
* Cached diagrams live in IndexedDB, scoped per account, and are **wiped on sign-out**. Unsynced edits are
  kept on the device (they are the person's work) but are only ever replayed for the same account.
* If the browser blocks IndexedDB the layer degrades to memory and the sync panel warns that waiting
  changes would not survive closing the tab.

## Tasks

The task board lives in localStorage. For an account, see `docs/storage-targets.md`. For Custom Postgres, `startOfflineSync.js` runs a per-item three-way
merge (`taskMerge.js`) instead of overwriting the remote copy: edits on different tasks are both kept,
same-task conflicts use `updatedAt`, a delete loses to an edit, dangling dependency edges are dropped.
The "copy local data to Postgres" step in the Developer Studio inspector now merges too.

## Metadata

Renames, chapter order/status and "last opened" are idempotent PATCHes. When they fail because the server
is unreachable they are queued (coalesced per diagram) and replayed.

## Multiple tabs

Replay is exclusive across tabs through the Web Locks API; `BroadcastChannel` keeps every tab's badge in
sync. Browsers without those APIs fall back to per-tab replay, which is safe because conflicts are merged.

## Backend

Only one change, in the local sidecar: `POST /api/workspace/diagrams` accepts `clientId` and returns the
existing diagram for a repeated id, so a replayed create cannot duplicate. The hosted service receives the
same `clientId` + `Idempotency-Key` header; if it does not honour them, the worst case is one duplicate
copy after a create whose response was lost.

## Manual verification checklist (needs a real browser)

1. `npm run build && npm run preview`, open the app, wait for "Sketchizi is ready to work offline".
2. DevTools → Network → Offline, reload: the editor opens (not the "offline" text page).
3. Open a cloud diagram, go offline, edit, reload while offline: edits are still there; the badge says
   "Offline · 1 change saved on this device".
4. Go online: the badge shows "Syncing…" then disappears; the diagram on the server has the edits.
5. Two browsers on the same diagram: edit different shapes while one is offline, reconnect: both edits
   are present after the merge and a toast says "Merged changes from another session".
6. Edit the *same* shape on both: the newest edit wins and "(conflicted copy)" appears in the project.
7. Sign out: cached diagrams are gone (Application → IndexedDB → `sketchizi-offline` → `diagrams` empty).
8. Deploy a new build: the existing tab shows "A new version of Sketchizi is available" → Reload.

## Known limits

* Creating a *new* cloud diagram still needs a connection (the diagram limit is checked first).
* Code-split features are cached after install in the background; a feature never opened and not yet
  warmed may be unavailable offline.
* Real-time collaboration needs a connection; offline you are editing your own copy.
