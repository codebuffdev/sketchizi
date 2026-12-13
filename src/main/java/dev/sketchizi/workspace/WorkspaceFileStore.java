package dev.sketchizi.workspace;

import dev.sketchizi.workspace.WorkspaceFileModel.FileRow;
import dev.sketchizi.workspace.WorkspaceFileModel.StoredFile;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** JDBC access to sketchizi_ai.workspace_diagram_files. Callers own the transaction. */
@Repository
public class WorkspaceFileStore {
    private static final String TABLE = "sketchizi_ai.workspace_diagram_files";
    private final JdbcTemplate jdbc;

    public WorkspaceFileStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Brings the stored rows for a diagram in line with the incoming files, writing only differences. */
    public void sync(UUID diagramId, List<StoredFile> incoming) {
        Map<String, String> existing = hashes(diagramId);
        Set<String> incomingIds = new HashSet<>();
        for (StoredFile file : incoming) {
            incomingIds.add(file.fileId());
            String currentHash = existing.get(file.fileId());
            if (currentHash == null) {
                insert(diagramId, file);
            } else if (!currentHash.equals(file.contentSha256())) {
                deleteOne(diagramId, file.fileId());
                insert(diagramId, file);
            }
        }
        List<String> stale = new ArrayList<>();
        for (String id : existing.keySet()) {
            if (!incomingIds.contains(id)) stale.add(id);
        }
        deleteMany(diagramId, stale);
    }

    public Map<String, String> hashes(UUID diagramId) {
        return jdbc.query("SELECT file_id, content_sha256 FROM " + TABLE + " WHERE diagram_id = ?", rs -> {
            Map<String, String> result = new HashMap<>();
            while (rs.next()) result.put(rs.getString("file_id"), rs.getString("content_sha256"));
            return result;
        }, diagramId);
    }

    public List<FileRow> load(UUID diagramId) {
        return jdbc.query("SELECT file_id, meta::text AS meta, encoding, mime_type, data_bytes, data_text FROM " + TABLE
            + " WHERE diagram_id = ? ORDER BY file_id", (rs, row) -> toRow(rs), diagramId);
    }

    public Map<UUID, List<FileRow>> loadFor(Collection<UUID> diagramIds) {
        if (diagramIds.isEmpty()) return Map.of();
        String placeholders = String.join(",", Collections.nCopies(diagramIds.size(), "?"));
        Map<UUID, List<FileRow>> result = new HashMap<>();
        jdbc.query("SELECT diagram_id, file_id, meta::text AS meta, encoding, mime_type, data_bytes, data_text FROM " + TABLE
            + " WHERE diagram_id IN (" + placeholders + ") ORDER BY diagram_id, file_id", rs -> {
            UUID id = rs.getObject("diagram_id", UUID.class);
            result.computeIfAbsent(id, key -> new ArrayList<>()).add(toRow(rs));
        }, diagramIds.toArray());
        return result;
    }

    public void copy(UUID fromDiagramId, UUID toDiagramId) {
        jdbc.update("INSERT INTO " + TABLE + " (diagram_id, file_id, content_sha256, encoding, mime_type, meta, data_bytes, data_text, stored_bytes) "
            + "SELECT ?, file_id, content_sha256, encoding, mime_type, meta, data_bytes, data_text, stored_bytes FROM " + TABLE
            + " WHERE diagram_id = ?", toDiagramId, fromDiagramId);
    }

    public void deleteAll(UUID diagramId) {
        jdbc.update("DELETE FROM " + TABLE + " WHERE diagram_id = ?", diagramId);
    }

    private void deleteOne(UUID diagramId, String fileId) {
        jdbc.update("DELETE FROM " + TABLE + " WHERE diagram_id = ? AND file_id = ?", diagramId, fileId);
    }

    private void deleteMany(UUID diagramId, List<String> fileIds) {
        if (fileIds.isEmpty()) return;
        jdbc.batchUpdate("DELETE FROM " + TABLE + " WHERE diagram_id = ? AND file_id = ?", fileIds, fileIds.size(),
            (ps, fileId) -> {
                ps.setObject(1, diagramId);
                ps.setString(2, fileId);
            });
    }

    private void insert(UUID diagramId, StoredFile file) {
        jdbc.update("INSERT INTO " + TABLE + " (diagram_id, file_id, content_sha256, encoding, mime_type, meta, data_bytes, data_text, stored_bytes) "
            + "VALUES (?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)", ps -> bind(ps, diagramId, file));
    }

    private static void bind(PreparedStatement ps, UUID diagramId, StoredFile file) throws SQLException {
        ps.setObject(1, diagramId);
        ps.setString(2, file.fileId());
        ps.setString(3, file.contentSha256());
        ps.setString(4, file.encoding());
        if (file.mimeType() == null) ps.setNull(5, Types.VARCHAR); else ps.setString(5, file.mimeType());
        ps.setString(6, file.metaJson());
        if (file.dataBytes() == null) ps.setNull(7, Types.BINARY); else ps.setBytes(7, file.dataBytes());
        if (file.dataText() == null) ps.setNull(8, Types.VARCHAR); else ps.setString(8, file.dataText());
        ps.setInt(9, file.storedBytes());
    }

    private static FileRow toRow(java.sql.ResultSet rs) throws SQLException {
        return new FileRow(rs.getString("file_id"), rs.getString("meta"), rs.getString("encoding"),
            rs.getString("mime_type"), rs.getBytes("data_bytes"), rs.getString("data_text"));
    }
}
