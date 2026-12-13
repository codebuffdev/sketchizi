CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_subject VARCHAR(255) NOT NULL,
    name VARCHAR(120) NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    description VARCHAR(1000) NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    archived_at TIMESTAMPTZ,
    CONSTRAINT uq_workspace_projects_id_owner UNIQUE (id, owner_subject)
);

CREATE INDEX IF NOT EXISTS idx_workspace_projects_owner_updated
    ON sketchizi_ai.workspace_projects (owner_subject, updated_at DESC)
    WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_diagrams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL,
    owner_subject VARCHAR(255) NOT NULL,
    name VARCHAR(120) NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    format VARCHAR(32) NOT NULL CHECK (format IN ('sketchizi', 'excalidraw')),
    document JSONB NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision >= 1),
    serialized_bytes INTEGER NOT NULL CHECK (serialized_bytes BETWEEN 1 AND 2097152),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_opened_at TIMESTAMPTZ,
    CONSTRAINT fk_workspace_diagram_owner_project
        FOREIGN KEY (project_id, owner_subject)
        REFERENCES sketchizi_ai.workspace_projects(id, owner_subject)
        ON DELETE CASCADE,
    CONSTRAINT ck_workspace_diagram_document_object CHECK (jsonb_typeof(document) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_workspace_diagrams_owner_project_updated
    ON sketchizi_ai.workspace_diagrams (owner_subject, project_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_diagrams_owner_recent
    ON sketchizi_ai.workspace_diagrams (owner_subject, last_opened_at DESC NULLS LAST);
