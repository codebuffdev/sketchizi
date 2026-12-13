package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.auth.SketchiziAuthApplication;
import dev.sketchizi.auth.SketchiziUserRecorder;
import dev.sketchizi.auth.TestPrincipals;
import java.util.Base64;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Per-role workspace entitlements against the real application configuration and a real PostgreSQL database.
 * Runs with the Stage 1 image split enabled, which is the target production configuration.
 * Pro diagram limit is set to 5 so the limit can be reached cheaply; the Pro document limit is the 10 MiB default.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=",
    "spring.session.jdbc.initialize-schema=always", "app.workspace.admin-emails=admin@example.test",
    "app.entitlements.pro-diagram-limit=5", "app.entitlements.pro-document-bytes=10485760",
    "app.workspace.files.split-writes=true", "app.workspace.files.decoded-storage=true" })
class WorkspaceEntitlementsIntegrationTest {
    private static final int TWO_MIB = 2 * 1024 * 1024;
    private static final int TEN_MIB = 10 * 1024 * 1024;
    private static final String ADMIN_EMAIL = "admin@example.test";

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test").withUsername("test").withPassword("test");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;

    private record Actor(String subject, String email, boolean verified) {
        RequestPostProcessor auth() { return TestPrincipals.googleUser(subject, email, verified); }
    }

    private static Actor actor(String subject) { return new Actor(subject, subject + "@example.test", true); }

    /** Records a real login (same SQL as production) and then grants Pro, before the role is first looked up. */
    private void grantPro(Actor actor) {
        SketchiziUserRecorder.recordLogin(jdbc, TestPrincipals.googlePrincipal(actor.subject(), actor.email(), actor.verified()));
        jdbc.update("UPDATE sketchizi_users SET role = 'pro', plan = 'pro' WHERE provider = 'google' AND provider_subject = ?", actor.subject());
    }

    private ObjectNode small(String marker) {
        ObjectNode doc = mapper.createObjectNode();
        doc.putArray("elements").addObject().put("id", marker);
        doc.putObject("files");
        return doc;
    }

