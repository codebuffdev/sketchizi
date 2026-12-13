package dev.sketchizi.admin;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.sketchizi.auth.SketchiziAuthApplication;
import dev.sketchizi.auth.TestPrincipals;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Full Spring Security chain + real PostgreSQL: the end-to-end proof of the 401/403/200 contract. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes",
    "app.identity.hmac-secret=integration-hmac-secret-0123456789abcdef",
    "app.admin-google-subjects=109176125978131987235",
    "app.workspace.admin-emails=codebuffdev@gmail.com",
    "spring.session.jdbc.initialize-schema=always"})
class AdminDiagnosticsSecurityIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test").withUsername("test").withPassword("integration-db-password-xyz");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;

    @Test void anonymousIs401() throws Exception {
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isUnauthorized());
    }

    @Test void nonAdminIs403() throws Exception {
        mvc.perform(get("/api/admin/diagnostics").with(TestPrincipals.googleUser("plain-sub", "plain@example.test")))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.currentRole").value("free"));
    }

    @Test void adminBySubjectAndByEmailGetSanitizedTelemetry() throws Exception {
        for (var principal : new org.springframework.test.web.servlet.request.RequestPostProcessor[] {
                TestPrincipals.googleUser("109176125978131987235", "x@example.test"),
                TestPrincipals.googleUser("other-sub", "CodeBuffDev@gmail.com")}) {
            String body = mvc.perform(get("/api/admin/diagnostics").with(principal)).andExpect(status().isOk())
                .andExpect(jsonPath("$.build.uptimeSeconds").isNumber())
                .andExpect(jsonPath("$.quotas.aiAccountQuestionLimit").isNumber())
                .andExpect(jsonPath("$.runtime.dbHealthy").value(true))
                .andReturn().getResponse().getContentAsString();
            for (String secret : new String[] {"integration-db-password-xyz", "integration-hmac-secret-0123456789abcdef", "test-only-secret-with-more-than-32-bytes"}) {
                assertFalse(body.contains(secret), "secret leaked into diagnostics");
            }
        }
    }
}
