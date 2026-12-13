package dev.sketchizi.workspace;

import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.sql.SQLException;
import java.util.Locale;
import java.util.Map;
import javax.net.ssl.SSLException;
import org.springframework.http.HttpStatus;

/**
 * Turns driver, TLS, network, and pool failures for a user-supplied PostgreSQL target into stable,
 * actionable error codes and messages without exposing credentials or connection URIs.
 */
public final class ByodbErrors {
    private ByodbErrors() {}

    public record Info(HttpStatus status, String code, String message, String hint) {
        public Map<String, Object> body() {
            java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
            body.put("ok", false);
            body.put("error", message == null ? "" : message);
            body.put("code", code == null ? "byodb_error" : code);
            body.put("hint", hint == null ? "" : hint);
            return body;
        }
    }

    /** Thrown when a BYODB pool cannot be created or the target is rejected before or during connecting. */
    public static class ByodbConnectionException extends RuntimeException {
        private final Info info;
        public ByodbConnectionException(Info info, Throwable cause) {
            super(info.message(), cause);
            this.info = info;
        }
        public Info info() { return info; }
    }

    public static Info invalidUri(String message) {
        return new Info(HttpStatus.BAD_REQUEST, "byodb_invalid_uri", message,
            "Use postgresql://user:password@host:5432/database and percent-encode special characters in credentials.");
    }

    public static Info blockedHost(String message) {
        return new Info(HttpStatus.BAD_REQUEST, "byodb_host_blocked", message,
            "The hosted backend cannot connect to private or loopback addresses. Use a local sidecar or expose a public TLS endpoint.");
    }

    public static Info dnsFailure(String host) {
        String target = (host == null || host.isBlank()) ? "target host" : host;
        return new Info(HttpStatus.BAD_GATEWAY, "byodb_dns_failed",
            "Could not resolve DNS hostname for PostgreSQL target (" + target + ").",
            "Verify the hostname spelling and ensure public DNS resolution works from the backend runtime.");
    }

    public static Info tcpConnectionFailure(String detail) {
        return new Info(HttpStatus.BAD_GATEWAY, "byodb_tcp_failed",
            detail == null || detail.isBlank()
                ? "Could not establish a TCP connection to the PostgreSQL host/port."
                : "TCP connection to PostgreSQL failed: " + detail,
            looksUnreachable(detail)
                ? "The host is probably IPv6-only and this backend has no IPv6 egress (Supabase direct db.<ref>.supabase.co hosts are IPv6-only). "
                    + "Use an IPv4-capable endpoint instead, e.g. the Supabase Session pooler: user postgres.<project-ref>, host aws-0-<region>.pooler.supabase.com, port 5432."
                : "Verify host and port (typically 5432) are reachable and not blocked by a firewall or security group.");
    }

    private static boolean looksUnreachable(String detail) {
        return detail != null && detail.toLowerCase(Locale.ROOT).contains("unreachable");
    }

    public static Info tlsFailure(String detail) {
        return new Info(HttpStatus.BAD_GATEWAY, "byodb_tls_failed",
            detail == null || detail.isBlank()
                ? "TLS/SSL handshake with PostgreSQL failed."
                : "TLS/SSL handshake with PostgreSQL failed: " + detail,
            "Verify TLS/SSL support on the server and valid SSL parameters such as ?sslmode=require.");
    }

    public static Info authFailure() {
        return new Info(HttpStatus.BAD_GATEWAY, "byodb_auth_failed",
            "PostgreSQL rejected the username or password.",
            "Verify the username, password, and percent-encoding of special characters in the connection URI.");
    }

    public static Info jdbcConfigurationError(String detail) {
        return new Info(HttpStatus.BAD_REQUEST, "byodb_jdbc_config_error",
            detail == null || detail.isBlank()
                ? "Invalid PostgreSQL JDBC driver or connection parameter configuration."
                : "PostgreSQL JDBC configuration error: " + detail,
            "Check supported PostgreSQL URI parameters and ensure the JDBC driver accepts the configuration.");
    }

