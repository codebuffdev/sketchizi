package dev.sketchizi.workspace;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Observation-only, outermost filter for BYODB-eligible requests. It never touches the routing thread-local.
 * It exists because failures raised <em>outside</em> the controller (session store, security chain, servlet
 * container) never reach {@code ByodbController}'s own stage logging and would otherwise look like a bare HTTP 500.
 * The header value is never logged, only its presence and length.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class ByodbRequestDiagnosticsFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(ByodbRequestDiagnosticsFilter.class);

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !ByodbContextFilter.isEligiblePath(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        String header = request.getHeader(ByodbContextFilter.HEADER_NAME);
        boolean headerPresent = header != null && !header.isBlank();
        log.info("BYODB_STAGE=REQUEST_RECEIVED method={} path={} sessionCookiePresent={}", request.getMethod(), path, hasSessionCookie(request));
        log.info("BYODB_STAGE=DB_CONFIG_HEADER_PRESENT path={} present={} length={}", path, headerPresent, headerPresent ? header.length() : 0);
        try {
            chain.doFilter(request, response);
            log.info("BYODB_STAGE=REQUEST_COMPLETED path={} status={}", path, response.getStatus());
        } catch (IOException | ServletException | RuntimeException | Error e) {
            log.error("BYODB_STAGE=REQUEST_FAILED_IN_FILTER_CHAIN path={} headerPresent={} sqlState={} exceptionType={}\n{}",
                path, headerPresent, ByodbErrors.sqlStateOf(e), e.getClass().getName(), ByodbErrors.describe(e));
            throw e;
        }
    }

    private static boolean hasSessionCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return false;
        for (Cookie c : cookies) if ("SESSION".equals(c.getName())) return true;
        return false;
    }
}
