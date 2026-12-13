package dev.sketchizi.workspace;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.sketchizi.workspace.ByodbErrors.ByodbConnectionException;
import java.net.InetAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.datasource.lookup.AbstractRoutingDataSource;

/**
 * Dynamic DataSource router for BYODB (Bring Your Own Database).
 * Routes JDBC calls to a dynamically pooled HikariDataSource when the current request
 * supplies an {@code X-Sketchizi-DB-Config} PostgreSQL URI; otherwise falls back to the
 * primary default DataSource (Neon / local configured DB).
 *
 * Pools are created per key outside any global lock (one dead tunnel must not stall other users), failures are
 * remembered briefly so retries fail fast, idle pools are closed, and private/loopback targets are refused unless
 * the backend runs in local mode (or BYODB_ALLOW_PRIVATE_HOSTS=true).
 */
public class ByodbRoutingDataSource extends AbstractRoutingDataSource {
    private static final Logger log = LoggerFactory.getLogger(ByodbRoutingDataSource.class);
    private static final ThreadLocal<String> CURRENT_URI = new ThreadLocal<>();
    private static final int MAX_CACHED_POOLS = 16;
    private static final long IDLE_POOL_MILLIS = 30 * 60_000L;
    private static final long FAILURE_CACHE_MILLIS = 10_000L;
    /** Only these query parameters are forwarded to the JDBC driver; everything else is dropped. */
    private static final Set<String> ALLOWED_QUERY_KEYS = Set.of("sslmode", "channel_binding", "channelBinding", "connectTimeout", "socketTimeout", "tcpKeepAlive", "ApplicationName");

    private static final boolean ALLOW_PRIVATE_HOSTS =
        "local".equalsIgnoreCase(System.getenv("SKETCHIZI_MODE")) || "true".equalsIgnoreCase(System.getenv("BYODB_ALLOW_PRIVATE_HOSTS"));

    /** DNS lookup used by the private-host guard; replaceable in tests so they never touch the network. */
    static volatile ThrowingResolver resolver = InetAddress::getAllByName;
    /** Pool construction; replaceable in tests so they never open a real database connection. */
    private volatile Function<String, HikariDataSource> poolFactory = ByodbRoutingDataSource::createPool;

    @FunctionalInterface
    interface ThrowingResolver { InetAddress[] resolve(String host) throws UnknownHostException; }

    void setPoolFactory(Function<String, HikariDataSource> factory) { this.poolFactory = factory; }

    private record Cached(HikariDataSource pool, long[] lastUsed) {}
    private record Failure(ByodbConnectionException error, long at) {}

