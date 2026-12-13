package app.sketchizi.sidecar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Task store: { tasks: [...], edges: [...] }. Each task/edge is kept as JSON so the frontend model can evolve. */
@RestController
@RequestMapping({"/api/byodb/tasks", "/api/tasks"})
public class TaskController {
  private final DbRouter router;
  private final ObjectMapper mapper;

  public TaskController(DbRouter router, ObjectMapper mapper) {
    this.router = router;
    this.mapper = mapper;
  }

  @GetMapping
  public JsonNode list() throws Exception {
    JdbcTemplate jdbc = router.current();
    SchemaBootstrap.run(jdbc);
    ObjectNode out = mapper.createObjectNode();
    out.set("tasks", read(jdbc, "tasks"));
    out.set("edges", read(jdbc, "task_edges"));
    return out;
  }

  @PutMapping
  public JsonNode save(@RequestBody JsonNode payload) throws Exception {
    JdbcTemplate jdbc = router.current();
    SchemaBootstrap.run(jdbc);
    String owner = router.owner();
    var tx = new TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
    tx.executeWithoutResult(status -> {
      try {
        replace(jdbc, "tasks", owner, payload.path("tasks"), "task");
        replace(jdbc, "task_edges", owner, payload.path("edges"), "edge");
      } catch (Exception e) {
        throw new IllegalStateException(e);
      }
    });
    return list();
  }

  private ArrayNode read(JdbcTemplate jdbc, String table) throws Exception {
    ArrayNode arr = mapper.createArrayNode();
    List<String> rows = jdbc.queryForList(
        "SELECT data::text FROM " + table + " WHERE owner_id = ? ORDER BY position", String.class, router.owner());
    for (String row : rows) arr.add(mapper.readTree(row));
    return arr;
  }

  private void replace(JdbcTemplate jdbc, String table, String owner, JsonNode items, String prefix) throws Exception {
    jdbc.update("DELETE FROM " + table + " WHERE owner_id = ?", owner);
    if (!items.isArray()) return;
    int i = 0;
    for (JsonNode item : items) {
      String id = item.hasNonNull("id") ? item.get("id").asText() : prefix + "-" + i;
      jdbc.update("INSERT INTO " + table + " (owner_id, id, position, data) VALUES (?, ?, ?, ?::jsonb) "
              + "ON CONFLICT (owner_id, id) DO UPDATE SET position = EXCLUDED.position, data = EXCLUDED.data",
          owner, id, i, mapper.writeValueAsString(item));
      i++;
    }
  }
}
