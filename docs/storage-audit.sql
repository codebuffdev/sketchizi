-- Logical size per relation (heap, TOAST, indexes)
SELECT c.relname,
  pg_size_pretty(pg_relation_size(c.oid)) AS heap,
  pg_size_pretty(pg_total_relation_size(c.oid) - pg_table_size(c.oid)) AS indexes,
  pg_size_pretty(pg_table_size(c.oid) - pg_relation_size(c.oid)) AS toast_etc
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('sketchizi_ai','public') AND c.relkind = 'r'
ORDER BY pg_total_relation_size(c.oid) DESC;

-- Dead tuples and vacuum state
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables WHERE schemaname = 'sketchizi_ai';

-- JSON payload size versus rewrite count
SELECT name, revision, serialized_bytes, pg_column_size(document) AS stored_bytes
FROM sketchizi_ai.workspace_diagrams ORDER BY revision DESC;

-- Database total
SELECT pg_size_pretty(pg_database_size(current_database()));