    private final Map<String, Cached> poolCache = Collections.synchronizedMap(
        new LinkedHashMap<>(MAX_CACHED_POOLS, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
                if (size() > MAX_CACHED_POOLS) {
                    try { eldest.getValue().pool().close(); } catch (Exception ignored) {}
                    return true;
                }
                return false;
            }
        }
    );
    private final ConcurrentHashMap<String, Object> creationLocks = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Failure> recentFailures = new ConcurrentHashMap<>();

    public ByodbRoutingDataSource(DataSource defaultDataSource) {
        setDefaultTargetDataSource(defaultDataSource);
        setTargetDataSources(Map.of());
        afterPropertiesSet();
    }

    public static void setCurrentUri(String uri) {
        if (uri == null || uri.isBlank()) CURRENT_URI.remove();
        else CURRENT_URI.set(uri.trim());
    }

    public static String getCurrentUri() {
        return CURRENT_URI.get();
    }

    public static boolean isCustomActive() {
        String uri = CURRENT_URI.get();
        return uri != null && !uri.isBlank();
    }

    public static void clear() {
        CURRENT_URI.remove();
    }

    @Override
    protected Object determineCurrentLookupKey() {
        return CURRENT_URI.get();
    }

    @Override
    protected DataSource determineTargetDataSource() {
        String uri = CURRENT_URI.get();
        if (uri == null || uri.isBlank()) {
            return super.determineTargetDataSource();
        }
        log.info("BYODB_STAGE=CUSTOM_DATASOURCE_SELECTED");
        long now = System.currentTimeMillis();
        sweepIdlePools(now);
        String key = poolKey(uri);
        Cached hit = poolCache.get(key);
        if (hit != null) { hit.lastUsed()[0] = now; return hit.pool(); }

        Failure failure = recentFailures.get(key);
        if (failure != null && now - failure.at() < FAILURE_CACHE_MILLIS) throw failure.error();

        Object lock = creationLocks.computeIfAbsent(key, k -> new Object());
        synchronized (lock) {
            hit = poolCache.get(key);
            if (hit != null) { hit.lastUsed()[0] = now; return hit.pool(); }
            try {
                HikariDataSource pool = poolFactory.apply(uri);
                poolCache.put(key, new Cached(pool, new long[] { now }));
                recentFailures.remove(key);
                return pool;
            } catch (ByodbConnectionException e) {
                recentFailures.put(key, new Failure(e, now));
                throw e;
            } catch (RuntimeException e) {
                ByodbConnectionException wrapped = new ByodbConnectionException(ByodbErrors.classify(e), e);
                recentFailures.put(key, new Failure(wrapped, now));
                throw wrapped;
            }
        }
    }

    private void sweepIdlePools(long now) {
        List<String> stale = new ArrayList<>();
        synchronized (poolCache) {
            for (Map.Entry<String, Cached> e : poolCache.entrySet()) {
                if (now - e.getValue().lastUsed()[0] > IDLE_POOL_MILLIS) stale.add(e.getKey());
            }
            for (String key : stale) {
                Cached c = poolCache.remove(key);
                if (c != null) { try { c.pool().close(); } catch (Exception ignored) {} }
            }
        }
    }

    /** Stable key that never embeds the password in plain text. */
    static String poolKey(String rawUri) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(rawUri.trim().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            return Integer.toHexString(rawUri.hashCode());
        }
    }

    public static HikariDataSource createPool(String rawUri) {
        ParsedPostgresUri parsed = parsePostgresUri(rawUri);
        HikariConfig cfg = new HikariConfig();
        cfg.setJdbcUrl(parsed.jdbcUrl());
        if (parsed.username() != null) cfg.setUsername(parsed.username());
        if (parsed.password() != null) cfg.setPassword(parsed.password());
        cfg.setDriverClassName("org.postgresql.Driver");
        cfg.setMaximumPoolSize(3);
        cfg.setMinimumIdle(0);
        cfg.setConnectionTimeout(8_000);
        cfg.setValidationTimeout(5_000);
        cfg.setInitializationFailTimeout(8_000);
        cfg.setKeepaliveTime(30_000);      // keeps tunnels (Pinggy/ngrok) from idling connections out
        cfg.setIdleTimeout(120_000);
        cfg.setMaxLifetime(600_000);
        cfg.setPoolName("byodb-" + poolKey(rawUri).substring(0, 8));
        HikariDataSource ds = null;
        try {
            ds = new HikariDataSource(cfg);
            log.info("BYODB_STAGE=HIKARI_POOL_CREATED poolName={}", cfg.getPoolName());
            return ds;
        } catch (RuntimeException e) {
            if (ds != null) {
                try { ds.close(); } catch (Exception ignored) {}
            }
            ByodbErrors.Info errInfo = ByodbErrors.classify(e);
            log.error("BYODB_STAGE=HIKARI_POOL_FAILURE code={} sqlState={} exceptionType={}\n{}",
                errInfo.code(), ByodbErrors.sqlStateOf(e), e.getClass().getName(), ByodbErrors.describe(e));
            throw new ByodbConnectionException(errInfo, e);
        }
    }

    public record ParsedPostgresUri(String jdbcUrl, String username, String password) {}

    public static ParsedPostgresUri parsePostgresUri(String raw) {
        try {
            String trimmed = raw == null ? "" : raw.trim();
            if (trimmed.isEmpty()) {
                throw new ByodbConnectionException(ByodbErrors.invalidUri("PostgreSQL URI must not be empty."), null);
            }
            if (trimmed.regionMatches(true, 0, "jdbc:", 0, 5)) {
                // Raw JDBC URLs would let callers inject arbitrary driver properties; only postgresql:// is accepted.
                throw new ByodbConnectionException(ByodbErrors.invalidUri("Use a postgresql:// URI, not a jdbc: URL."), null);
            }
            String normalized = trimmed.startsWith("postgres://")
                ? "postgresql://" + trimmed.substring("postgres://".length())
                : trimmed;
            if (!normalized.startsWith("postgresql://")) {
                throw new ByodbConnectionException(ByodbErrors.invalidUri("Invalid PostgreSQL URI. Expected postgresql://user:pass@host:port/db"), null);
            }
            URI uri;
            try {
                uri = URI.create(normalized);
            } catch (IllegalArgumentException e) {
                throw new ByodbConnectionException(ByodbErrors.invalidUri(
                    "The URI contains characters that must be percent-encoded (often '@', '#', '/' or '?' in the password)."), e);
            }
            String host = uri.getHost();
            if (host == null || host.isBlank()) {
                throw new ByodbConnectionException(ByodbErrors.invalidUri("PostgreSQL URI must specify a valid host."), null);
            }
            assertHostAllowed(host);
            int port = uri.getPort() > 0 ? uri.getPort() : 5432;
            String path = uri.getPath();
            String db = (path == null || path.isBlank() || "/".equals(path)) ? "postgres" : path.substring(1);
            if (db.contains("/") || db.contains("?") || db.contains(";")) {
                throw new ByodbConnectionException(ByodbErrors.invalidUri("Invalid database name in the PostgreSQL URI."), null);
            }
            String jdbcUrl = "jdbc:postgresql://" + (host.contains(":") && !host.startsWith("[") ? "[" + host + "]" : host) + ":" + port + "/" + db + "?" + safeQuery(uri.getRawQuery());

            String username = null;
            String password = null;
            String userInfo = uri.getRawUserInfo();
            if (userInfo != null && !userInfo.isBlank()) {
                int colon = userInfo.indexOf(':');
                if (colon >= 0) {
                    username = percentDecode(userInfo.substring(0, colon));
                    password = percentDecode(userInfo.substring(colon + 1));
                } else {
                    username = percentDecode(userInfo);
                }
            }
            log.info("BYODB_STAGE=URI_PARSE_SUCCESS host={} port={} db={}", host, port, db);
            return new ParsedPostgresUri(jdbcUrl, username, password);
        } catch (ByodbConnectionException e) {
            log.warn("BYODB_STAGE=URI_PARSE_FAILURE code={} message={}", e.info().code(), ByodbErrors.sanitizeMessage(e.getMessage()));
            throw e;
        } catch (RuntimeException e) {
            ByodbErrors.Info info = ByodbErrors.classify(e);
            log.error("BYODB_STAGE=URI_PARSE_FAILURE code={} exceptionType={}\n{}",
                info.code(), e.getClass().getName(), ByodbErrors.describe(e));
            throw new ByodbConnectionException(info, e);
        }
    }

    /** '+' is a literal plus in a URI userinfo (URLDecoder would turn it into a space and break passwords). */
    private static String percentDecode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    private static String safeQuery(String rawQuery) {
        Map<String, String> params = new LinkedHashMap<>();
        if (rawQuery != null && !rawQuery.isBlank()) {
            for (String pair : rawQuery.split("&")) {
                int eq = pair.indexOf('=');
                if (eq <= 0) continue;
                String rawKey = pair.substring(0, eq);
                if (!ALLOWED_QUERY_KEYS.contains(rawKey)) continue;
                String normalizedKey = "channel_binding".equals(rawKey) ? "channelBinding" : rawKey;
                params.put(normalizedKey, pair.substring(eq + 1));
            }
        }
        params.putIfAbsent("connectTimeout", "5");
        params.putIfAbsent("socketTimeout", "30");
        params.putIfAbsent("tcpKeepAlive", "true");
        StringBuilder sb = new StringBuilder();
        params.forEach((k, v) -> { if (sb.length() > 0) sb.append('&'); sb.append(k).append('=').append(v); });
        return sb.toString();
    }

    private static void assertHostAllowed(String host) {
        if (ALLOW_PRIVATE_HOSTS) return;
        InetAddress[] addresses;
        try {
            addresses = resolver.resolve(host);
        } catch (UnknownHostException e) {
            throw new ByodbConnectionException(new ByodbErrors.Info(HttpStatus.BAD_GATEWAY, "byodb_unreachable",
                "The host name in the URI could not be resolved.",
                "Tunnel hostnames change when the tunnel restarts; copy the current address."), e);
        }
        for (InetAddress a : addresses) {
            byte[] b = a.getAddress();
            boolean uniqueLocalV6 = b.length == 16 && (b[0] & 0xFE) == 0xFC;
            if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress() || uniqueLocalV6) {
                throw new ByodbConnectionException(ByodbErrors.blockedHost("The hosted backend cannot connect to private or loopback address " + host + "."), null);
            }
        }
    }
}
