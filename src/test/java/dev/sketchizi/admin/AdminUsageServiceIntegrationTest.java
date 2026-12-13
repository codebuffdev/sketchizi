package dev.sketchizi.admin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.sketchizi.auth.SketchiziAuthApplication;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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

/** Runs the real SQL against PostgreSQL: role resolution, subject join key, window counting, ranking. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes",
    "app.identity.hmac-secret=integration-hmac-secret-0123456789abcdef",
    "app.admin-google-subjects=admin-sub",
    "app.workspace.admin-emails=boss@example.test",
    "app.limits.account-question-limit=10",
    "app.limits.account-window-hours=12",
    "spring.session.jdbc.initialize-schema=always"})
class AdminUsageServiceIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test").withUsername("test").withPassword("integration-db-password-xyz");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired AdminUsageService service;

    private void user(String provider, String subject, String email, String role) {
        jdbc.update("INSERT INTO sketchizi_users (provider, provider_subject, email, role, plan) VALUES (?, ?, ?, ?, ?)", provider, subject, email, role, role);
    }

    private UUID project(String owner) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO sketchizi_ai.workspace_projects (id, owner_subject, name) VALUES (?, ?, 'p')", id, owner);
        return id;
    }

    private void diagram(UUID project, String owner, int bytes) {
        jdbc.update("INSERT INTO sketchizi_ai.workspace_diagrams (id, project_id, owner_subject, name, format, document, serialized_bytes) VALUES (?, ?, ?, 'd', 'sketchizi', '{}'::jsonb, ?)",
            UUID.randomUUID(), project, owner, bytes);
    }

    private void aiSuccess(String account, int count, String completedAt) {
        UUID conversation = UUID.randomUUID();
        jdbc.update("INSERT INTO sketchizi_ai.ai_conversations (conversation_id, account_id) VALUES (?, ?)", conversation, account);
        for (int i = 0; i < count; i++) {
            jdbc.update("INSERT INTO sketchizi_ai.ai_requests (request_id, account_id, conversation_id, provider, status, completed_at) VALUES (?, ?, ?, 'builtin', 'succeeded', ?::timestamptz)",
                UUID.randomUUID(), account, conversation, completedAt);
        }
    }

    @SuppressWarnings("unchecked")
    @Test void reportsRolesCountsAndRanking() {
        user("google", "admin-sub", "x@example.test", "free");
        user("google", "g-free", "free@example.test", "free");
        user("google", "g-pro", "pro@example.test", "pro");
        user("google", "g-boss", "Boss@Example.test", "free");
        user("github", "42", "gh@example.test", "free");

        UUID freeProject = project("g-free");
        diagram(freeProject, "g-free", 1000);
        diagram(freeProject, "g-free", 2000);
        UUID ghProject = project("github:42");
        diagram(ghProject, "github:42", 500);
        diagram(ghProject, "github:42", 500);
        diagram(ghProject, "github:42", 500);
        UUID proProject = project("g-pro");
        diagram(proProject, "g-pro", 4000);

        String recent = Instant.now().minusSeconds(3600).toString();
        String old = Instant.now().minusSeconds(3 * 86_400L).toString();
        aiSuccess("g-free", 4, recent);
        aiSuccess("g-free", 5, old);          // outside the 12 h window: counts for the range, not for the cap
        aiSuccess("github:42", 1, recent);

        Map<String, Object> report = service.report("7d");

        Map<String, Object> totals = (Map<String, Object>) report.get("totals");
        assertEquals(5L, totals.get("accounts"));
        assertEquals(6L, totals.get("projects"));
        assertEquals(8500L, totals.get("storageBytes"));   // 1000 + 2000 + 3 * 500 + 4000
        Map<String, Long> byRole = (Map<String, Long>) totals.get("byRole");
        assertEquals(2L, byRole.get("admin"));   // by subject and by (case-insensitive) email
        assertEquals(1L, byRole.get("pro"));
        assertEquals(2L, byRole.get("free"));

        Map<String, Object> ai = (Map<String, Object>) report.get("ai");
        assertEquals(10L, ai.get("questionsInRange"));
        assertFalse(ai.containsKey("rejectedInRange"), "rejections are not tracked, so they must be omitted rather than reported as 0");
        List<Map<String, Object>> series = (List<Map<String, Object>>) ai.get("series");
        assertTrue(series.size() >= 7);

        List<Map<String, Object>> accounts = (List<Map<String, Object>>) report.get("accounts");
        assertEquals(5, accounts.size());
        // github:42 is at 3/3 diagrams (pressure 1.0) and ranks first; admins rank last.
        assertEquals("gh@example.test", accounts.get(0).get("email"));
        assertEquals(3L, accounts.get(0).get("projects"));
        assertEquals(1L, accounts.get(0).get("aiQuestions"));
        assertEquals(3, accounts.get(0).get("projectLimit"));
        Map<String, Object> free = accounts.stream().filter(a -> "free@example.test".equals(a.get("email"))).findFirst().orElseThrow();
        assertEquals(4L, free.get("aiQuestions"), "only the current rolling window counts toward the cap");
        assertEquals(3000L, free.get("storageBytes"));
        Map<String, Object> pro = accounts.stream().filter(a -> "pro@example.test".equals(a.get("email"))).findFirst().orElseThrow();
        assertEquals("pro", pro.get("role"));
        assertEquals(50, pro.get("projectLimit"));
        Map<String, Object> admin = accounts.get(accounts.size() - 1);
        assertEquals("admin", admin.get("role"));
        assertFalse(admin.containsKey("projectLimit"));
    }
}
