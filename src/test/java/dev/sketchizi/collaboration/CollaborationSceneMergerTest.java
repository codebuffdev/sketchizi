package dev.sketchizi.collaboration;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CollaborationSceneMergerTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final CollaborationSceneMerger merger = new CollaborationSceneMerger();

    @Test
    void acceptsAnEmptySceneAndReturnsNoChanges() throws Exception {
        var result = merger.merge("room", new LinkedHashMap<>(), new LinkedHashMap<>(), new LinkedHashMap<>(),
                mapper.readTree("[]"), mapper.readTree("{}"), "host-id");
        assertTrue(result.elements().isEmpty());
        assertTrue(result.files().isEmpty());
    }

    @Test
    void convergesByVersionAndNonceAndTracksAuthorship() throws Exception {
        Map<String, JsonNode> elements = new LinkedHashMap<>();
        Map<String, JsonNode> files = new LinkedHashMap<>();
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        JsonNode older = mapper.readTree("{\"id\":\"rect-1\",\"version\":2,\"versionNonce\":4,\"isDeleted\":false,\"x\":1}");
        merger.merge("room", elements, files, authorship, mapper.createArrayNode().add(older), mapper.createObjectNode(), "client-a");
        JsonNode newerNonce = mapper.readTree("{\"id\":\"rect-1\",\"version\":2,\"versionNonce\":9,\"isDeleted\":false,\"x\":2}");
        var result = merger.merge("room", elements, files, authorship, mapper.createArrayNode().add(newerNonce), mapper.createObjectNode(), "client-b");
        assertEquals(2, elements.get("rect-1").path("x").intValue());
        assertEquals("client-a", authorship.get("rect-1").get("createdBy"));
        assertEquals("client-b", authorship.get("rect-1").get("lastModifiedBy"));
        assertEquals("client-b", result.authorship().get("rect-1").get("lastModifiedBy"));
    }

    @Test
    void rejectsInvalidFileWithoutPartiallyApplyingElements() throws Exception {
        Map<String, JsonNode> elements = new LinkedHashMap<>();
        Map<String, JsonNode> files = new LinkedHashMap<>();
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        JsonNode element = mapper.readTree("{\"id\":\"rect-1\",\"version\":1,\"versionNonce\":1}");
        JsonNode invalidFile = mapper.readTree("{\"id\":\"file-1\",\"mimeType\":\"image/png\"}");
        var invalidFiles = mapper.createObjectNode();
        invalidFiles.set("file-1", invalidFile);
        var exception = assertThrows(CollaborationSceneMerger.MergeException.class,
                () -> merger.merge("room", elements, files, authorship, mapper.createArrayNode().add(element),
                        invalidFiles, "client-a"));
        assertEquals("COLLAB_FILE_INVALID", exception.code());
        assertTrue(elements.isEmpty(), "invalid file must not leave an element partially applied");
        assertTrue(files.isEmpty());
    }


    @Test
    void doesNotRebroadcastAnUnchangedFileRecord() throws Exception {
        Map<String, JsonNode> elements = new LinkedHashMap<>();
        Map<String, JsonNode> files = new LinkedHashMap<>();
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        JsonNode file = mapper.readTree("{\"id\":\"file-1\",\"mimeType\":\"image/png\",\"dataURL\":\"data:image/png;base64,AA==\"}");
        var inputFiles = mapper.createObjectNode();
        inputFiles.set("file-1", file);

        var first = merger.merge("room", elements, files, authorship, mapper.createArrayNode(), inputFiles, "client-a");
        var second = merger.merge("room", elements, files, authorship, mapper.createArrayNode(), inputFiles, "client-a");

        assertEquals(1, first.files().size(), "first appearance must be accepted and broadcast");
        assertTrue(second.files().isEmpty(), "unchanged image data must not be rebroadcast");
        assertEquals(file, files.get("file-1"), "room state must retain the file record");
    }

    @Test
    void acceptsAChangedFileRecordForTheSameId() throws Exception {
        Map<String, JsonNode> elements = new LinkedHashMap<>();
        Map<String, JsonNode> files = new LinkedHashMap<>();
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        JsonNode firstFile = mapper.readTree("{\"id\":\"file-1\",\"mimeType\":\"image/png\",\"dataURL\":\"data:image/png;base64,AA==\"}");
        JsonNode changedFile = mapper.readTree("{\"id\":\"file-1\",\"mimeType\":\"image/png\",\"dataURL\":\"data:image/png;base64,AQ==\"}");
        var firstInput = mapper.createObjectNode().set("file-1", firstFile);
        var changedInput = mapper.createObjectNode().set("file-1", changedFile);

        merger.merge("room", elements, files, authorship, mapper.createArrayNode(), firstInput, "client-a");
        var changed = merger.merge("room", elements, files, authorship, mapper.createArrayNode(), changedInput, "client-a");

        assertEquals(1, changed.files().size(), "changed file content must still propagate");
        assertEquals(changedFile, files.get("file-1"));
    }

    @Test
    void repairsMissingFileIdOnlyWhenTheRegistryKeyIsValid() throws Exception {
        Map<String, JsonNode> elements = new LinkedHashMap<>();
        Map<String, JsonNode> files = new LinkedHashMap<>();
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        JsonNode file = mapper.readTree("{\"mimeType\":\"image/png\",\"dataURL\":\"data:image/png;base64,AA==\"}");
        var inputFiles = mapper.createObjectNode();
        inputFiles.set("file-key", file);
        merger.merge("room", elements, files, authorship, mapper.createArrayNode(), inputFiles, "client-a");
        assertEquals("file-key", files.get("file-key").path("id").asText());
    }
}
