# Workspace storage, Stage 1: image split

Design reference: "Sketchizi Workspace Storage and Multi-Project Neon Design" (sections 6, 7, 14).

## What changed

- Flyway V10 adds `workspace_diagrams.files_split` (default FALSE) and `workspace_diagram_files`.
  Nothing existing is dropped or rewritten, so an older build keeps working on unsplit rows.
- With `files_split = TRUE`, a diagram's images live in `workspace_diagram_files`
  (one row per image, hash-addressed with a server-computed SHA-256) and `document.files`
  keeps only entries that cannot be split. Reads reassemble the identical JSON.
- The API contract, status codes, `If-Match` revision checks and the 2 MiB limit
  (measured on the full reassembled document) are unchanged.

## Flags (all default to false = previous behaviour)

| Variable | Effect |
|---|---|
| `WORKSPACE_FILES_SPLIT_WRITES` | New saves/creates store images in `workspace_diagram_files`. Saving with this off converts a split diagram back to inline. |
| `WORKSPACE_FILES_DECODED_STORAGE` | Strictly canonical base64 data URLs are stored as decoded bytes (about 25% smaller). Anything else is stored verbatim. Affects rows written afterwards, including the backfill. |
| `WORKSPACE_FILES_BACKFILL_ENABLED` | Runs the backfill once at startup. Turn it off again after a clean run. |

## Rollout

1. Deploy with all flags false. V10 is applied; behaviour is unchanged.
2. Rehearse on a Neon branch of `sketchizi-auth`: enable decoded storage and the backfill there, confirm the log line
   `Workspace file backfill finished: converted=N skipped=0 failed=0`, then delete the branch.
3. In production set `WORKSPACE_FILES_DECODED_STORAGE=true` (optional) and `WORKSPACE_FILES_BACKFILL_ENABLED=true`, restart,
   confirm `failed=0`, then set the backfill flag back to false.
4. Set `WORKSPACE_FILES_SPLIT_WRITES=true`.
5. Record `docs/storage-audit.sql` results and the Neon console history figure in `docs/storage-audit.md`.

The backfill converts one diagram per transaction, verifies the reassembled document equals the original before flipping the flag,
and never changes `revision`, `updated_at` or `serialized_bytes`. Re-running it is safe.

## Rollback

- Quick: set `WORKSPACE_FILES_SPLIT_WRITES=false`. Split diagrams stay readable and convert back to inline on their next save.
- Full (to run a build that predates Stage 1): run `docs/rollback/stage1-reinline-files.sql` in a transaction.
  It re-inlines every image and clears `files_split`. It is not a Flyway migration.
