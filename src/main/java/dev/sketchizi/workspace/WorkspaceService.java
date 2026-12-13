package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.role.AuthenticatedUser;
import dev.sketchizi.auth.role.RoleErrors;
import dev.sketchizi.auth.role.UserRole;
import dev.sketchizi.auth.role.UserRoleService;
import dev.sketchizi.workspace.WorkspaceDtos.*;
import dev.sketchizi.workspace.WorkspaceFileModel.FileRow;
import dev.sketchizi.workspace.WorkspaceFileModel.SplitResult;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Set;
import java.util.Arrays;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class WorkspaceService {
    public static final int MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
    public static final int MAX_DIAGRAMS_PER_USER = 3;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final UserRoleService roles;
    private final int proDiagramLimit;
    private final int proDocumentBytes;
    private final WorkspaceFileStore files;
    private final WorkspaceDocumentSplitter splitter;
    private final WorkspaceDocumentAssembler assembler;
    private final WorkspaceFilesSettings fileSettings;
    private final String appMode;

    public WorkspaceService(JdbcTemplate jdbc, ObjectMapper mapper,
            UserRoleService roles,
            int proDiagramLimit,
            int proDocumentBytes,
            WorkspaceFileStore files, WorkspaceDocumentSplitter splitter,
            WorkspaceDocumentAssembler assembler, WorkspaceFilesSettings fileSettings) {
        this(jdbc, mapper, roles, proDiagramLimit, proDocumentBytes, files, splitter, assembler, fileSettings, "cloud");
    }

    @Autowired
    public WorkspaceService(JdbcTemplate jdbc, ObjectMapper mapper,
            UserRoleService roles,
            @Value("${app.entitlements.pro-diagram-limit:50}") int proDiagramLimit,
            @Value("${app.entitlements.pro-document-bytes:10485760}") int proDocumentBytes,
            WorkspaceFileStore files, WorkspaceDocumentSplitter splitter,
            WorkspaceDocumentAssembler assembler, WorkspaceFilesSettings fileSettings,
            @Value("${app.mode:cloud}") String appMode) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.files = files;
        this.splitter = splitter;
        this.assembler = assembler;
        this.fileSettings = fileSettings;
        this.appMode = appMode;
        this.roles = roles;
        this.proDiagramLimit = Math.max(MAX_DIAGRAMS_PER_USER, proDiagramLimit);
        this.proDocumentBytes = Math.max(MAX_DOCUMENT_BYTES, proDocumentBytes);
    }

    public WorkspaceLimits getLimits(String subject, AuthenticatedUser identity) {
        long count = diagramCount(subject);
        UserRole role = roleOf(identity);
        Integer limit = role == UserRole.ADMIN ? null : diagramLimit(role);
        Integer maxDocumentBytes = role == UserRole.ADMIN ? null : documentLimit(role);
        return new WorkspaceLimits(count, limit, role == UserRole.ADMIN, role.wire(), maxDocumentBytes);
    }

    /** Role from the shared resolver using the authenticated identity (so email_verified is honoured). */
    private UserRole roleOf(AuthenticatedUser identity) {
        if ("local".equalsIgnoreCase(appMode) || ByodbRoutingDataSource.isCustomActive()) return UserRole.ADMIN;
        return roles.resolve(identity);
    }

    private int diagramLimit(UserRole role) { return role == UserRole.PRO ? proDiagramLimit : MAX_DIAGRAMS_PER_USER; }

    private int documentLimit(UserRole role) { return role == UserRole.PRO ? proDocumentBytes : MAX_DOCUMENT_BYTES; }

    private long diagramCount(String subject) {
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM sketchizi_ai.workspace_diagrams WHERE owner_subject = ?", Long.class, subject);
        return count == null ? 0 : count;
    }

    private void enforceDiagramQuota(String subject, AuthenticatedUser identity) {
        UserRole role = roleOf(identity);
        if (role == UserRole.ADMIN) return;
        // Serialize quota checks for this account to prevent simultaneous creates exceeding the limit.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> { if (rs.next()) rs.getObject(1); return null; }, subject);
        int limit = diagramLimit(role);
        if (diagramCount(subject) >= limit) {
            if (role == UserRole.FREE) {
                // The code stays diagram_limit_reached for existing clients; requiredRole/currentRole are additive.
                throw new WorkspaceHttpException(HttpStatus.FORBIDDEN, "diagram_limit_reached",
                    "Cloud Workspace allows up to " + limit + " diagrams on the Free plan. Delete a diagram before creating another, or upgrade to Pro.",
                    upgradeDetails(role, "diagram_limit_reached"));
            }
            throw new WorkspaceHttpException(HttpStatus.FORBIDDEN, "diagram_limit_reached",
                "Cloud Workspace allows up to " + limit + " diagrams per account. Delete a diagram before creating another, or contact an administrator.");
        }
    }

    private static Map<String, Object> upgradeDetails(UserRole current, String reason) {
        Map<String, Object> details = new java.util.LinkedHashMap<>(RoleErrors.body(UserRole.PRO, current));
        details.remove("code");
        details.remove("error");
        details.put("reason", reason);
        return details;
    }

    private final RowMapper<ProjectResponse> projectMapper = (rs, row) -> new ProjectResponse(
        rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("description"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant(), rs.getLong("diagram_count"));

    private final RowMapper<DiagramResponse> diagramMapper = (rs, row) -> new DiagramResponse(
        rs.getObject("id", UUID.class), rs.getObject("project_id", UUID.class), rs.getString("name"), rs.getString("format"),
        readJson(rs.getString("document")), rs.getLong("revision"), rs.getInt("serialized_bytes"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant(),
        rs.getTimestamp("last_opened_at") == null ? null : rs.getTimestamp("last_opened_at").toInstant());

    private record RawDiagram(DiagramResponse response, boolean filesSplit) {}

    private final RowMapper<RawDiagram> rawDiagramMapper = (rs, row) ->
        new RawDiagram(diagramMapper.mapRow(rs, row), rs.getBoolean("files_split"));

    private static final String DIAGRAM_COLUMNS =
        "id, project_id, name, format, document::text AS document, files_split, revision, serialized_bytes, created_at, updated_at, last_opened_at";

    /**
     * Reads diagrams and puts stored images back into split documents. Images live in a second table, so a
     * concurrent save could be observed half-way between the two reads; the revision re-check retries that.
     */
    private List<DiagramResponse> loadDiagrams(String sql, Object... args) {
        for (int attempt = 0; ; attempt++) {
            List<RawDiagram> raws = jdbc.query(sql, rawDiagramMapper, args);
            if (raws.stream().noneMatch(RawDiagram::filesSplit)) {
                List<DiagramResponse> plain = new ArrayList<>(raws.size());
                for (RawDiagram raw : raws) plain.add(raw.response());
                return plain;
            }
            List<DiagramResponse> hydrated = hydrate(raws);
            if (attempt >= 2 || revisionsUnchanged(raws)) return hydrated;
        }
    }

    private List<DiagramResponse> hydrate(List<RawDiagram> raws) {
        List<UUID> splitIds = new ArrayList<>();
        for (RawDiagram raw : raws) if (raw.filesSplit()) splitIds.add(raw.response().id());
        Map<UUID, List<FileRow>> rows = files.loadFor(splitIds);
        List<DiagramResponse> result = new ArrayList<>(raws.size());
        for (RawDiagram raw : raws) {
            DiagramResponse r = raw.response();
            if (!raw.filesSplit()) { result.add(r); continue; }
            JsonNode full = assembler.assemble(r.document(), rows.getOrDefault(r.id(), List.of()));
            result.add(new DiagramResponse(r.id(), r.projectId(), r.name(), r.format(), full, r.revision(),
                r.serializedBytes(), r.createdAt(), r.updatedAt(), r.lastOpenedAt()));
        }
        return result;
    }

    private boolean revisionsUnchanged(List<RawDiagram> raws) {
        List<RawDiagram> split = raws.stream().filter(RawDiagram::filesSplit).toList();
        String placeholders = String.join(",", java.util.Collections.nCopies(split.size(), "?"));
        Map<UUID, Long> current = new java.util.HashMap<>();
        jdbc.query("SELECT id, revision FROM sketchizi_ai.workspace_diagrams WHERE id IN (" + placeholders + ")",
            rs -> { current.put(rs.getObject("id", UUID.class), rs.getLong("revision")); },
            split.stream().map(raw -> (Object) raw.response().id()).toArray());
        for (RawDiagram raw : split) {
            Long revision = current.get(raw.response().id());
            if (revision == null || revision != raw.response().revision()) return false;
        }
        return true;
    }

    public List<ProjectResponse> listProjects(String subject) {
        return jdbc.query("""
            SELECT p.id, p.name, p.description, p.created_at, p.updated_at, COUNT(d.id) AS diagram_count
              FROM sketchizi_ai.workspace_projects p
              LEFT JOIN sketchizi_ai.workspace_diagrams d
                ON d.project_id = p.id AND d.owner_subject = p.owner_subject
             WHERE p.owner_subject = ? AND p.archived_at IS NULL
             GROUP BY p.id ORDER BY p.updated_at DESC
            """, projectMapper, subject);
    }

    public ProjectResponse createProject(String subject, ProjectRequest request) {
        String name = cleanName(request.name());
        String description = request.description() == null ? "" : request.description();
        if (description.length() > 1000) throw badRequest("invalid_description", "Project description exceeds 1000 characters.");
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO sketchizi_ai.workspace_projects (id, owner_subject, name, description) VALUES (?, ?, ?, ?)",
            id, subject, name, description);
        return getProject(subject, id);
    }

    public ProjectResponse getProject(String subject, UUID id) {
        List<ProjectResponse> rows = jdbc.query("""
            SELECT p.id, p.name, p.description, p.created_at, p.updated_at,
                   (SELECT COUNT(*) FROM sketchizi_ai.workspace_diagrams d WHERE d.project_id = p.id AND d.owner_subject = p.owner_subject) AS diagram_count
              FROM sketchizi_ai.workspace_projects p
             WHERE p.id = ? AND p.owner_subject = ? AND p.archived_at IS NULL
            """, projectMapper, id, subject);
        if (rows.isEmpty()) throw notFound();
        return rows.get(0);
    }

    public ProjectResponse renameProject(String subject, UUID id, ProjectRequest request) {
        String description = request.description() == null ? "" : request.description();
        if (description.length() > 1000) throw badRequest("invalid_description", "Project description exceeds 1000 characters.");
        int changed = jdbc.update("""
            UPDATE sketchizi_ai.workspace_projects SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND owner_subject = ? AND archived_at IS NULL
            """, cleanName(request.name()), description, id, subject);
        if (changed == 0) throw notFound();
        return getProject(subject, id);
    }

    public void deleteProject(String subject, UUID id) {
        if (jdbc.update("DELETE FROM sketchizi_ai.workspace_projects WHERE id = ? AND owner_subject = ?", id, subject) == 0) throw notFound();
    }

    public List<DiagramResponse> listDiagrams(String subject, UUID projectId) {
        requireProject(subject, projectId);
        return loadDiagrams("SELECT " + DIAGRAM_COLUMNS
            + " FROM sketchizi_ai.workspace_diagrams WHERE project_id = ? AND owner_subject = ? ORDER BY updated_at DESC", projectId, subject);
    }

    @Transactional
    public DiagramResponse createDiagram(String subject, AuthenticatedUser identity, DiagramRequest request) {
        if (request.projectId() == null) throw badRequest("invalid_project", "A project is required.");
        String name = cleanName(request.name());
        validateFormat(request.format());
        JsonNode document = validateDocument(request.document(), identity);
        requireProject(subject, request.projectId());
        enforceDiagramQuota(subject, identity);
        int bytes = serializedBytes(document);
        UUID id = UUID.randomUUID();
        SplitResult split = fileSettings.splitWrites() ? splitter.split(document, fileSettings.decodedStorage()) : null;
        boolean splitApplied = split != null && split.applied();
        jdbc.update("""
            INSERT INTO sketchizi_ai.workspace_diagrams
                (id, project_id, owner_subject, name, format, document, files_split, revision, serialized_bytes, last_opened_at)
            VALUES (?, ?, ?, ?, ?, ?::jsonb, ?, 1, ?, CURRENT_TIMESTAMP)
            """, id, request.projectId(), subject, name, request.format(),
            writeJson(splitApplied ? split.document() : document), splitApplied, bytes);
        if (splitApplied) files.sync(id, split.files());
        touchProject(request.projectId(), subject);
        return getDiagram(subject, id, false);
    }

    @Transactional
    public DiagramResponse getDiagram(String subject, UUID id, boolean markOpened) {
        if (markOpened) jdbc.update("UPDATE sketchizi_ai.workspace_diagrams SET last_opened_at = CURRENT_TIMESTAMP WHERE id = ? AND owner_subject = ?", id, subject);
        List<DiagramResponse> rows = loadDiagrams("SELECT " + DIAGRAM_COLUMNS
            + " FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?", id, subject);
        if (rows.isEmpty()) throw notFound();
        return rows.get(0);
    }

    @Transactional
    public SaveResponse saveDiagram(String subject, AuthenticatedUser identity, UUID id, long expectedRevision, JsonNode document) {
        JsonNode safeDocument = validateDocument(document, identity);
        int bytes = serializedBytes(safeDocument);
        SplitResult split = fileSettings.splitWrites() ? splitter.split(safeDocument, fileSettings.decodedStorage()) : null;
        boolean splitApplied = split != null && split.applied();
        // The revision-checked UPDATE runs first: it takes the row lock and fails fast on a stale revision,
        // before any image rows are touched.
        int changed = jdbc.update("""
            UPDATE sketchizi_ai.workspace_diagrams
               SET document = ?::jsonb, serialized_bytes = ?, files_split = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND owner_subject = ? AND revision = ?
            """, writeJson(splitApplied ? split.document() : safeDocument), bytes, splitApplied, id, subject, expectedRevision);
        if (changed == 0) {
            if (!existsDiagram(subject, id)) throw notFound();
            throw new WorkspaceConflictException("revision_conflict", "This diagram changed elsewhere. Reload the latest version before saving.");
        }
        if (splitApplied) files.sync(id, split.files());
        else files.deleteAll(id);
        UUID projectId = jdbc.queryForObject("SELECT project_id FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?", UUID.class, id, subject);
        touchProject(projectId, subject);
        return jdbc.queryForObject("""
            SELECT id, revision, serialized_bytes, updated_at FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?
            """, (rs, row) -> new SaveResponse(rs.getObject("id", UUID.class), rs.getLong("revision"), rs.getInt("serialized_bytes"), rs.getTimestamp("updated_at").toInstant()), id, subject);
    }

    @Transactional
    public DiagramResponse updateMetadata(String subject, UUID id, DiagramMetadataRequest request) {
        UUID projectId = request.projectId();
        UUID oldProjectId = findDiagramProject(subject, id);
        boolean hasName = request.name() != null;
        String name = hasName ? cleanName(request.name()) : null;
        if (projectId != null) requireProject(subject, projectId);
        if (!hasName && projectId == null && request.lastOpenedAt() == null) {
            throw badRequest("invalid_metadata", "Nothing to update: provide a name, project or lastOpenedAt.");
        }
        // Rename / move bump updated_at; a pure "last opened" touch must not reorder the list or change the revision.
        if (hasName || projectId != null) {
            int changed = jdbc.update("""
                UPDATE sketchizi_ai.workspace_diagrams d
                   SET name = COALESCE(?, d.name), project_id = COALESCE(?, d.project_id), updated_at = CURRENT_TIMESTAMP
                 WHERE d.id = ? AND d.owner_subject = ?
                   AND (?::uuid IS NULL OR EXISTS (SELECT 1 FROM sketchizi_ai.workspace_projects p WHERE p.id = ?::uuid AND p.owner_subject = ? AND p.archived_at IS NULL))
                """, name, projectId, id, subject, projectId, projectId, subject);
            if (changed == 0) throw notFound();
            touchProject(projectId, subject);
            touchProject(oldProjectId, subject);
        }
        if (request.lastOpenedAt() != null) {
            int changed = jdbc.update("UPDATE sketchizi_ai.workspace_diagrams SET last_opened_at = ? WHERE id = ? AND owner_subject = ?",
                java.sql.Timestamp.from(request.lastOpenedAt()), id, subject);
            if (changed == 0) throw notFound();
        }
        return getDiagram(subject, id, false);
    }

    @Transactional
    public DiagramResponse duplicateDiagram(String subject, AuthenticatedUser identity, UUID id) {
        DiagramHead source = findDiagramHead(subject, id);
        enforceDiagramQuota(subject, identity);
        UUID copyId = UUID.randomUUID();
        String copyName = source.name().length() > 114 ? source.name().substring(0, 114) + " copy" : source.name() + " copy";
        jdbc.update("""
            INSERT INTO sketchizi_ai.workspace_diagrams (id, project_id, owner_subject, name, format, document, files_split, revision, serialized_bytes, last_opened_at)
            SELECT ?, project_id, owner_subject, ?, format, document, files_split, 1, serialized_bytes, CURRENT_TIMESTAMP
              FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?
            """, copyId, copyName, id, subject);
        files.copy(id, copyId);
        touchProject(source.projectId(), subject);
        return getDiagram(subject, copyId, false);
    }

    public void deleteDiagram(String subject, UUID id) {
        DiagramHead row = findDiagramHead(subject, id);
        if (jdbc.update("DELETE FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?", id, subject) == 0) throw notFound();
        touchProject(row.projectId(), subject);
    }

    private void requireProject(String subject, UUID id) {
        Integer found = jdbc.query("SELECT 1 FROM sketchizi_ai.workspace_projects WHERE id = ? AND owner_subject = ? AND archived_at IS NULL",
            rs -> rs.next() ? 1 : null, id, subject);
        if (found == null) throw notFound();
    }

    private boolean existsDiagram(String subject, UUID id) {
        Integer found = jdbc.query("SELECT 1 FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?", rs -> rs.next() ? 1 : null, id, subject);
        return found != null;
    }

    private record DiagramHead(String name, UUID projectId) {}

    /** Name and project only: avoids loading stored images when the document is not needed. */
    private DiagramHead findDiagramHead(String subject, UUID id) {
        List<DiagramHead> heads = jdbc.query("SELECT name, project_id FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?",
            (rs, row) -> new DiagramHead(rs.getString("name"), rs.getObject("project_id", UUID.class)), id, subject);
        if (heads.isEmpty()) throw notFound();
        return heads.get(0);
    }

    private UUID findDiagramProject(String subject, UUID diagramId) {
        List<UUID> ids = jdbc.query("SELECT project_id FROM sketchizi_ai.workspace_diagrams WHERE id = ? AND owner_subject = ?",
            (rs, row) -> rs.getObject("project_id", UUID.class), diagramId, subject);
        if (ids.isEmpty()) throw notFound();
        return ids.get(0);
    }

    private void touchProject(UUID projectId, String subject) {
        if (projectId != null) jdbc.update("UPDATE sketchizi_ai.workspace_projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND owner_subject = ?", projectId, subject);
    }

    private String cleanName(String value) {
        if (value == null) throw badRequest("invalid_name", "A name is required.");
        String name = value.trim();
        if (name.isEmpty() || name.length() > 120) throw badRequest("invalid_name", "Name must contain 1 to 120 characters.");
        return name;
    }

    private void validateFormat(String format) {
        if (!"sketchizi".equals(format) && !"excalidraw".equals(format))
            throw new WorkspaceHttpException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported_format", "Format must be sketchizi or excalidraw.");
    }

    private JsonNode validateDocument(JsonNode document, AuthenticatedUser identity) {
        if (document == null || !document.isObject()) throw badRequest("invalid_document", "The diagram document must be a JSON object.");
        int bytes = serializedBytes(document);
        if (bytes < 1) throw badRequest("invalid_document", "The diagram document must not be empty.");
        UserRole role = roleOf(identity);
        if (role != UserRole.ADMIN && bytes > documentLimit(role)) {
            // Status and code are unchanged for existing clients; the extra fields tell the UI whether Pro would help.
            if (role == UserRole.FREE) {
                throw new WorkspaceHttpException(HttpStatus.PAYLOAD_TOO_LARGE, "document_too_large",
                    "The serialized diagram must not exceed 2 MiB for standard accounts. Upgrade to Pro for larger diagrams.",
                    upgradeDetails(role, "document_too_large"));
            }
            throw new WorkspaceHttpException(HttpStatus.PAYLOAD_TOO_LARGE, "document_too_large",
                "The serialized diagram must not exceed " + (documentLimit(role) / (1024 * 1024)) + " MiB for Pro accounts.");
        }
        return document;
    }

    private int serializedBytes(JsonNode document) { return writeJson(document).getBytes(StandardCharsets.UTF_8).length; }

    private String writeJson(JsonNode document) {
        try { return mapper.writeValueAsString(document); }
        catch (Exception e) { throw new IllegalArgumentException("Unable to serialize diagram document.", e); }
    }
    private JsonNode readJson(String document) {
        try { return mapper.readTree(document); }
        catch (Exception e) { throw new IllegalStateException("Stored diagram document is invalid JSON.", e); }
    }

    private WorkspaceHttpException badRequest(String code, String message) { return new WorkspaceHttpException(HttpStatus.BAD_REQUEST, code, message); }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "Workspace resource not found."); }

    /** maxDocumentBytes is the whole-document cap for this account; null means unlimited (admin). */
    public record WorkspaceLimits(long diagramCount, Integer diagramLimit, boolean admin, String role, Integer maxDocumentBytes) {}

    public static class WorkspaceHttpException extends RuntimeException {
        private final HttpStatus status;
        private final String code;
        private final Map<String, Object> details;
        public WorkspaceHttpException(HttpStatus status, String code, String message) { this(status, code, message, Map.of()); }
        public WorkspaceHttpException(HttpStatus status, String code, String message, Map<String, Object> details) {
            super(message); this.status = status; this.code = code; this.details = details == null ? Map.of() : Map.copyOf(details);
        }
        public Map<String, Object> details() { return details; }
        public HttpStatus status() { return status; }
        public String code() { return code; }
    }
    public static class WorkspaceConflictException extends RuntimeException {
        private final String code;
        public WorkspaceConflictException(String code, String message) { super(message); this.code = code; }
        public String code() { return code; }
    }
}
