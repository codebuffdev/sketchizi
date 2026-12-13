package app.sketchizi.sidecar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Projects == workspaces, diagrams == workspace_tabs. Same JSON contract as the hosted /api/workspace API so the
 * existing frontend client works unchanged; /api/workspaces/** is accepted as an alias.
 * No auth and no quotas: everything belongs to the default local owner.
 */
@RestController
@RequestMapping({"/api/workspace", "/api/workspaces"})
public class WorkspaceController {
  private final DbRouter router;
  private final ObjectMapper mapper;

  public WorkspaceController(DbRouter router, ObjectMapper mapper) {
    this.router = router;
    this.mapper = mapper;
  }

  private JdbcTemplate db() {
    JdbcTemplate jdbc = router.current();
    SchemaBootstrap.run(jdbc);
    return jdbc;
  }

  @GetMapping("/limits")
  public JsonNode limits() {
    ObjectNode o = mapper.createObjectNode();
    o.put("mode", "local");
    o.put("unlimited", true);
    o.put("tier", "local");
    return o;
  }

  // ---- projects -----------------------------------------------------------------------------------------

  @GetMapping("/projects")
  public List<JsonNode> listProjects() {
    return db().query("SELECT id, name, description, created_at::text, updated_at::text FROM workspaces "
        + "WHERE owner_id = ? ORDER BY updated_at DESC", (rs, n) -> project(rs.getString(1), rs.getString(2),
        rs.getString(3), rs.getString(4), rs.getString(5)), router.owner());
  }

  @PostMapping("/projects")
  public ResponseEntity<JsonNode> createProject(@RequestBody JsonNode body) {
    UUID id = UUID.randomUUID();
    String name = text(body, "name", "Untitled workspace");
    db().update("INSERT INTO workspaces (id, owner_id, name, description) VALUES (?, ?, ?, ?)",
        id, router.owner(), name, text(body, "description", ""));
    return ResponseEntity.status(HttpStatus.CREATED).body(getProject(id.toString()));
  }

  @GetMapping("/projects/{id}")
  public JsonNode getProject(@PathVariable String id) {
    List<JsonNode> rows = db().query("SELECT id, name, description, created_at::text, updated_at::text FROM workspaces "
        + "WHERE id = ?::uuid AND owner_id = ?", (rs, n) -> project(rs.getString(1), rs.getString(2),
        rs.getString(3), rs.getString(4), rs.getString(5)), id, router.owner());
    if (rows.isEmpty()) throw notFound("Workspace not found.");
    return rows.get(0);
  }

  @PatchMapping("/projects/{id}")
  public JsonNode updateProject(@PathVariable String id, @RequestBody JsonNode body) {
    getProject(id);
    if (body.hasNonNull("name")) db().update("UPDATE workspaces SET name = ?, updated_at = now() WHERE id = ?::uuid", body.get("name").asText(), id);
    if (body.hasNonNull("description")) db().update("UPDATE workspaces SET description = ?, updated_at = now() WHERE id = ?::uuid", body.get("description").asText(), id);
    return getProject(id);
  }

  @DeleteMapping("/projects/{id}")
  public ResponseEntity<Void> deleteProject(@PathVariable String id) {
    db().update("DELETE FROM workspaces WHERE id = ?::uuid AND owner_id = ?", id, router.owner());
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/projects/{id}/diagrams")
  public List<JsonNode> listDiagrams(@PathVariable String id) {
    return db().query(DIAGRAM_COLUMNS + " WHERE workspace_id = ?::uuid AND owner_id = ? ORDER BY created_at",
        (rs, n) -> diagram(rs, false), id, router.owner());
  }

  // ---- diagrams (tabs) ----------------------------------------------------------------------------------

  private static final String DIAGRAM_COLUMNS =
      "SELECT id, workspace_id, name, format, document::text, meta::text, revision, created_at::text, updated_at::text FROM workspace_tabs";

  @PostMapping("/diagrams")
  public ResponseEntity<JsonNode> createDiagram(@RequestBody JsonNode body) throws Exception {
    JdbcTemplate jdbc = db();
    String projectId = text(body, "projectId", null);
    if (projectId == null) {
      List<String> existing = jdbc.queryForList("SELECT id::text FROM workspaces WHERE owner_id = ? ORDER BY created_at LIMIT 1", String.class, router.owner());
      if (existing.isEmpty()) {
        UUID pid = UUID.randomUUID();
        jdbc.update("INSERT INTO workspaces (id, owner_id, name) VALUES (?, ?, 'My workspace')", pid, router.owner());
        projectId = pid.toString();
      } else projectId = existing.get(0);
    } else getProject(projectId);
    // Idempotent create: a client that queued this request while offline may replay it after a timeout that the
    // server had already applied. The client id (also sent as Idempotency-Key) maps the replay to the first result.
    String clientId = text(body, "clientId", null);
    if (clientId != null) {
      List<String> already = jdbc.queryForList(
          "SELECT id::text FROM workspace_tabs WHERE owner_id = ? AND meta->>'clientId' = ? LIMIT 1", String.class, router.owner(), clientId);
      if (!already.isEmpty()) return ResponseEntity.ok(getDiagram(already.get(0)));
    }
    UUID id = UUID.randomUUID();
    JsonNode doc = body.has("document") ? body.get("document") : mapper.createObjectNode();
    String meta = clientId != null ? mapper.writeValueAsString(mapper.createObjectNode().put("clientId", clientId)) : "{}";
    jdbc.update("INSERT INTO workspace_tabs (id, workspace_id, owner_id, name, format, document, meta) VALUES (?, ?::uuid, ?, ?, ?, ?::jsonb, ?::jsonb)",
        id, projectId, router.owner(), text(body, "name", "Untitled"), text(body, "format", "excalidraw"), mapper.writeValueAsString(doc), meta);
    return ResponseEntity.status(HttpStatus.CREATED).body(getDiagram(id.toString()));
  }

  @GetMapping("/diagrams/{id}")
  public JsonNode getDiagram(@PathVariable String id) {
    List<JsonNode> rows = db().query(DIAGRAM_COLUMNS + " WHERE id = ?::uuid AND owner_id = ?", (rs, n) -> diagram(rs, true), id, router.owner());
    if (rows.isEmpty()) throw notFound("Diagram not found.");
    return rows.get(0);
  }

  /** Body is the scene document itself; If-Match carries the revision the client based its edit on. */
  @PutMapping("/diagrams/{id}")
  public JsonNode saveDiagram(@PathVariable String id, @RequestHeader(value = "If-Match", required = false) String ifMatch,
                              @RequestBody JsonNode document) throws Exception {
    if (ifMatch == null || ifMatch.isBlank()) throw new ResponseStatusException(HttpStatus.PRECONDITION_REQUIRED, "If-Match revision is required.");
    int revision;
    try { revision = Integer.parseInt(ifMatch.replace("\"", "").trim()); }
    catch (NumberFormatException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "If-Match must be the numeric revision."); }
    int updated = db().update("UPDATE workspace_tabs SET document = ?::jsonb, revision = revision + 1, updated_at = now() "
        + "WHERE id = ?::uuid AND owner_id = ? AND revision = ?", mapper.writeValueAsString(document), id, router.owner(), revision);
    if (updated == 0) {
      getDiagram(id); // 404 when it does not exist at all
      throw new ResponseStatusException(HttpStatus.CONFLICT, "This diagram changed since you loaded it. Reload before saving.");
    }
    return getDiagram(id);
  }

