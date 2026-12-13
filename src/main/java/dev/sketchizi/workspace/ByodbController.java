package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.SketchiziPrincipal;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ByodbController {
    private static final Logger log = LoggerFactory.getLogger(ByodbController.class);
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final String appMode;

    public ByodbController(JdbcTemplate jdbc, ObjectMapper mapper, @Value("${app.mode:cloud}") String appMode) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.appMode = appMode;
    }

    /** Bump when {@link #BOOTSTRAP_DDL} changes. Stored in sketchizi_ai.byodb_schema_version. */
    public static final int BYODB_SCHEMA_VERSION = 2;

    /**
     * Mirrors the workspace tables of Flyway V8-V12 so a fresh BYODB database matches the primary schema
     * (composite FK, indexes, CHECKs, activity_history, created_at trigger). Every statement is idempotent and the
     * whole script runs in one transaction under an advisory lock, so a failure leaves nothing half-created.
     */
    private static final List<String> BOOTSTRAP_DDL = List.of(
        "CREATE SCHEMA IF NOT EXISTS sketchizi_ai",
        """
        CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_projects (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            owner_subject VARCHAR(255) NOT NULL,
            name VARCHAR(120) NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
            description VARCHAR(1000) NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            archived_at TIMESTAMPTZ,
            CONSTRAINT uq_workspace_projects_id_owner UNIQUE (id, owner_subject)
        )
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_workspace_projects_owner_updated
            ON sketchizi_ai.workspace_projects (owner_subject, updated_at DESC) WHERE archived_at IS NULL
        """,
        """
        CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_diagrams (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            project_id UUID NOT NULL,
            owner_subject VARCHAR(255) NOT NULL,
            name VARCHAR(120) NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
            format VARCHAR(32) NOT NULL CHECK (format IN ('sketchizi', 'excalidraw')),
            document JSONB NOT NULL,
            files_split BOOLEAN NOT NULL DEFAULT FALSE,
            revision BIGINT NOT NULL DEFAULT 1 CHECK (revision >= 1),
            serialized_bytes INTEGER NOT NULL CHECK (serialized_bytes >= 1),
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_opened_at TIMESTAMPTZ,
            CONSTRAINT ck_workspace_diagram_document_object CHECK (jsonb_typeof(document) = 'object')
        )
        """,
        "ALTER TABLE sketchizi_ai.workspace_diagrams ADD COLUMN IF NOT EXISTS files_split BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE sketchizi_ai.workspace_diagrams ADD COLUMN IF NOT EXISTS activity_history JSONB NOT NULL DEFAULT '[]'::jsonb",
        // NOT VALID: databases bootstrapped by the older script may hold orphans; new rows are still enforced.
        """
        DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_workspace_diagram_owner_project') THEN
                ALTER TABLE sketchizi_ai.workspace_diagrams
                    ADD CONSTRAINT fk_workspace_diagram_owner_project
                    FOREIGN KEY (project_id, owner_subject)
                    REFERENCES sketchizi_ai.workspace_projects(id, owner_subject) ON DELETE CASCADE NOT VALID;
            END IF;
        END $$
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_workspace_diagrams_owner_project_updated
            ON sketchizi_ai.workspace_diagrams (owner_subject, project_id, updated_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS idx_workspace_diagrams_owner_recent
            ON sketchizi_ai.workspace_diagrams (owner_subject, last_opened_at DESC NULLS LAST)
        """,
        """
        CREATE TABLE IF NOT EXISTS sketchizi_ai.workspace_diagram_files (
            diagram_id     UUID         NOT NULL REFERENCES sketchizi_ai.workspace_diagrams(id) ON DELETE CASCADE,
            file_id        VARCHAR(255) NOT NULL,
            content_sha256 VARCHAR(64)  NOT NULL,
            encoding       VARCHAR(32)  NOT NULL,
            mime_type      VARCHAR(127),
            meta           JSONB        NOT NULL DEFAULT '{}'::jsonb,
            data_bytes     BYTEA,
            data_text      TEXT,
            stored_bytes   INTEGER      NOT NULL DEFAULT 0,
            created_at     TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (diagram_id, file_id)
        )
        """,
        "ALTER TABLE sketchizi_ai.workspace_diagram_files ALTER COLUMN data_bytes SET STORAGE EXTERNAL",
        """
        CREATE OR REPLACE FUNCTION sketchizi_ai.workspace_diagrams_keep_created_at() RETURNS trigger AS $$
        BEGIN
            NEW.created_at := OLD.created_at;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
        """,
        "DROP TRIGGER IF EXISTS trg_workspace_diagrams_keep_created_at ON sketchizi_ai.workspace_diagrams",
        """
        CREATE TRIGGER trg_workspace_diagrams_keep_created_at
            BEFORE UPDATE ON sketchizi_ai.workspace_diagrams
            FOR EACH ROW EXECUTE FUNCTION sketchizi_ai.workspace_diagrams_keep_created_at()
        """,
        """
        CREATE TABLE IF NOT EXISTS sketchizi_ai.byodb_tasks (
            owner_subject VARCHAR(255) PRIMARY KEY,
            payload JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS sketchizi_ai.byodb_schema_version (
            version INTEGER PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    );

    @GetMapping("/health/db")
    public ResponseEntity<Map<String, Object>> dbHealth() {
        boolean customActive = ByodbRoutingDataSource.isCustomActive();
        AtomicBoolean connected = new AtomicBoolean(false);
        try {
            long started = System.nanoTime();
            Map<String, Object> probe = jdbc.execute((ConnectionCallback<Map<String, Object>>) con -> {
                connected.set(true);
                log.info("BYODB_STAGE=JDBC_CONNECTION_SUCCESS customDb={}", customActive);
                try (Statement st = con.createStatement()) {
                    Integer okVal = null;
                    try (var rs = st.executeQuery("SELECT 1")) {
                        if (rs.next()) okVal = rs.getInt(1);
                    }
                    String verVal = "unknown";
                    try (var rs = st.executeQuery("SHOW server_version")) {
                        if (rs.next()) {
                            String v = rs.getString(1);
                            if (v != null && !v.isBlank()) verVal = v;
                        }
                    }
                    log.info("BYODB_STAGE=HEALTH_QUERY_SUCCESS customDb={} selectOneOk={}", customActive, okVal != null && okVal == 1);
                    return Map.of("ok", okVal != null && okVal == 1, "version", verVal);
                } catch (SQLException sqlEx) {
                    log.error("BYODB_STAGE=HEALTH_QUERY_FAILURE customDb={} sqlState={} exceptionType={}\n{}",
                        customActive, sqlEx.getSQLState(), sqlEx.getClass().getName(), ByodbErrors.describe(sqlEx));
                    throw sqlEx;
                }
            });
            boolean ok = probe != null && Boolean.TRUE.equals(probe.get("ok"));
            String version = probe != null && probe.get("version") != null ? String.valueOf(probe.get("version")) : "unknown";
            long latencyMs = (System.nanoTime() - started) / 1_000_000L;
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("ok", ok);
            body.put("mode", customActive ? "custom_postgres" : appMode);
            body.put("customDb", customActive);
            body.put("postgresVersion", version == null ? "unknown" : version);
            body.put("latencyMs", latencyMs);
            if (customActive) {
                Integer schema = currentSchemaVersion();
                body.put("schemaVersion", schema);
                body.put("schemaCurrent", schema != null && schema >= BYODB_SCHEMA_VERSION);
            }
            log.info("BYODB_STAGE=HEALTH_RESPONSE_SENT status=200 ok={} customDb={}", ok, customActive);
            return ResponseEntity.ok(body);
        } catch (Exception ex) {
            // A connection that was never handed to the callback is a connect/pool failure; otherwise the probe query failed.
            String stage = connected.get() ? "HEALTH_QUERY_FAILURE" : "JDBC_CONNECTION_FAILURE";
            log.error("BYODB_STAGE={} customDb={} sqlState={} exceptionType={}\n{}",
                stage, customActive, ByodbErrors.sqlStateOf(ex), ex.getClass().getName(), ByodbErrors.describe(ex));
            ByodbErrors.Info info = ByodbErrors.classify(ex);
            log.info("BYODB_STAGE=HEALTH_RESPONSE_SENT status={} ok=false code={}", info.status().value(), info.code());
            return ResponseEntity.status(info.status()).body(info.body());
        }
    }

    private Integer currentSchemaVersion() {
        try {
            String reg = jdbc.queryForObject("SELECT to_regclass('sketchizi_ai.byodb_schema_version')::text", String.class);
            if (reg == null) return null;
            return jdbc.queryForObject("SELECT MAX(version) FROM sketchizi_ai.byodb_schema_version", Integer.class);
        } catch (Exception ignored) {
            return null;
        }
    }

    @PostMapping("/byodb/bootstrap")
    public ResponseEntity<Map<String, Object>> bootstrapSchema() {
        try {
            jdbc.execute((ConnectionCallback<Void>) con -> {
                boolean previousAutoCommit = con.getAutoCommit();
                con.setAutoCommit(false);
                try (Statement st = con.createStatement()) {
                    st.execute("SELECT pg_advisory_xact_lock(7274821)");
                    for (String ddl : BOOTSTRAP_DDL) st.execute(ddl);
                    st.execute("INSERT INTO sketchizi_ai.byodb_schema_version (version) VALUES (" + BYODB_SCHEMA_VERSION + ") ON CONFLICT DO NOTHING");
                    con.commit();
                } catch (SQLException | RuntimeException e) {
                    try { con.rollback(); } catch (SQLException ignored) {}
                    throw e;
                } finally {
                    try { con.setAutoCommit(previousAutoCommit); } catch (SQLException ignored) {}
                }
                return null;
            });
            return ResponseEntity.ok(Map.of(
                "bootstrapped", true,
                "schemaVersion", BYODB_SCHEMA_VERSION,
                "mode", ByodbRoutingDataSource.isCustomActive() ? "custom_postgres" : appMode
            ));
        } catch (Exception ex) {
            ByodbErrors.Info info = ByodbErrors.classify(ex);
            Map<String, Object> body = new LinkedHashMap<>(info.body());
            body.put("bootstrapped", false);
            return ResponseEntity.status(info.status()).body(body);
        }
    }

    @GetMapping("/byodb/tasks")
    public ResponseEntity<JsonNode> getTasks(@AuthenticationPrincipal SketchiziPrincipal user) throws Exception {
        String owner = resolveOwner(user);
        var rows = jdbc.queryForList("SELECT payload::text FROM sketchizi_ai.byodb_tasks WHERE owner_subject = ?", String.class, owner);
        if (rows.isEmpty()) return ResponseEntity.ok(mapper.readTree("{\"tasks\":[],\"edges\":[]}"));
        return ResponseEntity.ok(mapper.readTree(rows.get(0)));
    }

    @PutMapping("/byodb/tasks")
    public ResponseEntity<Map<String, Object>> saveTasks(@AuthenticationPrincipal SketchiziPrincipal user, @RequestBody JsonNode payload) throws Exception {
        String owner = resolveOwner(user);
        jdbc.update("""
            INSERT INTO sketchizi_ai.byodb_tasks (owner_subject, payload, updated_at)
            VALUES (?, ?::jsonb, CURRENT_TIMESTAMP)
            ON CONFLICT (owner_subject) DO UPDATE SET payload = EXCLUDED.payload, updated_at = CURRENT_TIMESTAMP
            """, owner, mapper.writeValueAsString(payload));
        return ResponseEntity.ok(Map.of("saved", true));
    }

    private String resolveOwner(SketchiziPrincipal user) {
        if (user != null && user.getSubject() != null && !user.getSubject().isBlank()) return user.getSubject();
        return "local-dev-user";
    }

    private static String rootCauseMessage(Throwable t) {
        Throwable cur = t;
        while (cur.getCause() != null) cur = cur.getCause();
        return cur.getMessage() != null ? cur.getMessage() : cur.getClass().getSimpleName();
    }
}
