-- Adds role/plan to the existing sketchizi_users table (created by schema.sql in the default schema,
-- not in sketchizi_ai). Non-breaking: both columns default to 'free'. Admin is never stored: it is resolved at
-- runtime from ADMIN_GOOGLE_SUBJECTS / APP_WORKSPACE_ADMIN_EMAILS. schema.sql repeats these ALTERs so the
-- result is the same whichever of Flyway and schema.sql runs first.
DO $$
DECLARE
    users_table regclass := COALESCE(to_regclass('public.sketchizi_users'), to_regclass('sketchizi_ai.sketchizi_users'));
BEGIN
    IF users_table IS NOT NULL THEN
        EXECUTE format('ALTER TABLE %s ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT %L', users_table, 'free');
        EXECUTE format('ALTER TABLE %s ADD COLUMN IF NOT EXISTS plan VARCHAR(16) NOT NULL DEFAULT %L', users_table, 'free');
    END IF;
END
$$;