    public static Info poolFailure(String detail) {
        return new Info(HttpStatus.BAD_GATEWAY, "byodb_pool_failed",
            detail == null || detail.isBlank()
                ? "Failed to initialize or acquire a connection from the PostgreSQL pool."
                : "PostgreSQL connection pool error: " + detail,
            "Check database availability, connection limits, and timeout settings.");
    }

    public static Info internalFailure() {
        return new Info(HttpStatus.INTERNAL_SERVER_ERROR, "byodb_internal_error",
            "Unexpected internal error while verifying or routing the BYODB connection.",
            "Inspect backend application logs for the correlation ID without exposing database credentials.");
    }

    /** Finds a ByodbConnectionException anywhere in the cause chain, or null. */
    public static ByodbConnectionException find(Throwable t) {
        for (Throwable cur = t; cur != null; cur = cur.getCause()) {
            if (cur instanceof ByodbConnectionException b) return b;
            if (cur.getCause() == cur) break;
        }
        return null;
    }

    public static boolean isConnectivityFailure(Throwable t) {
        if (find(t) != null) return true;
        for (Throwable cur = t; cur != null; cur = cur.getCause()) {
            if (cur instanceof UnknownHostException || cur instanceof ConnectException
                    || cur instanceof SocketTimeoutException || cur instanceof SSLException) {
                return true;
            }
            if (cur instanceof SQLException sql) {
                String state = sql.getSQLState();
                if (state != null && (state.startsWith("08") || state.equals("28P01") || state.equals("28000")
                        || state.equals("3D000") || state.equals("57P03"))) return true;
            }
            String name = cur.getClass().getName();
            if (name.contains("PoolInitializationException") || name.contains("SQLTransientConnectionException")
                    || name.contains("CannotGetJdbcConnection") || name.contains("CannotCreateTransaction")) return true;
            if (cur.getCause() == cur) break;
        }
        return false;
    }

    public static Info classify(Throwable t) {
        ByodbConnectionException wrapped = find(t);
        if (wrapped != null) return wrapped.info();

        String state = null;
        String message = null;
        boolean poolInitSeen = false;

        for (Throwable cur = t; cur != null; cur = cur.getCause()) {
            if (cur instanceof UnknownHostException) {
                return dnsFailure(sanitizeMessage(cur.getMessage()));
            }
            if (cur instanceof SSLException) {
                return tlsFailure(sanitizeMessage(cur.getMessage()));
            }
            if (cur instanceof ConnectException || cur instanceof SocketTimeoutException) {
                return tcpConnectionFailure(sanitizeMessage(cur.getMessage()));
            }
            if (cur instanceof SQLException sql && sql.getSQLState() != null && state == null) {
                state = sql.getSQLState();
            }
            String className = cur.getClass().getName();
            if (className.contains("PoolInitializationException")) {
                poolInitSeen = true;
            }
            if (cur.getMessage() != null && !cur.getMessage().isBlank()) {
                message = sanitizeMessage(cur.getMessage());
            }
            if (cur.getCause() == cur) break;
        }

        if (state != null) {
            switch (state) {
                case "28P01", "28000" -> { return authFailure(); }
                case "3D000" -> {
                    return new Info(HttpStatus.BAD_GATEWAY, "byodb_database_missing",
                        "Target PostgreSQL database does not exist.",
                        "Verify the database name in the URI or create the target database first.");
                }
                case "57P03" -> {
                    return new Info(HttpStatus.BAD_GATEWAY, "byodb_starting_up",
                        "PostgreSQL instance is starting up or temporarily unavailable.",
                        "Wait a few seconds and retry connection verification.");
                }
                case "42501" -> {
                    return new Info(HttpStatus.BAD_GATEWAY, "byodb_permission_denied",
                        "PostgreSQL user lacks required privileges for the operation.",
                        "Grant required schema/database permissions to the configured user.");
                }
                default -> {
                    if (state.startsWith("08")) {
                        if (looksLikeTls(message)) return tlsFailure(message);
                        if (looksLikeDns(message)) return dnsFailure(message);
                        return tcpConnectionFailure(message);
                    }
                }
            }
        }

        if (message != null) {
            if (looksLikeTls(message)) return tlsFailure(message);
            if (looksLikeDns(message)) return dnsFailure(message);
            if (looksLikeJdbcConfig(message)) return jdbcConfigurationError(message);
            if (looksLikeTcp(message)) return tcpConnectionFailure(message);
        }

        if (poolInitSeen) {
            return poolFailure(message);
        }

        if (t instanceof IllegalArgumentException) {
            return jdbcConfigurationError(message);
        }

        return new Info(HttpStatus.BAD_GATEWAY, "byodb_error",
            "PostgreSQL verification failed" + (message == null ? "." : ": " + message),
            "Verify host/port reachability, TLS/SSL parameters, and percent-encoding in credentials.");
    }