  @PatchMapping("/diagrams/{id}")
  public JsonNode patchDiagram(@PathVariable String id, @RequestBody JsonNode body) throws Exception {
    JsonNode current = getDiagram(id);
    JdbcTemplate jdbc = db();
    if (body.hasNonNull("name")) jdbc.update("UPDATE workspace_tabs SET name = ?, updated_at = now() WHERE id = ?::uuid", body.get("name").asText(), id);
    // Anything else (chapter, ordering, ...) is metadata: merged without touching the document or its revision.
    ObjectNode meta = current.path("meta").isObject() ? ((ObjectNode) current.get("meta")).deepCopy() : mapper.createObjectNode();
    body.fields().forEachRemaining(e -> { if (!"name".equals(e.getKey())) meta.set(e.getKey(), e.getValue()); });
    jdbc.update("UPDATE workspace_tabs SET meta = ?::jsonb, updated_at = now() WHERE id = ?::uuid", mapper.writeValueAsString(meta), id);
    return getDiagram(id);
  }

  @PostMapping("/diagrams/{id}/duplicate")
  public ResponseEntity<JsonNode> duplicate(@PathVariable String id) {
    JsonNode src = getDiagram(id);
    UUID copy = UUID.randomUUID();
    db().update("INSERT INTO workspace_tabs (id, workspace_id, owner_id, name, format, document, meta) "
        + "SELECT ?, workspace_id, owner_id, name || ' (copy)', format, document, meta FROM workspace_tabs WHERE id = ?::uuid",
        copy, src.get("id").asText());
    return ResponseEntity.status(HttpStatus.CREATED).body(getDiagram(copy.toString()));
  }

  @DeleteMapping("/diagrams/{id}")
  public ResponseEntity<Void> deleteDiagram(@PathVariable String id) {
    db().update("DELETE FROM workspace_tabs WHERE id = ?::uuid AND owner_id = ?", id, router.owner());
    return ResponseEntity.noContent().build();
  }

  // ---- helpers ------------------------------------------------------------------------------------------

  private JsonNode project(String id, String name, String description, String created, String updated) {
    ObjectNode o = mapper.createObjectNode();
    o.put("id", id); o.put("name", name); o.put("description", description);
    o.put("createdAt", created); o.put("updatedAt", updated);
    return o;
  }

  private JsonNode diagram(java.sql.ResultSet rs, boolean withDocument) throws java.sql.SQLException {
    try {
      ObjectNode o = mapper.createObjectNode();
      o.put("id", rs.getString(1)); o.put("projectId", rs.getString(2)); o.put("name", rs.getString(3));
      o.put("format", rs.getString(4));
      if (withDocument) o.set("document", mapper.readTree(rs.getString(5)));
      JsonNode meta = mapper.readTree(rs.getString(6));
      o.set("meta", meta);
      meta.fields().forEachRemaining(e -> o.set(e.getKey(), e.getValue()));
      o.put("revision", rs.getInt(7));
      o.put("createdAt", rs.getString(8)); o.put("updatedAt", rs.getString(9));
      return o;
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new java.sql.SQLException(e);
    }
  }

  private static String text(JsonNode body, String field, String fallback) {
    return body != null && body.hasNonNull(field) && !body.get(field).asText().isBlank() ? body.get(field).asText() : fallback;
  }

  private static ResponseStatusException notFound(String msg) { return new ResponseStatusException(HttpStatus.NOT_FOUND, msg); }
}
