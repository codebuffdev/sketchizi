package app.sketchizi.sidecar;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;

/**
 * Picks the JdbcTemplate for the current request: the container's own datasource (SPRING_DATASOURCE_URL), or,
 * when the browser sent X-Sketchizi-DB-Config and overrides are allowed, a cached pool for that URI.
 */
@Component
public class DbRouter {
  private final JdbcTemplate defaultJdbc;
  private final boolean allowOverride;
  private final String localOwner;
  private final Map<String, JdbcTemplate> overrides = new ConcurrentHashMap<>();

  public DbRouter(DataSource dataSource,
                  @Value("${sketchizi.allow-db-override:true}") boolean allowOverride,
                  @Value("${sketchizi.local-owner:local-dev-user}") String localOwner) {
    this.defaultJdbc = new JdbcTemplate(dataSource);
    this.allowOverride = allowOverride;
    this.localOwner = localOwner;
  }

  /** Every request runs as the default local owner; no OAuth token and no Free-tier quota in this mode. */
  public String owner() { return localOwner; }

  public JdbcTemplate current() {
    var attrs = RequestContextHolder.getRequestAttributes();
    String uri = null;
    if (attrs instanceof ServletRequestAttributes sra) uri = sra.getRequest().getHeader("X-Sketchizi-DB-Config");
    if (uri == null || uri.isBlank()) return defaultJdbc;
    if (!allowOverride) {
      throw new ResponseStatusException(HttpStatus.FORBIDDEN,
          "Database override is disabled on this sidecar (set SKETCHIZI_ALLOW_DB_OVERRIDE=true).");
    }
    return overrides.computeIfAbsent(uri.trim(), this::open);
  }

  private JdbcTemplate open(String raw) {
    try {
      String normalised = raw.replaceFirst("(?i)^postgres://", "postgresql://");
      if (!normalised.toLowerCase().startsWith("postgresql://")) throw new IllegalArgumentException("Use a postgresql:// URI.");
      URI u = URI.create(normalised);
      HikariConfig cfg = new HikariConfig();
      int port = u.getPort() > 0 ? u.getPort() : 5432;
      String query = u.getRawQuery() == null ? "" : "?" + u.getRawQuery();
      cfg.setJdbcUrl("jdbc:postgresql://" + u.getHost() + ":" + port + u.getPath() + query);
      if (u.getRawUserInfo() != null) {
        String[] up = u.getRawUserInfo().split(":", 2);
        cfg.setUsername(URLDecoder.decode(up[0], StandardCharsets.UTF_8));
        if (up.length > 1) cfg.setPassword(URLDecoder.decode(up[1], StandardCharsets.UTF_8));
      }
      cfg.setMaximumPoolSize(3);
      cfg.setInitializationFailTimeout(-1);
      cfg.setConnectionTimeout(5000);
      return new JdbcTemplate(new HikariDataSource(cfg));
    } catch (IllegalArgumentException e) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid X-Sketchizi-DB-Config: " + e.getMessage());
    }
  }

  public JdbcTemplate defaultTemplate() { return defaultJdbc; }
}
