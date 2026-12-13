package dev.sketchizi.workspace;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.sketchizi.auth.SketchiziAuthApplication;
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

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=", "spring.session.jdbc.initialize-schema=always" })
class WorkspaceControllerSecurityTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test")
        .withUsername("test")
        .withPassword("test");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }
    @Autowired MockMvc mvc;

    @Test void workspaceRequiresAuthenticatedSession() throws Exception {
        mvc.perform(get("/api/workspace/projects"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.authenticated").value(false));
    }

    @Test void projectCreationRequiresCsrf() throws Exception {
        mvc.perform(post("/api/workspace/projects")
                .with(oidcLogin().idToken(token -> token.subject("test-subject")))
                .contentType("application/json")
                .content("{\"name\":\"Test project\"}"))
            .andExpect(status().isForbidden());
    }

    @Test void authenticatedProjectCreationRequiresCsrfAndHasNoStore() throws Exception {
        mvc.perform(post("/api/workspace/projects")
                .with(dev.sketchizi.auth.TestPrincipals.googleUser("test-subject", "test-subject@example.test"))
                .with(csrf())
                .contentType("application/json")
                .content("{\"name\":\"Test project\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Test project"))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
    }

    @Test void missingDiagramReturnsNotFoundNotServerError() throws Exception {
        mvc.perform(get("/api/workspace/diagrams/" + java.util.UUID.randomUUID())
                .with(dev.sketchizi.auth.TestPrincipals.googleUser("test-subject", "test-subject@example.test")))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("not_found"))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
    }
}
