package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.auth.SketchiziAuthApplication;
import dev.sketchizi.auth.TestPrincipals;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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

/** Stage 1 behaviour with split-writes and decoded storage switched on. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(classes = SketchiziAuthApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = { "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes", "app.identity.hmac-secret=",
    "spring.session.jdbc.initialize-schema=always", "app.workspace.admin-emails=admin@example.test",
    "app.workspace.files.split-writes=true", "app.workspace.files.decoded-storage=true" })
class WorkspaceFileSplitIntegrationTest {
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

    private String createDiagram(String subject, String projectId, ObjectNode document) throws Exception {
        ObjectNode body = mapper.createObjectNode();
        body.put("projectId", projectId).put("name", "Drawing").put("format", "excalidraw").set("document", document);
        String json = mvc.perform(post("/api/workspace/diagrams").with(user(subject)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return com.jayway.jsonpath.JsonPath.read(json, "$.id");
    }

    private int save(String subject, String diagramId, long revision, ObjectNode document) throws Exception {
        return mvc.perform(put("/api/workspace/diagrams/" + diagramId).with(user(subject)).with(csrf())
                .header("If-Match", String.valueOf(revision)).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(document)))
            .andReturn().getResponse().getStatus();
    }

    private JsonNode read(String subject, String diagramId) throws Exception {
        String json = mvc.perform(get("/api/workspace/diagrams/" + diagramId).with(user(subject)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readTree(json);
    }

    private Map<String, String> fileVersions(String diagramId) {
        Map<String, String> result = new HashMap<>();
        jdbc.query("SELECT file_id, xmin::text AS version FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid",
            rs -> { result.put(rs.getString("file_id"), rs.getString("version")); }, diagramId);
        return result;
    }

    @Test void imagesAreStoredSeparatelyAndReadsReturnTheSameDocument() throws Exception {
        String projectId = createProject("owner-a");
        ObjectNode original = document("shape-1", Map.of("f1", "one", "f2", "two"));
        String diagramId = createDiagram("owner-a", projectId, original);

        Boolean split = jdbc.queryForObject("SELECT files_split FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Boolean.class, diagramId);
        assertEquals(Boolean.TRUE, split);
        Integer inlineFiles = jdbc.queryForObject(
            "SELECT count(*) FROM jsonb_object_keys((SELECT document -> 'files' FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid))",
            Integer.class, diagramId);
        assertEquals(0, inlineFiles);
        assertEquals(2, fileVersions(diagramId).size());
        String encoding = jdbc.queryForObject("SELECT DISTINCT encoding FROM sketchizi_ai.workspace_diagram_files WHERE diagram_id = ?::uuid", String.class, diagramId);
        assertEquals("base64", encoding);

        JsonNode response = read("owner-a", diagramId);
        assertEquals(original, response.get("document"));
        assertEquals(1, response.get("revision").asLong());
    }

    @Test void unchangedImagesAreNotRewrittenWhenOnlyElementsChange() throws Exception {
        String projectId = createProject("owner-b");
        String diagramId = createDiagram("owner-b", projectId, document("v1", Map.of("f1", "one", "f2", "two")));
        Map<String, String> before = fileVersions(diagramId);

        assertEquals(200, save("owner-b", diagramId, 1, document("v2", Map.of("f1", "one", "f2", "two"))));

        assertEquals(before, fileVersions(diagramId), "unchanged images must keep the same row versions");
        JsonNode response = read("owner-b", diagramId);
        assertEquals(2, response.get("revision").asLong());
        assertEquals(document("v2", Map.of("f1", "one", "f2", "two")), response.get("document"));
    }

    @Test void changedRemovedAndAddedImagesAreSynchronised() throws Exception {
        String projectId = createProject("owner-c");
        String diagramId = createDiagram("owner-c", projectId, document("v1", Map.of("f1", "one", "f2", "two")));
        Map<String, String> before = fileVersions(diagramId);

        ObjectNode next = document("v2", Map.of("f1", "ONE-CHANGED", "f3", "three"));
        assertEquals(200, save("owner-c", diagramId, 1, next));

        Map<String, String> after = fileVersions(diagramId);
        assertEquals(java.util.Set.of("f1", "f3"), after.keySet());
        assertNotEquals(before.get("f1"), after.get("f1"), "changed image must be rewritten");
        assertEquals(next, read("owner-c", diagramId).get("document"));
    }

    @Test void staleRevisionIsRejectedWithoutTouchingImages() throws Exception {
        String projectId = createProject("owner-d");
        String diagramId = createDiagram("owner-d", projectId, document("v1", Map.of("f1", "one")));
        assertEquals(200, save("owner-d", diagramId, 1, document("v2", Map.of("f1", "one", "f2", "two"))));
        Map<String, String> before = fileVersions(diagramId);

        assertEquals(409, save("owner-d", diagramId, 1, document("stale", Map.of("f9", "nine"))));

        assertEquals(before, fileVersions(diagramId));
        assertEquals(document("v2", Map.of("f1", "one", "f2", "two")), read("owner-d", diagramId).get("document"));
    }

    @Test void duplicateCopiesImagesAndDeletesCascade() throws Exception {
        String projectId = createProject("owner-e");
        String diagramId = createDiagram("owner-e", projectId, document("v1", Map.of("f1", "one", "f2", "two")));

        String copyJson = mvc.perform(post("/api/workspace/diagrams/" + diagramId + "/duplicate").with(user("owner-e")).with(csrf()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String copyId = com.jayway.jsonpath.JsonPath.read(copyJson, "$.id");
        assertEquals(2, fileVersions(copyId).size());
        assertEquals(read("owner-e", diagramId).get("document"), read("owner-e", copyId).get("document"));

        mvc.perform(delete("/api/workspace/diagrams/" + copyId).with(user("owner-e")).with(csrf())).andExpect(status().isNoContent());
        assertEquals(0, fileVersions(copyId).size());
        assertEquals(2, fileVersions(diagramId).size(), "deleting the copy must not touch the original's images");

        mvc.perform(delete("/api/workspace/diagrams/" + diagramId).with(user("owner-e")).with(csrf())).andExpect(status().isNoContent());
        assertEquals(0, fileVersions(diagramId).size());
    }

    @Test void standardUsersStillCannotExceedTheLimitThroughImages() throws Exception {
        String projectId = createProject("owner-f");
        ObjectNode body = mapper.createObjectNode();
        ObjectNode large = mapper.createObjectNode();
        large.putArray("elements");
        ObjectNode record = large.putObject("files").putObject("big");
        record.put("id", "big").put("mimeType", "image/png");
        record.put("dataURL", "data:image/png;base64," + Base64.getEncoder().encodeToString(new byte[2 * 1024 * 1024 + 1024]));
        body.put("projectId", projectId).put("name", "Too big").put("format", "excalidraw").set("document", large);
        mvc.perform(post("/api/workspace/diagrams").with(user("owner-f")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))
            .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("document_too_large"));
    }

    @Test void concurrentSavesWithTheSameRevisionAllowExactlyOneWinner() throws Exception {
        String projectId = createProject("owner-g");
        String diagramId = createDiagram("owner-g", projectId, document("v1", Map.of("f1", "one")));
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Callable<Integer>> tasks = List.of(
                () -> { start.await(); return save("owner-g", diagramId, 1, document("A", Map.of("a", "alpha"))); },
                () -> { start.await(); return save("owner-g", diagramId, 1, document("B", Map.of("b", "beta"))); });
            List<Future<Integer>> futures = tasks.stream().map(pool::submit).toList();
            start.countDown();
            int ok = 0;
            int conflict = 0;
            for (Future<Integer> future : futures) {
                int code = future.get(30, TimeUnit.SECONDS);
                if (code == 200) ok++;
                if (code == 409) conflict++;
            }
            assertEquals(1, ok);
            assertEquals(1, conflict);
        } finally {
            pool.shutdownNow();
        }
        JsonNode stored = read("owner-g", diagramId);
        assertEquals(2, stored.get("revision").asLong());
        assertEquals(stored.get("document").get("files").size(), fileVersions(diagramId).size());
        assertTrue(fileVersions(diagramId).size() == 1);
    }

    @Test void rollbackScriptReinlinesImagesIdentically() throws Exception {
        String projectId = createProject("owner-h");
        ObjectNode original = document("v1", Map.of("f1", "one", "f2", "two"));
        String diagramId = createDiagram("owner-h", projectId, original);
        assertEquals(2, fileVersions(diagramId).size());

        String script = java.nio.file.Files.readString(java.nio.file.Path.of("docs/rollback/stage1-reinline-files.sql"));
        jdbc.execute(script);

        Boolean split = jdbc.queryForObject("SELECT files_split FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", Boolean.class, diagramId);
        assertEquals(Boolean.FALSE, split);
        String inline = jdbc.queryForObject("SELECT document::text FROM sketchizi_ai.workspace_diagrams WHERE id = ?::uuid", String.class, diagramId);
        assertEquals(original, mapper.readTree(inline), "inline document after rollback must equal the original");
        assertEquals(original, read("owner-h", diagramId).get("document"));
    }
}
