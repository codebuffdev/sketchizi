package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.workspace.ByodbErrors.ByodbConnectionException;
import jakarta.servlet.FilterChain;
import java.net.UnknownHostException;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Map;
import javax.net.ssl.SSLException;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class ByodbVerificationRegressionTest {

    private static final java.net.InetAddress PUBLIC_ADDRESS = publicAddress();

    private static java.net.InetAddress publicAddress() {
        try {
            return java.net.InetAddress.getByAddress(new byte[] {8, 8, 8, 8});
        } catch (UnknownHostException e) {
            throw new IllegalStateException(e);
        }
    }

    @BeforeEach
    void stubNetwork() {
        // Hermetic: hostnames resolve to a public address without DNS, and no real connection is ever opened.
        ByodbRoutingDataSource.resolver = host -> new java.net.InetAddress[] {PUBLIC_ADDRESS};
    }

    @AfterEach
    void cleanupThreadLocal() {
        ByodbRoutingDataSource.clear();
        ByodbRoutingDataSource.resolver = java.net.InetAddress::getAllByName;
    }

    @Test
    void neonDirectUriParsesAndNormalizesChannelBinding() {
        String directUri = "postgresql://neondb_owner:secret%23pass@ep-cool-meadow-bdmqau16.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
        var parsed = ByodbRoutingDataSource.parsePostgresUri(directUri);

        assertEquals("neondb_owner", parsed.username());
        assertEquals("secret#pass", parsed.password());
        assertTrue(parsed.jdbcUrl().contains("ep-cool-meadow-bdmqau16.c-8.us-east-2.aws.neon.tech:5432/neondb"));
        assertTrue(parsed.jdbcUrl().contains("sslmode=require"));
        assertTrue(parsed.jdbcUrl().contains("channelBinding=require"));
        assertFalse(parsed.jdbcUrl().contains("channel_binding="));
    }

    @Test
    void neonPooledUriParsesAndNormalizesChannelBinding() {
        String pooledUri = "postgresql://neondb_owner:secret%23pass@ep-cool-meadow-bdmqau16-pooler.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
        var parsed = ByodbRoutingDataSource.parsePostgresUri(pooledUri);

        assertEquals("neondb_owner", parsed.username());
        assertEquals("secret#pass", parsed.password());
        assertTrue(parsed.jdbcUrl().contains("ep-cool-meadow-bdmqau16-pooler.c-8.us-east-2.aws.neon.tech:5432/neondb"));
        assertTrue(parsed.jdbcUrl().contains("sslmode=require"));
        assertTrue(parsed.jdbcUrl().contains("channelBinding=require"));
        assertFalse(parsed.jdbcUrl().contains("channel_binding="));
    }

    @Test
    void supabaseDirectUriParsesWithSslRequire() {
        String supabaseUri = "postgresql://postgres:my%40password@db.abcdefghijkl.supabase.co:5432/postgres?sslmode=require";
        var parsed = ByodbRoutingDataSource.parsePostgresUri(supabaseUri);

        assertEquals("postgres", parsed.username());
        assertEquals("my@password", parsed.password());
        assertTrue(parsed.jdbcUrl().contains("db.abcdefghijkl.supabase.co:5432/postgres"));
        assertTrue(parsed.jdbcUrl().contains("sslmode=require"));
    }

    @Test
    void missingByodbHeaderKeepsDefaultDatasourceSelected() throws Exception {
        DataSource defaultDs = mock(DataSource.class);
        ByodbRoutingDataSource routingDs = new ByodbRoutingDataSource(defaultDs);
        ByodbContextFilter filter = new ByodbContextFilter();

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/health/db");
        MockHttpServletResponse response = new MockHttpServletResponse();

        FilterChain chain = (req, res) -> {
            assertFalse(ByodbRoutingDataSource.isCustomActive());
            assertNull(routingDs.determineCurrentLookupKey());
            assertSame(defaultDs, routingDs.determineTargetDataSource());
        };

        filter.doFilter(request, response, chain);
    }

    @Test
    void invalidUriThrowsByodbInvalidUriError() {
        ByodbConnectionException ex = assertThrows(ByodbConnectionException.class,
            () -> ByodbRoutingDataSource.parsePostgresUri("not-a-valid-postgres-uri"));
        assertEquals("byodb_invalid_uri", ex.info().code());
        assertEquals(HttpStatus.BAD_REQUEST, ex.info().status());
    }

    @Test
    void failedAuthenticationClassifiesWithoutLeakingCredentials() {
        String secret = "superSecretPass123!";
        SQLException authEx = new SQLException("FATAL: password authentication failed for user \"neondb_owner\" with uri postgresql://neondb_owner:" + secret + "@host/db", "28P01");
        ByodbErrors.Info info = ByodbErrors.classify(authEx);

        assertEquals("byodb_auth_failed", info.code());
        assertEquals(HttpStatus.BAD_GATEWAY, info.status());
        assertFalse(info.body().toString().contains(secret));
        assertFalse(ByodbErrors.sanitizeMessage(authEx.getMessage()).contains(secret));
    }

    @Test
    void routesToCustomDatasourceWhenByodbHeaderSupplied() throws Exception {
        DataSource defaultDs = mock(DataSource.class);
        ByodbRoutingDataSource routingDs = new ByodbRoutingDataSource(defaultDs);
        com.zaxxer.hikari.HikariDataSource fakePool = mock(com.zaxxer.hikari.HikariDataSource.class);
        routingDs.setPoolFactory(uri -> fakePool);
        ByodbContextFilter filter = new ByodbContextFilter();

        String customUri = "postgresql://neondb_owner:secret%23pass@8.8.8.8:5432/neondb?sslmode=require&channel_binding=require";
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/health/db");
        request.addHeader(ByodbContextFilter.HEADER_NAME, customUri);
        MockHttpServletResponse response = new MockHttpServletResponse();

        FilterChain chain = (req, res) -> {
            assertTrue(ByodbRoutingDataSource.isCustomActive());
            assertEquals(customUri, routingDs.determineCurrentLookupKey());
            DataSource selected = routingDs.determineTargetDataSource();
            assertSame(fakePool, selected);
        };

        filter.doFilter(request, response, chain);
        assertFalse(ByodbRoutingDataSource.isCustomActive());
        assertNull(routingDs.determineCurrentLookupKey());
    }

    @Test
    void healthEndpointReturnsOkOnSuccessAndStructuredErrorOnFailureWithoutLeakingSecrets() throws Exception {
        DataSource okDs = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        Statement stmt = mock(Statement.class);
        ResultSet rsOne = mock(ResultSet.class);
        ResultSet rsVer = mock(ResultSet.class);

        when(okDs.getConnection()).thenReturn(conn);
        when(conn.createStatement()).thenReturn(stmt);
        when(stmt.executeQuery("SELECT 1")).thenReturn(rsOne);
        when(rsOne.next()).thenReturn(true);
        when(rsOne.getInt(1)).thenReturn(1);
        when(stmt.executeQuery("SHOW server_version")).thenReturn(rsVer);
        when(rsVer.next()).thenReturn(true);
        when(rsVer.getString(1)).thenReturn("18.7");

        ByodbController okController = new ByodbController(new JdbcTemplate(okDs), new ObjectMapper(), "cloud");
        ResponseEntity<Map<String, Object>> okResponse = okController.dbHealth();
        assertEquals(HttpStatus.OK, okResponse.getStatusCode());
        assertNotNull(okResponse.getBody());
        assertEquals(Boolean.TRUE, okResponse.getBody().get("ok"));
        assertEquals("18.7", okResponse.getBody().get("postgresVersion"));

        DataSource failDs = mock(DataSource.class);
        String leakedSecret = "npg_FAKE_TEST_SECRET";
        when(failDs.getConnection()).thenThrow(new RuntimeException("SSL handshake failed for postgresql://neondb_owner:" + leakedSecret + "@ep-test.neon.tech/neondb", new SSLException("TLS handshake failure")));
        ByodbController failController = new ByodbController(new JdbcTemplate(failDs), new ObjectMapper(), "cloud");
        ResponseEntity<Map<String, Object>> failResponse = failController.dbHealth();

        assertEquals(HttpStatus.BAD_GATEWAY, failResponse.getStatusCode());
        assertNotNull(failResponse.getBody());
        assertEquals(Boolean.FALSE, failResponse.getBody().get("ok"));
        assertEquals("byodb_tls_failed", failResponse.getBody().get("code"));
        assertFalse(failResponse.getBody().toString().contains(leakedSecret));
    }
}
