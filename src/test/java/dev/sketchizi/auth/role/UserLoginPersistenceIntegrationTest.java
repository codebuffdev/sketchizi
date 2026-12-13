package dev.sketchizi.auth.role;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.sketchizi.auth.SketchiziAuthApplication;
import dev.sketchizi.auth.SketchiziPrincipal;
import dev.sketchizi.auth.SketchiziUserRecorder;
import dev.sketchizi.auth.TestPrincipals;
import java.sql.Timestamp;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Exercises the exact login upsert used by the OAuth success handler against a real database:
 * a Pro grant stored in sketchizi_users must survive every later login.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=",
    "spring.session.jdbc.initialize-schema=always" })
class UserLoginPersistenceIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test").withUsername("test").withPassword("test");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired JdbcTemplate jdbc;

    private Map<String, Object> row(String subject) {
        return jdbc.queryForMap("SELECT email, display_name, role, plan, last_seen_at FROM sketchizi_users WHERE provider = 'google' AND provider_subject = ?", subject);
    }

    private int rows(String subject) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM sketchizi_users WHERE provider = 'google' AND provider_subject = ?", Integer.class, subject);
        return count == null ? 0 : count;
    }

    /** A fresh service has an empty cache, so this always reads the database. */
    private UserRole roleFromDatabase(SketchiziPrincipal principal) {
        return new UserRoleService("", "", new UserRoleService.JdbcPaidTierLookup(jdbc)).resolve(AuthenticatedUser.from(principal));
    }

    @Test void firstLoginCreatesAFreeAccount() {
        SketchiziPrincipal login = TestPrincipals.googlePrincipal("login-first", "first@example.test", "First User", true);
        SketchiziUserRecorder.recordLogin(jdbc, login);

        Map<String, Object> row = row("login-first");
        assertEquals("free", row.get("role"));
        assertEquals("free", row.get("plan"));
        assertEquals("first@example.test", row.get("email"));
        assertEquals("First User", row.get("display_name"));
        assertEquals(UserRole.FREE, roleFromDatabase(login));
    }

    @Test void laterLoginDoesNotOverwriteAProGrantButRefreshesTheProfile() {
        SketchiziUserRecorder.recordLogin(jdbc, TestPrincipals.googlePrincipal("login-pro", "old@example.test", "Old Name", true));
        jdbc.update("UPDATE sketchizi_users SET role = 'pro', plan = 'pro' WHERE provider = 'google' AND provider_subject = ?", "login-pro");
        Timestamp before = (Timestamp) row("login-pro").get("last_seen_at");

        SketchiziPrincipal second = TestPrincipals.googlePrincipal("login-pro", "new@example.test", "New Name", true);
        SketchiziUserRecorder.recordLogin(jdbc, second);

        Map<String, Object> after = row("login-pro");
        assertEquals("pro", after.get("role"), "a later login must not reset the role");
        assertEquals("pro", after.get("plan"), "a later login must not reset the plan");
        assertEquals("new@example.test", after.get("email"));
        assertEquals("New Name", after.get("display_name"));
        assertNotNull(after.get("last_seen_at"));
        assertTrue(!((Timestamp) after.get("last_seen_at")).before(before), "last_seen_at must not move backwards");
        assertEquals(1, rows("login-pro"), "a login upserts; it never duplicates the row");
        assertEquals(UserRole.PRO, roleFromDatabase(second), "the real role service must still see Pro after the second login");
    }

    @Test void independentRoleAndPlanValuesAreBothPreserved() {
        SketchiziUserRecorder.recordLogin(jdbc, TestPrincipals.googlePrincipal("login-mixed", "m@example.test", "Mixed", true));
        jdbc.update("UPDATE sketchizi_users SET role = 'pro', plan = 'free' WHERE provider = 'google' AND provider_subject = ?", "login-mixed");

        SketchiziUserRecorder.recordLogin(jdbc, TestPrincipals.googlePrincipal("login-mixed", "m@example.test", "Mixed", true));

        Map<String, Object> after = row("login-mixed");
        assertEquals("pro", after.get("role"));
        assertEquals("free", after.get("plan"));
    }
}