    private static boolean looksLikeDns(String msg) {
        if (msg == null) return false;
        String l = msg.toLowerCase(Locale.ROOT);
        return l.contains("unknownhost") || l.contains("name or service not known") || l.contains("nodename nor servname");
    }

    private static boolean looksLikeTls(String msg) {
        if (msg == null) return false;
        String l = msg.toLowerCase(Locale.ROOT);
        return l.contains("ssl") || l.contains("tls") || l.contains("handshake") || l.contains("certificate") || l.contains("pkix");
    }

    private static boolean looksLikeJdbcConfig(String msg) {
        if (msg == null) return false;
        String l = msg.toLowerCase(Locale.ROOT);
        return l.contains("invalid jdbc url") || l.contains("unsupported sslmode") || l.contains("invalid driver")
            || l.contains("connection property") || l.contains("channel_binding");
    }

    private static boolean looksLikeTcp(String msg) {
        if (msg == null) return false;
        String l = msg.toLowerCase(Locale.ROOT);
        return l.contains("connection refused") || l.contains("timed out") || l.contains("timeout")
            || l.contains("network is unreachable") || l.contains("no route to host");
    }

    /** Strips any URI/credential fragments from messages before returning them to clients or writing them to logs. */
    static String sanitizeMessage(String raw) {
        if (raw == null) return null;
        // NB: "\\s" (regex whitespace). A bare "\s" inside a Java string literal is a space escape (Java 15+).
        String redacted = raw.replaceAll("(?i)(postgres(?:ql)?://[^\\s/@:]+):[^@/]+@", "$1:***@");
        redacted = redacted.replaceAll("(?i)((?:password|passwd|pwd)=)[^&\\s]+", "$1***");
        return redacted.length() > 300 ? redacted.substring(0, 300) : redacted;
    }

    /**
     * Credential-safe rendering of a throwable for server logs: for every exception in the cause chain, the class,
     * SQLState (if any), the sanitized message and the first stack frames. The raw Throwable is deliberately never
     * handed to the logger, because its message (and its causes' messages) may embed URIs or passwords.
     */
    static String describe(Throwable t) {
        if (t == null) return "none";
        StringBuilder sb = new StringBuilder();
        int depth = 0;
        for (Throwable cur = t; cur != null && depth < 8; cur = cur.getCause(), depth++) {
            sb.append(depth == 0 ? "" : "\n  caused by: ").append(cur.getClass().getName());
            if (cur instanceof SQLException sql) sb.append(" [sqlState=").append(sql.getSQLState()).append(']');
            String msg = sanitizeMessage(cur.getMessage());
            if (msg != null) sb.append(": ").append(msg);
            StackTraceElement[] frames = cur.getStackTrace();
            for (int i = 0; i < Math.min(frames.length, 15); i++) sb.append("\n    at ").append(frames[i]);
        }
        return sb.toString();
    }

    /** SQLState of the first SQLException in the chain, or "none". */
    static String sqlStateOf(Throwable t) {
        for (Throwable cur = t; cur != null; cur = cur.getCause()) {
            if (cur instanceof SQLException sql && sql.getSQLState() != null) return sql.getSQLState();
        }
        return "none";
    }
}
