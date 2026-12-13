package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.workspace.WorkspaceFileModel.SplitResult;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Moves images of existing inline diagrams into workspace_diagram_files, one diagram per transaction.
 * Idempotent and resumable. Each conversion is verified (reassembled document must equal the original)
 * before the row is flipped to files_split = TRUE. Revision and updated_at are never changed.
 */
@Service
public class WorkspaceFileBackfillService {
    private static final Logger log = LoggerFactory.getLogger(WorkspaceFileBackfillService.class);

    public record Summary(int converted, int skipped, int failed) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final WorkspaceFileStore files;
    private final WorkspaceDocumentSplitter splitter;
    private final WorkspaceDocumentAssembler assembler;
    private final WorkspaceFilesSettings settings;
    private final TransactionTemplate transactions;

    public WorkspaceFileBackfillService(JdbcTemplate jdbc, ObjectMapper mapper, WorkspaceFileStore files,
            WorkspaceDocumentSplitter splitter, WorkspaceDocumentAssembler assembler, WorkspaceFilesSettings settings,
            PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.files = files;
        this.splitter = splitter;
        this.assembler = assembler;
        this.settings = settings;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    public Summary backfillAll() {
        List<UUID> ids = jdbc.query("""
            SELECT id FROM sketchizi_ai.workspace_diagrams
             WHERE files_split = FALSE AND jsonb_typeof(document -> 'files') = 'object'
             ORDER BY created_at
            """, (rs, row) -> rs.getObject("id", UUID.class));
        int converted = 0;
        int skipped = 0;
        int failed = 0;
        for (UUID id : ids) {
            try {
                Boolean done = transactions.execute(status -> backfillOne(id));
                if (Boolean.TRUE.equals(done)) converted++; else skipped++;
            } catch (RuntimeException e) {
                failed++;
                log.error("Workspace file backfill failed for diagram {} ({})", id, e.getClass().getSimpleName());
            }
        }
        log.info("Workspace file backfill finished: converted={} skipped={} failed={}", converted, skipped, failed);
        return new Summary(converted, skipped, failed);
    }

    boolean backfillOne(UUID id) {
        List<String> documents = jdbc.query("""
            SELECT document::text FROM sketchizi_ai.workspace_diagrams
             WHERE id = ? AND files_split = FALSE FOR UPDATE
            """, (rs, row) -> rs.getString(1), id);
        if (documents.isEmpty()) return false;
        JsonNode original;
        try {
            original = mapper.readTree(documents.get(0));
        } catch (Exception e) {
            throw new IllegalStateException("Stored diagram document is invalid JSON.", e);
        }
        if (!original.isObject()) return false;
        SplitResult split = splitter.split(original, settings.decodedStorage());
        if (!split.applied()) return false;

        files.deleteAll(id);
        files.sync(id, split.files());
        JsonNode rebuilt = assembler.assemble(split.document(), files.load(id));
        if (!original.equals(rebuilt)) throw new IllegalStateException("Round-trip verification failed.");

        ObjectNode stripped = split.document();
        String strippedJson;
        try {
            strippedJson = mapper.writeValueAsString(stripped);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to serialize diagram document.", e);
        }
        jdbc.update("UPDATE sketchizi_ai.workspace_diagrams SET document = ?::jsonb, files_split = TRUE WHERE id = ?", strippedJson, id);
        return true;
    }
}
