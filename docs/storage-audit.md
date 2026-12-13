# Storage audit log

Purpose: separate live application data from history/overhead in the Neon
project, and compare before/after each Workspace storage stage.
Design reference: "Sketchizi Workspace Storage and Multi-Project Neon Design".

## How to run

1. Run the queries in `docs/storage-audit.sql` in the Neon SQL editor.
2. From the Neon console record: logical data size, restore-history size,
   and the total counted against the 1 GB limit.
3. Add a row below. Never paste connection strings or credentials here.

## Results

| Date | Stage | Diagrams | Avg JSON bytes | workspace_diagrams total | pg_database_size | Neon console total | Neon history/overhead |
|---|---|---|---|---|---|---|---|
| 2026-11-27 | baseline (before any change) | 12 | 843,969 | 28 MB | 38 MB | 63.97 MB | PENDING (user to record) |

Interpretation: (console total) minus (pg_database_size) is history/overhead.
If that gap grows with editing hours, write volume is the cost driver.
