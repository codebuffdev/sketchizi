package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.sketchizi.workspace.ByodbErrors.ByodbConnectionException;
import org.junit.jupiter.api.Test;

class ByodbUriParsingTest {
    // 8.8.8.8 is a literal IP, so these tests never need DNS.
    @Test
    void parsesPostgresUriAndKeepsPlusInPassword() {
        var parsed = ByodbRoutingDataSource.parsePostgresUri("postgres://app:p%40ss+word@8.8.8.8:5433/mydb?sslmode=require");
        assertEquals("app", parsed.username());
        assertEquals("p@ss+word", parsed.password());
        assertTrue(parsed.jdbcUrl().startsWith("jdbc:postgresql://8.8.8.8:5433/mydb?"));
        assertTrue(parsed.jdbcUrl().contains("sslmode=require"));
        assertTrue(parsed.jdbcUrl().contains("socketTimeout=30"));
    }

    @Test
    void dropsUnknownDriverProperties() {
        var parsed = ByodbRoutingDataSource.parsePostgresUri("postgresql://u:p@8.8.8.8/db?socketFactory=evil.Factory&loggerFile=/tmp/x");
        assertFalse(parsed.jdbcUrl().contains("socketFactory"));
        assertFalse(parsed.jdbcUrl().contains("loggerFile"));
    }

    @Test
    void rejectsJdbcPassthrough() {
        var e = assertThrows(ByodbConnectionException.class,
            () -> ByodbRoutingDataSource.parsePostgresUri("jdbc:postgresql://8.8.8.8/db?socketFactory=evil.Factory"));
        assertEquals("byodb_invalid_uri", e.info().code());
    }

    @Test
    void rejectsUnencodedSpecialCharacters() {
        var e = assertThrows(ByodbConnectionException.class,
            () -> ByodbRoutingDataSource.parsePostgresUri("postgresql://u:pa ss@8.8.8.8/db"));
        assertEquals("byodb_invalid_uri", e.info().code());
    }

    @Test
    void blocksLoopbackAndMetadataAddressesOutsideLocalMode() {
        // Skipped automatically when the test runner itself sets SKETCHIZI_MODE=local.
        if ("local".equalsIgnoreCase(System.getenv("SKETCHIZI_MODE"))) return;
        for (String host : new String[] { "127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.10" }) {
            var e = assertThrows(ByodbConnectionException.class,
                () -> ByodbRoutingDataSource.parsePostgresUri("postgresql://u:p@" + host + "/db"));
            assertEquals("byodb_host_blocked", e.info().code());
        }
    }
}
