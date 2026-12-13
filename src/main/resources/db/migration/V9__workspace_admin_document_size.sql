-- WorkspaceService enforces the standard-account limit before writing.
-- The initial table check cannot distinguish standard accounts from admins.
ALTER TABLE sketchizi_ai.workspace_diagrams
    DROP CONSTRAINT workspace_diagrams_serialized_bytes_check,
    ADD CONSTRAINT workspace_diagrams_positive_serialized_bytes_check
        CHECK (serialized_bytes >= 1);
