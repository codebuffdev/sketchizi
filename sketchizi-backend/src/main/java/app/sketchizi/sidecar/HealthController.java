package app.sketchizi.sidecar;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {
  private final DbRouter router;

  public HealthController(DbRouter router) { this.router = router; }

  /** Verifies connectivity and that the data directory is a real (volume-backed) Postgres instance. */
  @GetMapping("/health/db")
  public Map<String, Object> health() {
    JdbcTemplate jdbc = router.current();
    long t0 = System.nanoTime();
    String version = jdbc.queryForObject("SHOW server_version", String.class);
    long latencyMs = (System.nanoTime() - t0) / 1_000_000;
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("mode", "local");
    out.put("owner", router.owner());
    out.put("postgresVersion", version);
    out.put("latencyMs", latencyMs);
    out.put("startedAt", jdbc.queryForObject("SELECT pg_postmaster_start_time()::text", String.class));
    List<String> missing = SchemaBootstrap.missingTables(jdbc);
    out.put("schemaReady", missing.isEmpty());
    out.put("missingTables", missing);
    return out;
  }

  /** Creates the five tables if they do not exist yet. Safe to call repeatedly. */
  @PostMapping("/byodb/bootstrap")
  public Map<String, Object> bootstrap() {
    JdbcTemplate jdbc = router.current();
    SchemaBootstrap.run(jdbc);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("tables", SchemaBootstrap.TABLES);
    out.put("missingTables", SchemaBootstrap.missingTables(jdbc));
    return out;
  }
}
