-- Stage 1: store diagram images outside the diagram document (additive; nothing is dropped or rewritten).
-- files_split = FALSE keeps the previous behaviour (images inline in document).
ALTER TABLE sketchizi_ai.workspace_diagrams
    ADD COLUMN IF NOT EXISTS files_split BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_diagram_files (
    diagram_id     UUID         NOT NULL
                   REFERENCES sketchizi_ai.workspace_diagrams(id) ON DELETE CASCADE,
    file_id        VARCHAR(128) NOT NULL,
    content_sha256 CHAR(64)     NOT NULL,
    encoding       VARCHAR(8)   NOT NULL CHECK (encoding IN ('base64', 'text')),
    mime_type      VARCHAR(100),
    meta           JSONB        NOT NULL,
    data_bytes     BYTEA,
    data_text      TEXT,
    stored_bytes   INTEGER      NOT NULL CHECK (stored_bytes > 0),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (diagram_id, file_id),
    CONSTRAINT ck_workspace_diagram_files_payload CHECK (
        (encoding = 'base64' AND data_bytes IS NOT NULL AND data_text IS NULL AND mime_type IS NOT NULL)
        OR (encoding = 'text' AND data_text IS NOT NULL AND data_bytes IS NULL)),
    CONSTRAINT ck_workspace_diagram_files_meta_object CHECK (jsonb_typeof(meta) = 'object')
);

-- Images are already compressed; skip pointless TOAST compression attempts.
ALTER TABLE sketchizi_ai.workspace_diagram_files ALTER COLUMN data_bytes SET STORAGE EXTERNAL;
