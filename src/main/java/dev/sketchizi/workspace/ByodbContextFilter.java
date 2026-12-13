package dev.sketchizi.workspace;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Binds {@code X-Sketchizi-DB-Config} to the request thread for workspace, BYODB, and DB health endpoints so the
 * hosted backend can route <em>application</em> persistence to a user's external Postgres.
 *
 * <h2>Ordering is load-bearing</h2>
 * Spring Session (JDBC) and the OAuth/session tables must stay on the primary database, but the session repository is
 * built on the same {@code dataSource} bean that {@link ByodbRoutingDataSource} wraps, so it follows the thread-local.
 * The session filter runs at {@code Integer.MIN_VALUE + 50} and the Spring Security chain (which lazily loads the
 * session) at {@code -100}. If this filter ran before them (it used to run at {@code HIGHEST_PRECEDENCE + 10}), every
 * request carrying a SESSION cookie would read and write {@code SPRING_SESSION} on the user's empty external database,
 * fail with {@code relation "spring_session" does not exist} (42P01) outside any controller, and surface as a generic
 * HTTP 500 for every provider. Keep {@link #ORDER} greater than both; {@code ByodbFilterOrderingRegressionTest} enforces it.
 */
@Component
@Order(ByodbContextFilter.ORDER)
public class ByodbContextFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(ByodbContextFilter.class);
    public static final String HEADER_NAME = "X-Sketchizi-DB-Config";
    /** After the Spring Security chain ({@code -100}) and the session filter ({@code MIN_VALUE + 50}). */
    public static final int ORDER = -90;

    static boolean isEligiblePath(String path) {
        return path != null && (path.startsWith("/api/workspace") || path.startsWith("/api/byodb") || path.equals("/api/health/db"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String dbUri = isEligiblePath(request.getRequestURI()) ? request.getHeader(HEADER_NAME) : null;
        boolean bound = dbUri != null && !dbUri.isBlank();
        if (bound) {
            ByodbRoutingDataSource.setCurrentUri(dbUri);
            log.info("BYODB_STAGE=CONTEXT_BOUND path={} (routing active for the remainder of the request only)", request.getRequestURI());
        }
        try {
            chain.doFilter(request, response);
        } finally {
            ByodbRoutingDataSource.clear();
        }
    }
}
