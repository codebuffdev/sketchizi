-- Rollback helper for Stage 1 (NOT a Flyway migration; run manually inside a transaction).
-- Puts every split diagram's images back into document.files and clears files_split, so a build that
-- predates Stage 1 can read them. Revision, updated_at and serialized_bytes are left untouched.
-- PostgreSQL's encode(..., 'base64') inserts line breaks every 76 characters, so they are removed.

UPDATE sketchizi_ai.workspace_diagrams d
   SET document = jsonb_set(
           d.document,
           '{files}',
           COALESCE(d.document -> 'files', '{}'::jsonb) || f.files,
           true),
       files_split = FALSE
  FROM (
        SELECT diagram_id,
               jsonb_object_agg(
                   file_id,
                   meta || jsonb_build_object('dataURL',
                       CASE WHEN encoding = 'base64'
                            THEN 'data:' || mime_type || ';base64,' || replace(encode(data_bytes, 'base64'), E'\n', '')
                            ELSE data_text END)) AS files
          FROM sketchizi_ai.workspace_diagram_files
         GROUP BY diagram_id
       ) f
 WHERE f.diagram_id = d.id AND d.files_split;

-- Split diagrams that had no stored image rows (only inline leftovers) just need the flag cleared.
UPDATE sketchizi_ai.workspace_diagrams SET files_split = FALSE WHERE files_split;
