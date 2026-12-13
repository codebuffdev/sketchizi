-- Persistent chapter activity history (bounded list of edit sessions, merged by session id in the service layer).
ALTER TABLE sketchizi_ai.workspace_diagrams
    ADD COLUMN IF NOT EXISTS activity_history JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE sketchizi_ai.workspace_diagrams
    DROP CONSTRAINT IF EXISTS ck_workspace_diagram_activity_history_array;
ALTER TABLE sketchizi_ai.workspace_diagrams
    ADD CONSTRAINT ck_workspace_diagram_activity_history_array CHECK (jsonb_typeof(activity_history) = 'array');

-- created_at is immutable: reject any UPDATE that tries to change it.
CREATE OR REPLACE FUNCTION sketchizi_ai.workspace_diagrams_keep_created_at() RETURNS trigger AS $$
BEGIN
    NEW.created_at := OLD.created_at;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_workspace_diagrams_keep_created_at ON sketchizi_ai.workspace_diagrams;
CREATE TRIGGER trg_workspace_diagrams_keep_created_at
    BEFORE UPDATE ON sketchizi_ai.workspace_diagrams
    FOR EACH ROW EXECUTE FUNCTION sketchizi_ai.workspace_diagrams_keep_created_at();
