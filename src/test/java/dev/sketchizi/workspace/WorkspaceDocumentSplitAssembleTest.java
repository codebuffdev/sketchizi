package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.workspace.WorkspaceFileModel.FileRow;
import dev.sketchizi.workspace.WorkspaceFileModel.SplitResult;
import dev.sketchizi.workspace.WorkspaceFileModel.StoredFile;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Pure-logic tests: no Spring context and no database. */
class WorkspaceDocumentSplitAssembleTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final WorkspaceDocumentSplitter splitter = new WorkspaceDocumentSplitter(mapper);
    private final WorkspaceDocumentAssembler assembler = new WorkspaceDocumentAssembler(mapper);

    private static String pngUrl(String seed) {
        byte[] bytes = (seed + "-image-bytes-").repeat(40).getBytes(StandardCharsets.UTF_8);
        return "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private ObjectNode record(String id, String dataUrl) {
        ObjectNode node = mapper.createObjectNode();
        node.put("id", id);
        node.put("mimeType", "image/png");
        node.put("created", 1700000000000L);
        node.put("dataURL", dataUrl);
        return node;
    }

    private ObjectNode document(ObjectNode files) {
        ObjectNode doc = mapper.createObjectNode();
        doc.putArray("elements").addObject().put("id", "shape-1").put("text", "naïve — unicode ✓");
        doc.putObject("appState").put("zoom", 1.5);
        if (files != null) doc.set("files", files);
        return doc;
    }

    private static List<FileRow> toRows(List<StoredFile> stored) {
        List<FileRow> rows = new ArrayList<>();
        for (StoredFile f : stored) {
            rows.add(new FileRow(f.fileId(), f.metaJson(), f.encoding(), f.mimeType(), f.dataBytes(), f.dataText()));
        }
        return rows;
    }

    private void assertRoundTrip(JsonNode original, boolean decode) {
        SplitResult split = splitter.split(original, decode);
        JsonNode rebuilt = assembler.assemble(split.document(), toRows(split.files()));
        assertEquals(original, rebuilt, "reassembled document must equal the original (decode=" + decode + ")");
    }

    @Test void splitsImagesOutAndLeavesTheRestInline() {
        ObjectNode files = mapper.createObjectNode();
        files.set("f1", record("f1", pngUrl("a")));
        files.set("f2", record("f2", pngUrl("b")));
        SplitResult split = splitter.split(document(files), false);

        assertTrue(split.applied());
        assertEquals(2, split.files().size());
        assertTrue(split.document().get("files").isObject());
        assertEquals(0, split.document().get("files").size());
        assertEquals("shape-1", split.document().get("elements").get(0).get("id").asText());
        for (StoredFile f : split.files()) assertFalse(f.metaJson().contains("dataURL"), "meta must not carry the image body");
    }

    @Test void doesNotMutateItsInput() {
        ObjectNode files = mapper.createObjectNode();
        files.set("f1", record("f1", pngUrl("a")));
        ObjectNode original = document(files);
        ObjectNode snapshot = original.deepCopy();
        splitter.split(original, true);
        assertEquals(snapshot, original);
    }

    @Test void documentsWithoutAnObjectFilesMemberAreNotSplit() {
        SplitResult none = splitter.split(document(null), true);
        assertFalse(none.applied());
        assertTrue(none.files().isEmpty());

        ObjectNode arrayFiles = document(null);
        arrayFiles.putArray("files").add("x");
        assertFalse(splitter.split(arrayFiles, true).applied());
    }

    @Test void decodedStorageIsUsedOnlyWhenCanonicalAndEnabled() {
        ObjectNode files = mapper.createObjectNode();
        String url = pngUrl("canonical");
        files.set("f1", record("f1", url));

        StoredFile decoded = splitter.split(document(files), true).files().get(0);
        assertEquals(WorkspaceFileModel.ENCODING_BASE64, decoded.encoding());
        assertEquals("image/png", decoded.mimeType());
        String payload = url.substring(url.indexOf(";base64,") + 8);
        assertArrayEquals(Base64.getDecoder().decode(payload), decoded.dataBytes());
        assertEquals(decoded.dataBytes().length, decoded.storedBytes());

        StoredFile text = splitter.split(document(files), false).files().get(0);
        assertEquals(WorkspaceFileModel.ENCODING_TEXT, text.encoding());
        assertEquals(url, text.dataText());
    }

    @Test void nonCanonicalDataUrlsFallBackToVerbatimText() {
        for (String odd : new String[] {
                "data:image/png;base64,AAA",            // missing padding
                "data:image/png;base64,AA-_AA==",       // url-safe alphabet
                "data:image/png;base64,AAAA\nAAAA",     // embedded newline
                "data:image/svg+xml,%3Csvg%3E",         // not base64 at all
                "not a data url" }) {
            ObjectNode files = mapper.createObjectNode();
            files.set("f1", record("f1", odd));
            StoredFile f = splitter.split(document(files), true).files().get(0);
            assertEquals(WorkspaceFileModel.ENCODING_TEXT, f.encoding(), odd);
            assertEquals(odd, f.dataText(), odd);
        }
    }

    @Test void unsplittableEntriesStayInline() {
        ObjectNode files = mapper.createObjectNode();
        files.set("noData", mapper.createObjectNode().put("id", "noData"));
        files.put("scalar", "just a string");
        files.set("x".repeat(200), record("x".repeat(200), pngUrl("long-id")));
        files.set("ok", record("ok", pngUrl("ok")));
        SplitResult split = splitter.split(document(files), false);

        assertEquals(1, split.files().size());
        assertEquals("ok", split.files().get(0).fileId());
        assertEquals(3, split.document().get("files").size());
        assertRoundTrip(document(files), false);
        assertRoundTrip(document(files), true);
    }

    @Test void hashIgnoresKeyOrderButTracksContent() {
        ObjectNode a = mapper.createObjectNode();
        a.put("id", "f1"); a.put("mimeType", "image/png"); a.put("dataURL", pngUrl("same"));
        ObjectNode b = mapper.createObjectNode();
        b.put("dataURL", pngUrl("same")); b.put("mimeType", "image/png"); b.put("id", "f1");
        ObjectNode c = mapper.createObjectNode();
        c.put("id", "f1"); c.put("mimeType", "image/png"); c.put("dataURL", pngUrl("different"));

        ObjectNode filesA = mapper.createObjectNode(); filesA.set("f1", a);
        ObjectNode filesB = mapper.createObjectNode(); filesB.set("f1", b);
        ObjectNode filesC = mapper.createObjectNode(); filesC.set("f1", c);
        String hashA = splitter.split(document(filesA), false).files().get(0).contentSha256();
        assertEquals(hashA, splitter.split(document(filesB), false).files().get(0).contentSha256());
        assertNotEquals(hashA, splitter.split(document(filesC), false).files().get(0).contentSha256());
        assertEquals(64, hashA.length());
    }

    @Test void roundTripReproducesTheOriginalForAllShapes() {
        ObjectNode files = mapper.createObjectNode();
        files.set("a", record("a", pngUrl("a")));
        files.set("b", record("b", "data:image/png;base64,AAA"));
        files.set("c", mapper.createObjectNode().put("id", "c"));
        for (boolean decode : new boolean[] { false, true }) {
            assertRoundTrip(document(files), decode);
            assertRoundTrip(document(mapper.createObjectNode()), decode);   // files: {}
            assertRoundTrip(document(null), decode);                          // no files key
        }
    }

    @Test void assemblingRowsIntoADocumentWithoutAFilesMemberCreatesIt() {
        ObjectNode files = mapper.createObjectNode();
        files.set("a", record("a", pngUrl("a")));
        SplitResult split = splitter.split(document(files), true);
        ObjectNode withoutFiles = split.document().deepCopy();
        withoutFiles.remove("files");
        JsonNode rebuilt = assembler.assemble(withoutFiles, toRows(split.files()));
        assertEquals(document(files), rebuilt);
    }
}
