package dev.sketchizi.workspace;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.sketchizi.auth.SketchiziAuthApplication;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=", "spring.session.jdbc.initialize-schema=always", "app.workspace.admin-emails=admin@example.test" })
class WorkspacePersistenceIntegrationTest {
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

    private RequestPostProcessor user(String subject) {
        return dev.sketchizi.auth.TestPrincipals.googleUser(subject, subject + "@example.test");
    }

    @Test void documentsAreStoredUnderTheAuthenticatedSubjectAndCannotBeReadByOtherUsers() throws Exception {
        var projectResult = mvc.perform(post("/api/workspace/projects").with(user("owner-a")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Personal\"}"))
            .andExpect(status().isCreated()).andReturn();
        String projectId = com.jayway.jsonpath.JsonPath.read(projectResult.getResponse().getContentAsString(), "$.id");
        var diagramResult = mvc.perform(post("/api/workspace/diagrams").with(user("owner-a")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"projectId\":\"" + projectId + "\",\"name\":\"First drawing\",\"format\":\"sketchizi\",\"document\":{\"elements\":[]}}"))
            .andExpect(status().isCreated()).andReturn();
        String diagramId = com.jayway.jsonpath.JsonPath.read(diagramResult.getResponse().getContentAsString(), "$.id");

        mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(user("owner-b")))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(user("owner-a")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));

        mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(user("owner-a")).with(csrf())
                .header("If-Match", "1").contentType(MediaType.APPLICATION_JSON).content("{\"elements\":[{\"id\":\"shape-1\"}]}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));

        mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(user("owner-a")).with(csrf())
                .header("If-Match", "1").contentType(MediaType.APPLICATION_JSON).content("{\"elements\":[]}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("revision_conflict"));

        mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(user("owner-a")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
    }

    @Test void adminsAreExemptFromTheDocumentSizeLimitButStandardUsersAreNot() throws Exception {
        String projectJson = mvc.perform(post("/api/workspace/projects").with(user("owner-a")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Personal\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String projectId = com.jayway.jsonpath.JsonPath.read(projectJson, "$.id");
        String largeDocument = "{\"elements\":[],\"payload\":\"" + "x".repeat(2 * 1024 * 1024 + 1024) + "\"}";
        String standardRequest = "{\"projectId\":\"" + projectId + "\",\"name\":\"Large standard drawing\",\"format\":\"sketchizi\",\"document\":" + largeDocument + "}";
        mvc.perform(post("/api/workspace/diagrams").with(user("owner-a")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(standardRequest))
            .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("document_too_large"));

        String adminProjectJson = mvc.perform(post("/api/workspace/projects").with(user("admin")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Admin project\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String adminProjectId = com.jayway.jsonpath.JsonPath.read(adminProjectJson, "$.id");
        String adminRequest = "{\"projectId\":\"" + adminProjectId + "\",\"name\":\"Large admin drawing\",\"format\":\"sketchizi\",\"document\":" + largeDocument + "}";
        mvc.perform(post("/api/workspace/diagrams").with(user("admin")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(adminRequest))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.serializedBytes").value(org.hamcrest.Matchers.greaterThan(2 * 1024 * 1024)));
    }

}
