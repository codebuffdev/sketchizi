package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.auth.SketchiziAuthApplication;
import dev.sketchizi.auth.TestPrincipals;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Default configuration (split-writes OFF): previous behaviour is unchanged, legacy rows convert through the
 * backfill without changing revisions, and split rows stay readable and convert back when saved.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=",
    "spring.session.jdbc.initialize-schema=always", "app.workspace.admin-emails=admin@example.test" })
class WorkspaceFileCompatibilityIntegrationTest {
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
    @Autowired WorkspaceFileBackfillService backfill;

    private RequestPostProcessor user(String subject) {
        return TestPrincipals.googleUser(subject, subject + "@example.test");
    }

    private static String imageUrl(String seed) {
        byte[] bytes = (seed + "-bytes-").repeat(60).getBytes(StandardCharsets.UTF_8);
        return "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private ObjectNode document(String marker, Map<String, String> images) {
        ObjectNode doc = mapper.createObjectNode();
        doc.putArray("elements").addObject().put("id", marker);
        ObjectNode files = doc.putObject("files");
        images.forEach((id, seed) -> {
            ObjectNode record = files.putObject(id);
            record.put("id", id).put("mimeType", "image/png").put("created", 1700000000000L).put("dataURL", imageUrl(seed));
        });
        return doc;
    }

    private String createProject(String subject) throws Exception {
        String json = mvc.perform(post("/api/workspace/projects").with(user(subject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Personal\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return com.jayway.jsonpath.JsonPath.read(json, "$.id");
    }

    private String createDiagram(String subject, String projectId, JsonNode document) throws Exception {
        ObjectNode body = mapper.createObjectNode();
        body.put("projectId", projectId).put("name", "Drawing").put("format", "excalidraw").set("document", document);
        String json = mvc.perform(post("/api/workspace/diagrams").with(user(subject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return com.jayway.jsonpath.JsonPath.read(json, "$.id");
    }

    private JsonNode read(String subject, String diagramId) throws Exception {
        String json = mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(user(subject)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readTree(json);
    }

    private boolean isSplit(String diagramId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT files_split FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Boolean.class, diagramId));
    }

    private int fileRows(String diagramId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", Integer.class, diagramId);
        return count == null ? 0 : count;
    }

    @Test void defaultConfigurationKeepsImagesInlineExactlyAsBefore() throws Exception {
        String projectId = createProject("legacy-a");
        ObjectNode original = document("v1", Map.of("f1", "one"));
        String diagramId = createDiagram("legacy-a", projectId, original);

        assertEquals(false, isSplit(diagramId));
        assertEquals(0, fileRows(diagramId));
        Integer inline = jdbc.queryForObject(
            "SELECT count(*) FROM jsonb_object_keys((SELECT document -> 'files' FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid))",
            Integer.class, diagramId);
        assertEquals(1, inline);
        assertEquals(original, read("legacy-a", diagramId).get("document"));
    }

    @Test void backfillConvertsLegacyRowsWithoutChangingRevisionOrTimestamps() throws Exception {
        String projectId = createProject("legacy-b");
        ObjectNode original = document("v1", Map.of("f1", "one", "f2", "two"));
        String diagramId = createDiagram("legacy-b", projectId, original);
        Map<String, Object> before = jdbc.queryForMap("SELECT revision, updated_at, serialized_bytes FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", diagramId);

        WorkspaceFileBackfillService.Summary first = backfill.backfillAll();
        assertEquals(0, first.failed());

        assertEquals(true, isSplit(diagramId));
        assertEquals(2, fileRows(diagramId));
        assertEquals(before, jdbc.queryForMap("SELECT revision, updated_at, serialized_bytes FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", diagramId));
        assertEquals(original, read("legacy-b", diagramId).get("document"), "split rows must read back identically with the flag off");

        Map<String, String> versions = new HashMap<>();
        jdbc.query("SELECT file_id, xmin::text AS v FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid",
            rs -> { versions.put(rs.getString("file_id"), rs.getString("v")); }, diagramId);
        WorkspaceFileBackfillService.Summary second = backfill.backfillAll();
        assertEquals(0, second.converted());
        assertEquals(0, second.failed());
        Map<String, String> after = new HashMap<>();
        jdbc.query("SELECT file_id, xmin::text AS v FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid",
            rs -> { after.put(rs.getString("file_id"), rs.getString("v")); }, diagramId);
        assertEquals(versions, after, "a second backfill run must not rewrite anything");
    }

    @Test void savingWithTheFlagOffConvertsSplitRowsBackToInline() throws Exception {
        String projectId = createProject("legacy-c");
        String diagramId = createDiagram("legacy-c", projectId, document("v1", Map.of("f1", "one")));
        backfill.backfillAll();
        assertEquals(true, isSplit(diagramId));

        ObjectNode next = document("v2", Map.of("f1", "one", "f2", "two"));
        int status = mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(user("legacy-c")).with(csrf())
                .header("If-Match", "1").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(next)))
            .andReturn().getResponse().getStatus();
        assertEquals(200, status);

        assertEquals(false, isSplit(diagramId));
        assertEquals(0, fileRows(diagramId));
        assertEquals(next, read("legacy-c", diagramId).get("document"));
    }

    @Test void documentsWithoutImagesAreHandledByTheBackfill() throws Exception {
        String projectId = createProject("legacy-d");
        ObjectNode noFiles = mapper.createObjectNode();
        noFiles.putArray("elements");
        ObjectNode emptyFiles = mapper.createObjectNode();
        emptyFiles.putArray("elements");
        emptyFiles.putObject("files");
        String noFilesId = createDiagram("legacy-d", projectId, noFiles);
        String emptyFilesId = createDiagram("legacy-d", projectId, emptyFiles);

        assertEquals(0, backfill.backfillAll().failed());

        assertEquals(false, isSplit(noFilesId), "documents without a files member are never selected");
        assertEquals(noFiles, read("legacy-d", noFilesId).get("document"));
        assertEquals(emptyFiles, read("legacy-d", emptyFilesId).get("document"));
    }

    @Test void rollbackScriptReinlinesTextEncodedImages() throws Exception {
        String projectId = createProject("legacy-e");
        ObjectNode original = document("v1", Map.of("f1", "one", "f2", "two"));
        String diagramId = createDiagram("legacy-e", projectId, original);
        backfill.backfillAll();
        assertEquals(true, isSplit(diagramId));

        jdbc.execute(java.nio.file.Files.readString(java.nio.file.Path.of("docs/rollback/stage1-reinline-files.sql")));

        assertEquals(false, isSplit(diagramId));
        String inline = jdbc.queryForObject("SELECT document::text FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", String.class, diagramId);
        assertEquals(original, mapper.readTree(inline));
    }
}
