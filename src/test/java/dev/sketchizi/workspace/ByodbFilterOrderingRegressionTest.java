package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.workspace.ByodbErrors.ByodbConnectionException;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.AnnotationAwareOrderComparator;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.session.web.http.SessionRepositoryFilter;

/**
 * Regression tests for the shared BYODB failure: with an external database selected, anything that is not BYODB
 * application data (Spring Session first of all) must keep using the primary database. Before the fix the binding
 * filter ran ahead of the session filter, so the session lookup was routed to the user's external database and failed
 * (SPRING_SESSION does not exist there) outside the controller, producing an HTTP 500 for every provider.
 * No network or database is needed.
 */
class ByodbFilterOrderingRegressionTest {
    /** Literal loopback: never needs DNS and is refused by the host guard outside local mode. */
    private static final String EXTERNAL_URI = "postgresql://u:SECRETPW@127.0.0.1:5432/db?sslmode=require";
    private static final boolean PRIVATE_HOSTS_ALLOWED =
        "local".equalsIgnoreCase(System.getenv("SKETCHIZI_MODE")) || "true".equalsIgnoreCase(System.getenv("BYODB_ALLOW_PRIVATE_HOSTS"));

    @AfterEach
    void cleanup() {
        ByodbRoutingDataSource.clear();
    }

    /** Stands in for SessionRepositoryFilter / the security chain's lazy session load: one JDBC call per request. */
    private static final class JdbcTouchingFilter implements Filter, Ordered {
        private final int order;
        private final DataSource dataSource;
        final AtomicReference<Throwable> failure = new AtomicReference<>();
        final AtomicBoolean touched = new AtomicBoolean(false);

        JdbcTouchingFilter(int order, DataSource dataSource) {
            this.order = order;
            this.dataSource = dataSource;
        }

        @Override public int getOrder() { return order; }