    private ObjectNode imageDocument(String marker, int imageBytes) {
        byte[] bytes = new byte[imageBytes];
        new Random(imageBytes).nextBytes(bytes);
        ObjectNode doc = mapper.createObjectNode();
        doc.putArray("elements").addObject().put("id", marker);
        ObjectNode record = doc.putObject("files").putObject("img-1");
        record.put("id", "img-1").put("mimeType", "image/png").put("created", 1700000000000L)
            .put("dataURL", "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes));
        return doc;
    }

    private String createProject(Actor actor) throws Exception {
        String json = mvc.perform(post("/api/workspace/projects").with(actor.auth()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Personal\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return com.jayway.jsonpath.JsonPath.read(json, "$.id");
    }

    private MvcResult createDiagram(Actor actor, String projectId, ObjectNode document) throws Exception {
        ObjectNode body = mapper.createObjectNode();
        body.put("projectId", projectId).put("name", "Drawing").put("format", "excalidraw").set("document", document);
        return mvc.perform(post("/api/workspace/diagrams").with(actor.auth()).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body))).andReturn();
    }

    private String createDiagramOk(Actor actor, String projectId, ObjectNode document) throws Exception {
        MvcResult result = createDiagram(actor, projectId, document);
        assertEquals(201, result.getResponse().getStatus(), result.getResponse().getContentAsString());
        return com.jayway.jsonpath.JsonPath.read(result.getResponse().getContentAsString(), "$.id");
    }

    private JsonNode limits(Actor actor) throws Exception {
        return mapper.readTree(mvc.perform(get("/api/workspace/limits").with(actor.auth()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private int diagramRows(String subject) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM sketchizi_ai.workspace_diagrams WHERE owner_subject = ?", Integer.class, subject);
        return count == null ? 0 : count;
    }

    // ------------------------------------------------------------------ Free

    @Test void freeUserCannotCreateAFourthDiagramAndKeepsTheExistingErrorCode() throws Exception {
        Actor free = actor("free-limit");
        String projectId = createProject(free);
        for (int i = 0; i < 3; i++) createDiagramOk(free, projectId, small("d" + i));

        MvcResult fourth = createDiagram(free, projectId, small("d4"));
        assertEquals(403, fourth.getResponse().getStatus());
        JsonNode body = mapper.readTree(fourth.getResponse().getContentAsString());
        assertEquals("diagram_limit_reached", body.get("code").asText());
        assertEquals("pro", body.get("requiredRole").asText());
        assertEquals("free", body.get("currentRole").asText());
        assertTrue(body.hasNonNull("error"), "the human-readable message must still be present");
        assertEquals(3, diagramRows("free-limit"));

        JsonNode limits = limits(free);
        assertEquals("free", limits.get("role").asText());
        assertEquals(3, limits.get("diagramLimit").asInt());
        assertEquals(3, limits.get("diagramCount").asInt());
        assertFalse(limits.get("admin").asBoolean());
        assertEquals(TWO_MIB, limits.get("maxDocumentBytes").asInt(), "the client uses this to pre-check uploads");
    }

    @Test void freeUserDocumentOverTwoMiBGetsThe413WithTheExistingCodeAndNothingIsStored() throws Exception {
        Actor free = actor("free-size");
        String projectId = createProject(free);
        MvcResult result = createDiagram(free, projectId, imageDocument("big", 2_400_000));
        assertEquals(413, result.getResponse().getStatus());
        JsonNode body = mapper.readTree(result.getResponse().getContentAsString());
        assertEquals("document_too_large", body.get("code").asText());
        assertEquals("pro", body.get("requiredRole").asText());
        assertEquals("free", body.get("currentRole").asText());
        assertEquals(0, diagramRows("free-size"));
    }

    // ------------------------------------------------------------------- Pro

    @Test void proUserCanCreateMoreThanThreeDiagramsUpToTheConfiguredLimit() throws Exception {
        Actor pro = actor("pro-count");
        grantPro(pro);
        String projectId = createProject(pro);
        for (int i = 0; i < 5; i++) createDiagramOk(pro, projectId, small("d" + i));

        MvcResult sixth = createDiagram(pro, projectId, small("d6"));
        assertEquals(403, sixth.getResponse().getStatus());
        assertEquals("diagram_limit_reached", mapper.readTree(sixth.getResponse().getContentAsString()).get("code").asText());
        assertEquals(5, diagramRows("pro-count"));

        JsonNode limits = limits(pro);
        assertEquals("pro", limits.get("role").asText());
        assertEquals(5, limits.get("diagramLimit").asInt());
        assertEquals(5, limits.get("diagramCount").asInt());
        assertFalse(limits.get("admin").asBoolean());
        assertEquals(TEN_MIB, limits.get("maxDocumentBytes").asInt());
    }

    @Test void proUserCanStoreAndUpdateADocumentOverTwoMiBThroughTheSplitPath() throws Exception {
        Actor pro = actor("pro-split");
        grantPro(pro);
        String projectId = createProject(pro);
        int imageBytes = 2_400_000;
        ObjectNode original = imageDocument("v1", imageBytes);
        String diagramId = createDiagramOk(pro, projectId, original);

        Integer serialized = jdbc.queryForObject("SELECT serialized_bytes FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Integer.class, diagramId);
        assertTrue(serialized != null && serialized > TWO_MIB && serialized <= TEN_MIB, "serialized_bytes reports the full document size");
        assertEquals(Boolean.TRUE, jdbc.queryForObject("SELECT files_split FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Boolean.class, diagramId));
        assertEquals("base64", jdbc.queryForObject("SELECT encoding FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid AND file_id = 'img-1'", String.class, diagramId));
        assertEquals(imageBytes, jdbc.queryForObject("SELECT length(data_bytes) FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", Integer.class, diagramId));

        JsonNode stored = mapper.readTree(mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(pro.auth()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(original, stored.get("document"), "assembled document must equal the original, image data included");

        String imageVersion = jdbc.queryForObject("SELECT xmin::text FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", String.class, diagramId);
        ObjectNode edited = imageDocument("v2", imageBytes);
        mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(pro.auth()).with(csrf()).header("If-Match", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(edited)))
            .andExpect(status().isOk());
        assertEquals(imageVersion, jdbc.queryForObject("SELECT xmin::text FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", String.class, diagramId),
            "the unchanged large image must not be rewritten");
        JsonNode updated = mapper.readTree(mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(pro.auth()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(edited, updated.get("document"));
        assertEquals(2, updated.get("revision").asLong());
    }

    @Test void proUserDocumentOverTenMiBGetsThe413AndNothingIsWritten() throws Exception {
        Actor pro = actor("pro-too-big");
        grantPro(pro);
        String projectId = createProject(pro);

        MvcResult created = createDiagram(pro, projectId, imageDocument("huge", 8_000_000));
        assertEquals(413, created.getResponse().getStatus());
        assertEquals("document_too_large", mapper.readTree(created.getResponse().getContentAsString()).get("code").asText());
        assertEquals(0, diagramRows("pro-too-big"));

        ObjectNode ok = imageDocument("ok", 2_400_000);
        String diagramId = createDiagramOk(pro, projectId, ok);
        String imageVersion = jdbc.queryForObject("SELECT xmin::text FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", String.class, diagramId);
        int status = mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(pro.auth()).with(csrf()).header("If-Match", "1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(imageDocument("huge", 8_000_000))))
            .andReturn().getResponse().getStatus();
        assertEquals(413, status);
        assertEquals(1L, jdbc.queryForObject("SELECT revision FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Long.class, diagramId));
        assertEquals(imageVersion, jdbc.queryForObject("SELECT xmin::text FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", String.class, diagramId));
    }

    // ----------------------------------------------------------------- Admin

    @Test void verifiedAdminEmailHasUnlimitedEntitlements() throws Exception {
        Actor admin = new Actor("admin-verified", ADMIN_EMAIL, true);
        String projectId = createProject(admin);
        for (int i = 0; i < 4; i++) createDiagramOk(admin, projectId, small("d" + i));
        createDiagramOk(admin, projectId, imageDocument("large", 2_400_000));

        JsonNode limits = limits(admin);
        assertEquals("admin", limits.get("role").asText());
        assertTrue(limits.get("admin").asBoolean());
        JsonNode limit = limits.get("diagramLimit");
        assertTrue(limit == null || limit.isNull(), "admins have no diagram limit");
        JsonNode maxBytes = limits.get("maxDocumentBytes");
        assertTrue(maxBytes == null || maxBytes.isNull(), "admins have no document limit");
        assertEquals(5, diagramRows("admin-verified"));
    }

    @Test void unverifiedEmailMatchingAnAdminEmailDoesNotGrantAdmin() throws Exception {
        Actor impostor = new Actor("admin-unverified", ADMIN_EMAIL, false);
        String projectId = createProject(impostor);
        for (int i = 0; i < 3; i++) createDiagramOk(impostor, projectId, small("d" + i));

        MvcResult fourth = createDiagram(impostor, projectId, small("d4"));
        assertEquals(403, fourth.getResponse().getStatus());
        assertEquals("diagram_limit_reached", mapper.readTree(fourth.getResponse().getContentAsString()).get("code").asText());

        MvcResult large = createDiagram(impostor, projectId, imageDocument("large", 2_400_000));
        assertEquals(413, large.getResponse().getStatus());

        JsonNode limits = limits(impostor);
        assertEquals("free", limits.get("role").asText());
        assertFalse(limits.get("admin").asBoolean());
        assertEquals(3, limits.get("diagramLimit").asInt());
        assertEquals(TWO_MIB, limits.get("maxDocumentBytes").asInt());

        // /api/auth/me must agree with the workspace: same identity, same verification state.
        mvc.perform(get("/api/auth/me").with(impostor.auth()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.role").value("free"))
            .andExpect(jsonPath("$.user.isAdmin").value(false))
            .andExpect(jsonPath("$.user.emailVerified").value(false));
        mvc.perform(get("/api/auth/me").with(new Actor("admin-verified-me", ADMIN_EMAIL, true).auth()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.role").value("admin"))
            .andExpect(jsonPath("$.user.emailVerified").value(true));
    }
}
