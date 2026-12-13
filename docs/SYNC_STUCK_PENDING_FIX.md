# Sync: stuck "Waiting to sync" entry + notification redesign

## Root cause

The outbox had one status for four different situations: `pending` meant "queued", "being sent",
"skipped for a reason nobody recorded" and "retrying forever". The UI mapped every `pending` entry to a
permanent "Syncing N change(s)…" badge. Three defects let an entry sit in that state indefinitely
(reproduced by failing probes against the original code, now regression tests in `tests/sync-stuck-regression.test.js`):

1. **Silent skip.** A refusal because another storage target is active (`StorageTargetMismatchError`, HTTP 423)
   was classified `skip`: nothing was written to the entry, so it stayed `pending` with an empty error forever.
   The editor writes the outbox entry *before* its request, so the refused request left that entry behind.
   Reload, "Retry now" and browser restarts all re-ran the same refusal.
2. **Infinite retry of non-network errors.** Any exception without an HTTP status was treated as retryable, so an
   unexpected local error (bad payload, a bug) looped forever as `pending`.
3. **No watchdog.** The engine is single-flight and holds the cross-tab Web Lock for the whole flush; one request that
   never settled made "Retry now" a no-op and starved every other tab.

Contributing: the editor acknowledged the queue entry only *after* `chapterActivityStore.mergeServer()` (an exception
there stranded a server-saved entry); the `self-echo` conflict verdict never acknowledged; `dropPendingSave` had no callers;
replayed creates were rejected by the gateway's duplicate-name check even when the "duplicate" was the same request.

Ruled out by tracing/tests: sequence numbers/stale seq in `ack`, claim expiry (TTL 20s, force bypasses), entry
re-creation loops, server returning success unrecognised (`revisionOf` is tolerant), Web Lock `ifAvailable` handling.

Not verifiable from the ZIP alone: which of 1/2/3 your specific entry hit. The queue now records the reason, so the
Details view of the notice will say.

## Behaviour after the fix

| State | Meaning | Shown to user |
|---|---|---|
| syncing / queued / retrying / offline | background work, automatic backoff | nothing |
| (save confirmed, queue empty) | | "All changes saved" for ~2.4 s, debounced, ≤ 1 per 12 s |
| stalled | failing > 2 min while online | notice: work is safe, still retrying |
| auth (`paused`) | session expired | notice: sign in |
| blocked | belongs to another storage target | notice with reason; resumes when that storage is active |
| failed | refused for good / unexpected error | notice: document, reason, Retry, Details |

Close only hides the notice (a tiny chip keeps it reachable). Nothing in the notification layer can touch the outbox.

## Changed files
`src/features/offline/{outbox,syncEngine,runtime,useOfflineStatus,OfflineStatusLayer}.js(x)`, new `syncNotices.js`,
`src/styles/offline-sync.css`, `src/hooks/useDocumentPersistence.js`, `functions/api/workspace/[[path]].js`,
`package.json` (script `test:offline-sync`), tests: `sync-stuck-regression`, `sync-notifications`,
updated `offline-outbox-and-engine`, `workspace-gateway`.