        @Override
        public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain) throws IOException, ServletException {
            try (Connection ignored = dataSource.getConnection()) {
                touched.set(true);
            } catch (SQLException | RuntimeException e) {
                failure.set(e);
            }
            chain.doFilter(req, res);
        }
    }

    private static MockHttpServletRequest externalDbRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/health/db");
        request.addHeader(ByodbContextFilter.HEADER_NAME, EXTERNAL_URI);
        return request;
    }

    @Test
    void bindingFilterRunsAfterTheSecurityChainAndTheSessionFilter() {
        assertTrue(ByodbContextFilter.ORDER > SecurityProperties.DEFAULT_FILTER_ORDER,
            "must run after the Spring Security chain, which lazily loads the session");
        assertTrue(ByodbContextFilter.ORDER > SessionRepositoryFilter.DEFAULT_ORDER,
            "must run after the session filter, which loads and commits the session");
        assertEquals(ByodbContextFilter.ORDER, ByodbContextFilter.class.getAnnotation(Order.class).value());
    }

    @Test
    void diagnosticsFilterIsOutermost() {
        int order = ByodbRequestDiagnosticsFilter.class.getAnnotation(Order.class).value();
        assertTrue(order < SessionRepositoryFilter.DEFAULT_ORDER);
        assertTrue(order < SecurityProperties.DEFAULT_FILTER_ORDER);
        assertTrue(order < ByodbContextFilter.ORDER);
    }

    @Test
    void sessionStoreStaysOnPrimaryDatabaseWhileExternalDatabaseIsSelectedForTheRequest() throws Exception {
        DataSource primary = mock(DataSource.class);
        when(primary.getConnection()).thenReturn(mock(Connection.class));
        ByodbRoutingDataSource routing = new ByodbRoutingDataSource(primary);

        JdbcTouchingFilter session = new JdbcTouchingFilter(SessionRepositoryFilter.DEFAULT_ORDER, routing);
        JdbcTouchingFilter security = new JdbcTouchingFilter(SecurityProperties.DEFAULT_FILTER_ORDER, routing);
        List<Object> sorted = new ArrayList<>(List.of(session, security, new ByodbContextFilter(), new ByodbRequestDiagnosticsFilter()));
        AnnotationAwareOrderComparator.sort(sorted);

        AtomicBoolean externalActiveInController = new AtomicBoolean(false);
        HttpServlet servlet = new HttpServlet() {
            @Override
            protected void service(HttpServletRequest req, HttpServletResponse res) {
                externalActiveInController.set(ByodbRoutingDataSource.isCustomActive());
            }
        };
        MockFilterChain chain = new MockFilterChain(servlet, sorted.stream().map(Filter.class::cast).toArray(Filter[]::new));
        chain.doFilter(externalDbRequest(), new MockHttpServletResponse());

        assertNull(session.failure.get(), "session access must not be routed to the external database");
        assertNull(security.failure.get(), "security-chain session load must not be routed to the external database");
        assertTrue(session.touched.get() && security.touched.get());
        verify(primary, times(2)).getConnection();
        assertTrue(externalActiveInController.get(), "the external database must still be selected for the controller");
        assertFalse(ByodbRoutingDataSource.isCustomActive(), "thread-local must be cleared after the request");
    }

    /** Negative control: documents the exact mechanism of the original failure (binding ahead of the session filter). */
    @Test
    void legacyOrderingRoutesSessionAccessToTheExternalDatabaseAndFails() throws Exception {
        Assumptions.assumeFalse(PRIVATE_HOSTS_ALLOWED, "loopback is allowed in this environment, so the guard would not trigger");
        DataSource primary = mock(DataSource.class);
        when(primary.getConnection()).thenReturn(mock(Connection.class));
        ByodbRoutingDataSource routing = new ByodbRoutingDataSource(primary);
        JdbcTouchingFilter session = new JdbcTouchingFilter(SessionRepositoryFilter.DEFAULT_ORDER, routing);

        MockFilterChain chain = new MockFilterChain(new HttpServlet() { }, new ByodbContextFilter(), session);
        chain.doFilter(externalDbRequest(), new MockHttpServletResponse());

        Throwable failure = session.failure.get();
        assertInstanceOf(ByodbConnectionException.class, failure);
        verify(primary, times(0)).getConnection();
    }

    @Test
    void diagnosticsFilterLogsFailuresOutsideTheControllerWithoutLeakingCredentialsAndRethrows() {
        ch.qos.logback.classic.Logger logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(ByodbRequestDiagnosticsFilter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            SQLException sessionFailure = new SQLException(
                "ERROR: relation \"spring_session\" does not exist (jdbc url postgresql://u:SECRETPW@host/db?password=SECRETPW)", "42P01");
            FilterChain failing = (req, res) -> { throw new IllegalStateException("session store unavailable", sessionFailure); };

            IllegalStateException thrown = assertThrows(IllegalStateException.class,
                () -> new ByodbRequestDiagnosticsFilter().doFilter(externalDbRequest(), new MockHttpServletResponse(), failing));
            assertEquals("session store unavailable", thrown.getMessage());

            List<String> lines = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
            assertTrue(lines.stream().anyMatch(l -> l.contains("BYODB_STAGE=REQUEST_RECEIVED")));
            assertTrue(lines.stream().anyMatch(l -> l.contains("BYODB_STAGE=DB_CONFIG_HEADER_PRESENT") && l.contains("present=true")));
            String failureLine = lines.stream().filter(l -> l.contains("REQUEST_FAILED_IN_FILTER_CHAIN")).findFirst().orElseThrow();
            assertTrue(failureLine.contains("sqlState=42P01"));
            assertTrue(failureLine.contains("java.lang.IllegalStateException"));
            assertTrue(appender.list.stream().anyMatch(e -> e.getLevel() == Level.ERROR));
            for (String l : lines) {
                assertFalse(l.contains("SECRETPW"), "log leaked a credential: " + l);
                assertFalse(l.contains(EXTERNAL_URI), "log leaked the connection string");
            }
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    void diagnosticsFilterIgnoresNonByodbPaths() throws Exception {
        ch.qos.logback.classic.Logger logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(ByodbRequestDiagnosticsFilter.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            new ByodbRequestDiagnosticsFilter().doFilter(new MockHttpServletRequest("GET", "/api/auth/me"), new MockHttpServletResponse(), (req, res) -> { });
            assertTrue(appender.list.isEmpty());
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    void describeNeverEmitsPasswordsEvenWhenTheyContainColons() {
        SQLException e = new SQLException("connect failed postgresql://user:pa:ss:w0rd@host/db and password=hunter2&x=1", "08001");
        String text = ByodbErrors.describe(new RuntimeException("wrapper", e));
        assertFalse(text.contains("w0rd"));
        assertFalse(text.contains("hunter2"));
        assertTrue(text.contains("[sqlState=08001]"));
        assertTrue(text.contains("java.sql.SQLException"));
    }

    @Test
    void authenticationFailureOnTheExternalDatabaseIsAStructured502NotAnUnhandled500() throws Exception {
        DataSource failing = mock(DataSource.class);
        when(failing.getConnection()).thenThrow(new SQLException("FATAL: password authentication failed for user \"u\"", "28P01"));
        ByodbRoutingDataSource.setCurrentUri(EXTERNAL_URI);
        ResponseEntity<Map<String, Object>> response = new ByodbController(new JdbcTemplate(failing), new ObjectMapper(), "cloud").dbHealth();

        assertEquals(HttpStatus.BAD_GATEWAY, response.getStatusCode());
        assertEquals("byodb_auth_failed", response.getBody().get("code"));
        assertEquals(Boolean.FALSE, response.getBody().get("ok"));
        assertFalse(response.getBody().toString().contains("SECRETPW"));
    }

    @Test
    void networkUnreachableGetsAnIpv6SupabasePoolerHintOtherTcpFailuresKeepTheGenericHint() {
        ByodbErrors.Info unreachable = ByodbErrors.classify(
            new SQLException("The connection attempt failed.", "08001", new java.net.ConnectException("Network is unreachable")));
        assertEquals("byodb_tcp_failed", unreachable.code());
        assertEquals(HttpStatus.BAD_GATEWAY, unreachable.status());
        assertTrue(unreachable.hint().contains("IPv6"));
        assertTrue(unreachable.hint().contains("Session pooler"));

        ByodbErrors.Info refused = ByodbErrors.classify(new java.net.ConnectException("Connection refused"));
        assertEquals("byodb_tcp_failed", refused.code());
        assertFalse(refused.hint().contains("IPv6"));
    }
}
